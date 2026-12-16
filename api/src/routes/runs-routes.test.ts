import { StartRunResponseSchema, type StartRunResponse } from '@console/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { openEvents, postRun, readRunStream, stopRun } from '../test-helpers/run-client.js';
import { openApp, type RunningApp } from '../test-helpers/temporary-app.js';

describe('run routes', () => {
  let running: RunningApp | undefined;

  afterEach(async () => {
    await running?.close();
    running = undefined;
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
});

async function startScenario(baseUrl: string, scenarioId: string): Promise<StartRunResponse> {
  const response = await postRun(baseUrl, { scenarioId });
  expect(response.status).toBe(201);
  return StartRunResponseSchema.parse(await response.json());
}
