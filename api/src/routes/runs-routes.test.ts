import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { StartRunResponseSchema, type StartRunResponse } from '@console/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import type { EventStore } from '../events/event-store.js';
import { openEvents, postRun, readRunStream, stopRun } from '../test-helpers/run-client.js';
import { openApp, type RunningApp } from '../test-helpers/temporary-app.js';

let scratchDirectory: string | undefined;

describe('run routes', () => {
  let running: RunningApp | undefined;

  afterEach(async () => {
    await running?.close();
    running = undefined;
    if (scratchDirectory !== undefined) {
      await rm(scratchDirectory, { recursive: true, force: true });
      scratchDirectory = undefined;
    }
  });

  it('rejects an unknown field, an unknown scenario, and a missing retryOf', async () => {
    running = await openApp();
    const unknownField = await postRun(running.baseUrl, {
      scenarioId: 'duplicate_charge',
      extra: true,
    });
    expect(unknownField.status).toBe(400);
    expect(await unknownField.json()).toEqual({ error: 'invalid_request' });

    const unknownScenario = await postRun(running.baseUrl, { scenarioId: 'not_a_scenario' });
    expect(unknownScenario.status).toBe(400);
    expect(await unknownScenario.json()).toEqual({ error: 'unknown_scenario' });

    const missingRetry = await postRun(running.baseUrl, {
      scenarioId: 'duplicate_charge',
      retryOf: 'missing-run',
    });
    expect(missingRetry.status).toBe(400);
    expect(await missingRetry.json()).toEqual({ error: 'invalid_request' });
  });

  it('stores a valid retryOf on run_started', async () => {
    running = await openApp();
    const first = await startScenario(running.baseUrl, 'outside_window');
    const retry = await postRun(running.baseUrl, {
      scenarioId: 'outside_window',
      retryOf: first.runId,
    });
    expect(retry.status).toBe(201);
    const body = StartRunResponseSchema.parse(await retry.json());
    const stream = await openEvents(running.baseUrl, body.runId);
    const read = await readRunStream(stream);
    const started = read.events[0];
    expect(started?.type).toBe('run_started');
    if (started?.type === 'run_started') {
      expect(started.retryOf).toBe(first.runId);
      expect(started.mode).toBe('demo');
    }
  });

  it('returns demo_busy when the active run cap is full', async () => {
    running = await openApp({ maxActiveRuns: 1, stepDelayMs: 200 });
    const first = await postRun(running.baseUrl, { scenarioId: 'duplicate_charge' });
    expect(first.status).toBe(201);
    const second = await postRun(running.baseUrl, { scenarioId: 'duplicate_charge' });
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ error: 'demo_busy' });
  });

  it('returns stream_limit when the open stream cap is full', async () => {
    running = await openApp({ maxOpenStreams: 1, stepDelayMs: 200 });
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    const firstStream = await openEvents(running.baseUrl, started.runId);
    expect(firstStream.status).toBe(200);
    const secondStream = await openEvents(running.baseUrl, started.runId);
    expect(secondStream.status).toBe(429);
    expect(await secondStream.json()).toEqual({ error: 'stream_limit' });
    await firstStream.body?.cancel();
  });

  it('stops an active run and rejects a second stop or an unknown id', async () => {
    running = await openApp({ stepDelayMs: 100 });
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    const stream = await openEvents(running.baseUrl, started.runId);
    expect(stream.status).toBe(200);
    const pending = readRunStream(stream);

    const stopped = await stopRun(running.baseUrl, started.runId);
    expect(stopped.status).toBe(202);
    expect(await stopped.json()).toEqual({ runId: started.runId });

    const read = await pending;
    const last = read.events[read.events.length - 1];
    expect(last?.type).toBe('run_interrupted');

    const secondStop = await stopRun(running.baseUrl, started.runId);
    expect(secondStop.status).toBe(409);
    expect(await secondStop.json()).toEqual({ error: 'run_not_active' });

    const unknownStop = await stopRun(running.baseUrl, 'missing-run');
    expect(unknownStop.status).toBe(404);
    expect(await unknownStop.json()).toEqual({ error: 'run_not_found' });
  });

  it('returns demo_busy when stored runs are at the cap', async () => {
    const eventStore = await seedStoredRuns();
    running = await openApp({ eventStore, maxStoredRuns: 1 });
    const response = await postRun(running.baseUrl, { scenarioId: 'duplicate_charge' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'demo_busy' });
    expect(await eventStore.countRuns()).toBe(1);
  });

  it('starts a run when stored runs are under the cap', async () => {
    const eventStore = await seedStoredRuns();
    running = await openApp({ eventStore, maxStoredRuns: 2, stepDelayMs: 0 });
    const response = await postRun(running.baseUrl, { scenarioId: 'duplicate_charge' });
    expect(response.status).toBe(201);
    expect(await eventStore.countRuns()).toBe(2);
  });
});

async function seedStoredRuns(): Promise<EventStore> {
  scratchDirectory = await mkdtemp(path.join(tmpdir(), 'agent-console-cap-'));
  const eventStore = createSqliteEventStore({
    databasePath: path.join(scratchDirectory, 'events.sqlite'),
  });
  await eventStore.appendEvent('stored-run', {
    type: 'run_started',
    scenarioId: 'duplicate_charge',
    mode: 'demo',
    retryOf: null,
  });
  return eventStore;
}

async function startScenario(baseUrl: string, scenarioId: string): Promise<StartRunResponse> {
  const response = await postRun(baseUrl, { scenarioId });
  expect(response.status).toBe(201);
  return StartRunResponseSchema.parse(await response.json());
}
