import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { ApiErrorSchema, StartRunResponseSchema } from '@console/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import type { EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { openEvents, readRunStream } from '../test-helpers/run-client.js';
import { openApp, type RunningApp } from '../test-helpers/temporary-app.js';

const VISITOR_A = '198.51.100.10';
const VISITOR_B = '198.51.100.20';
const START_BODY = { scenarioId: 'duplicate_charge' };

type FakeClock = { now: () => number; advance: (durationMs: number) => void };

function createFakeClock(): FakeClock {
  let nowMs = 5_000_000;
  return {
    now: () => nowMs,
    advance: (durationMs: number) => {
      nowMs += durationMs;
    },
  };
}

type StartOptions = { remoteAddress: string; forwardedFor?: string };

function injectStart(app: FastifyInstance, options: StartOptions) {
  const headers: Record<string, string> = {};
  if (options.forwardedFor !== undefined) {
    headers['x-forwarded-for'] = options.forwardedFor;
  }
  return app.inject({
    method: 'POST',
    url: '/api/runs',
    payload: START_BODY,
    remoteAddress: options.remoteAddress,
    headers,
  });
}

function injectStop(app: FastifyInstance, runId: string, remoteAddress: string) {
  return app.inject({ method: 'POST', url: `/api/runs/${runId}/stop`, remoteAddress });
}

async function stopAndWait(running: RunningApp, runId: string): Promise<void> {
  const stream = await openEvents(running.baseUrl, runId);
  const pending = readRunStream(stream);
  expect((await injectStop(running.app, runId, VISITOR_A)).statusCode).toBe(202);
  await pending;
  // The registry retires the run right after its terminal event is stored.
  await new Promise((resolve) => setTimeout(resolve, 50));
}

function readRunId(body: string): string {
  return StartRunResponseSchema.parse(JSON.parse(body)).runId;
}

function streamWithForwardedFor(running: RunningApp, runId: string, forwardedFor: string) {
  return fetch(`${running.baseUrl}/api/runs/${runId}/events`, {
    headers: { 'x-forwarded-for': forwardedFor },
  });
}

describe('demo limits', () => {
  let running: RunningApp | undefined;
  let scratchDirectory: string | undefined;

  afterEach(async () => {
    await running?.close();
    running = undefined;
    if (scratchDirectory !== undefined) {
      await rm(scratchDirectory, { recursive: true, force: true });
      scratchDirectory = undefined;
    }
  });

  it('answers rate_limited with Retry-After once a visitor passes the per-minute limit', async () => {
    const clock = createFakeClock();
    running = await openApp({ runsPerMinute: 2, runsPerHour: 100, now: clock.now });
    expect((await injectStart(running.app, { remoteAddress: VISITOR_A })).statusCode).toBe(201);
    expect((await injectStart(running.app, { remoteAddress: VISITOR_A })).statusCode).toBe(201);

    const limited = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBe('60');
    expect(limited.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 60 });
    expect(ApiErrorSchema.safeParse(limited.json()).success).toBe(true);

    clock.advance(30_000);
    const later = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(later.headers['retry-after']).toBe('30');
    expect(later.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 30 });

    expect((await injectStart(running.app, { remoteAddress: VISITOR_B })).statusCode).toBe(201);
  });

  it('answers visitor_busy at the per-visitor active cap, counting a run that waits for approval', async () => {
    running = await openApp({ maxActiveRunsPerVisitor: 2 });
    const first = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(first.statusCode).toBe(201);
    expect((await injectStart(running.app, { remoteAddress: VISITOR_A })).statusCode).toBe(201);

    const busy = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(busy.statusCode).toBe(429);
    expect(busy.json()).toEqual({ error: 'visitor_busy' });
    expect(busy.headers['retry-after']).toBeUndefined();

    expect((await injectStart(running.app, { remoteAddress: VISITOR_B })).statusCode).toBe(201);

    await stopAndWait(running, readRunId(first.body));
    expect((await injectStart(running.app, { remoteAddress: VISITOR_A })).statusCode).toBe(201);
  });

  it('checks global busy first, then the rate limit, then the per-visitor cap', async () => {
    const clock = createFakeClock();
    running = await openApp({
      maxActiveRuns: 2,
      runsPerMinute: 1,
      maxActiveRunsPerVisitor: 1,
      now: clock.now,
    });
    expect((await injectStart(running.app, { remoteAddress: VISITOR_A })).statusCode).toBe(201);
    const rateFirst = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(rateFirst.json()).toMatchObject({ error: 'rate_limited' });

    clock.advance(60_000);
    const visitorNext = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(visitorNext.json()).toEqual({ error: 'visitor_busy' });

    expect((await injectStart(running.app, { remoteAddress: VISITOR_B })).statusCode).toBe(201);
    const globalFirst = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(globalFirst.json()).toEqual({ error: 'demo_busy' });
  });

  it('does not count rejected starts against the rate limit', async () => {
    running = await openApp({ runsPerMinute: 2, maxActiveRunsPerVisitor: 1 });
    const first = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(first.statusCode).toBe(201);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const busy = await injectStart(running.app, { remoteAddress: VISITOR_A });
      expect(busy.json()).toEqual({ error: 'visitor_busy' });
    }
    await stopAndWait(running, readRunId(first.body));
    const second = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(second.statusCode).toBe(201);
    await stopAndWait(running, readRunId(second.body));
    const third = await injectStart(running.app, { remoteAddress: VISITOR_A });
    expect(third.json()).toMatchObject({ error: 'rate_limited' });
  });

  it('caps open streams per visitor and keeps visitors apart', async () => {
    running = await openApp({ trustProxyHops: 1, maxOpenStreamsPerVisitor: 1 });
    const started = await injectStart(running.app, { remoteAddress: VISITOR_A });
    const runId = readRunId(started.body);

    const firstStream = await streamWithForwardedFor(running, runId, VISITOR_A);
    expect(firstStream.status).toBe(200);
    const secondStream = await streamWithForwardedFor(running, runId, VISITOR_A);
    expect(secondStream.status).toBe(429);
    expect(await secondStream.json()).toEqual({ error: 'stream_limit' });
    const otherVisitor = await streamWithForwardedFor(running, runId, VISITOR_B);
    expect(otherVisitor.status).toBe(200);

    await firstStream.body?.cancel();
    await otherVisitor.body?.cancel();
  });

  it('counts every IPv6 address in one /64 as one visitor', async () => {
    running = await openApp({ runsPerMinute: 1 });
    const first = await injectStart(running.app, { remoteAddress: '2001:db8:1:2::10' });
    expect(first.statusCode).toBe(201);
    const sameBlock = await injectStart(running.app, { remoteAddress: '2001:db8:1:2:abcd::99' });
    expect(sameBlock.json()).toMatchObject({ error: 'rate_limited' });
    const otherBlock = await injectStart(running.app, { remoteAddress: '2001:db8:1:3::10' });
    expect(otherBlock.statusCode).toBe(201);
  });

  it('applies the per-visitor stream cap to a whole IPv6 /64', async () => {
    running = await openApp({ trustProxyHops: 1, maxOpenStreamsPerVisitor: 1 });
    const started = await injectStart(running.app, { remoteAddress: VISITOR_A });
    const runId = readRunId(started.body);
    const firstStream = await streamWithForwardedFor(running, runId, '2001:db8:5:6::1');
    expect(firstStream.status).toBe(200);
    const sameBlock = await streamWithForwardedFor(running, runId, '2001:db8:5:6::2');
    expect(sameBlock.status).toBe(429);
    expect(await sameBlock.json()).toEqual({ error: 'stream_limit' });
    await firstStream.body?.cancel();
  });

  it('ignores a forged X-Forwarded-For at 0 hops', async () => {
    running = await openApp({ runsPerMinute: 1 });
    const first = await injectStart(running.app, {
      remoteAddress: VISITOR_A,
      forwardedFor: '203.0.113.1',
    });
    expect(first.statusCode).toBe(201);
    const forged = await injectStart(running.app, {
      remoteAddress: VISITOR_A,
      forwardedFor: '203.0.113.2',
    });
    expect(forged.statusCode).toBe(429);
    expect(forged.json()).toMatchObject({ error: 'rate_limited' });
  });

  it('honors exactly one X-Forwarded-For hop at 1', async () => {
    running = await openApp({ runsPerMinute: 1, trustProxyHops: 1 });
    const proxy = '10.0.0.1';
    const first = await injectStart(running.app, {
      remoteAddress: proxy,
      forwardedFor: '192.0.2.1, 203.0.113.50',
    });
    expect(first.statusCode).toBe(201);
    const spoofedOlderHop = await injectStart(running.app, {
      remoteAddress: proxy,
      forwardedFor: '192.0.2.99, 203.0.113.50',
    });
    expect(spoofedOlderHop.json()).toMatchObject({ error: 'rate_limited' });
    const otherClient = await injectStart(running.app, {
      remoteAddress: proxy,
      forwardedFor: '203.0.113.60',
    });
    expect(otherClient.statusCode).toBe(201);
  });

  it('keeps client addresses out of events, error bodies and log lines', async () => {
    const proxyAddress = '192.0.2.200';
    const clientAddress = '203.0.113.77';
    const logLines: string[] = [];
    const logStream = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        logLines.push(chunk.toString('utf8'));
        callback();
      },
    });
    scratchDirectory = await mkdtemp(path.join(tmpdir(), 'agent-console-limits-'));
    const eventStore: EventStore = createSqliteEventStore({
      databasePath: path.join(scratchDirectory, 'events.sqlite'),
    });
    running = await openApp({
      eventStore,
      logger: { level: 'info', stream: logStream },
      trustProxyHops: 1,
      runsPerMinute: 1,
      maxStoredRuns: 2,
    });
    const from = { remoteAddress: proxyAddress, forwardedFor: clientAddress };
    const started = await injectStart(running.app, from);
    const limited = await injectStart(running.app, from);
    const second = await injectStart(running.app, { remoteAddress: proxyAddress });
    const capped = await injectStart(running.app, { remoteAddress: '192.0.2.201' });
    const notFound = await running.app.inject({ method: 'GET', url: '/api/nope', ...from });
    expect([started, limited, second, capped].map((reply) => reply.statusCode)).toEqual([
      201, 429, 201, 429,
    ]);

    const bodies = [started, limited, second, capped, notFound].map((reply) => reply.body);
    const events = await eventStore.readEvents(readRunId(started.body), 0);
    const logText = logLines.join('');
    for (const text of [...bodies, JSON.stringify(events), logText]) {
      expect(text).not.toContain(clientAddress);
      expect(text).not.toContain(proxyAddress);
      expect(text).not.toContain('192.0.2.201');
      expect(text).not.toContain('remoteAddress');
      expect(text).not.toContain('remotePort');
    }
    expect(logText).toContain('incoming request');
    expect(logText).toContain('"url":"/api/runs"');
    const warnings = logLines.filter((line) => line.includes('90% of MAX_STORED_RUNS'));
    expect(warnings).toHaveLength(1);
  });
});
