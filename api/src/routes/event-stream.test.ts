import { StartRunResponseSchema, type StartRunResponse, type StoredEvent } from '@console/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { openEvents, postRun, readRunStream, runEventsFrom } from '../test-helpers/run-client.js';
import { readSseStream } from '../test-helpers/read-sse.js';
import { openApp, type RunningApp } from '../test-helpers/temporary-app.js';

describe('event stream', () => {
  let running: RunningApp | undefined;

  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  it('streams duplicate_charge from run_started through tool_not_available', async () => {
    running = await openApp();
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    const stream = await openEvents(running.baseUrl, started.runId);
    expect(stream.status).toBe(200);
    expect(stream.headers.get('content-type')).toContain('text/event-stream');
    const read = await readRunStream(stream);
    expectContiguousRun(read.events);
  });

  it('does not return 404 when the stream opens immediately after start', async () => {
    running = await openApp();
    for (let index = 0; index < 20; index += 1) {
      const started = await startScenario(running.baseUrl, 'tool_error');
      const stream = await openEvents(running.baseUrl, started.runId);
      expect(stream.status).toBe(200);
      await readRunStream(stream);
    }
  });

  it('resumes after Last-Event-ID without gaps or duplicates', async () => {
    running = await openApp();
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    const eventsUrl = `${running.baseUrl}/api/runs/${started.runId}/events`;
    let runEventCount = 0;
    const first = await readSseStream(await fetch(eventsUrl), {
      stopAfter: (message) => {
        if (message.event === 'run_event') {
          runEventCount += 1;
        }
        return runEventCount >= 3;
      },
    });
    const firstEvents = runEventsFrom(first.messages);
    expect(firstEvents.map((event) => event.id)).toEqual([1, 2, 3]);

    const second = await readRunStream(
      await fetch(eventsUrl, { headers: { 'Last-Event-ID': '3' } }),
    );
    expect(second.events.every((event) => event.id > 3)).toBe(true);

    const full = await readRunStream(await fetch(eventsUrl));
    expect([...firstEvents, ...second.events]).toEqual(full.events);
  });

  it('accepts after, prefers Last-Event-ID, and rejects bad cursors', async () => {
    running = await openApp();
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    await readRunStream(await openEvents(running.baseUrl, started.runId));

    const after = await readRunStream(
      await openEvents(running.baseUrl, started.runId, { after: '2' }),
    );
    expect(after.events[0]?.id).toBe(3);

    const headerWins = await readRunStream(
      await openEvents(running.baseUrl, started.runId, { after: '0', lastEventId: '3' }),
    );
    expect(headerWins.events[0]?.id).toBe(4);

    const badQuery = await openEvents(running.baseUrl, started.runId, { after: 'abc' });
    expect(badQuery.status).toBe(400);
    expect(await badQuery.json()).toEqual({ error: 'invalid_request' });

    const negativeQuery = await openEvents(running.baseUrl, started.runId, { after: '-1' });
    expect(negativeQuery.status).toBe(400);

    const badHeader = await openEvents(running.baseUrl, started.runId, { lastEventId: 'abc' });
    expect(badHeader.status).toBe(400);

    const negativeHeader = await openEvents(running.baseUrl, started.runId, {
      lastEventId: '-1',
    });
    expect(negativeHeader.status).toBe(400);
  });

  it('replays a finished run and closes', async () => {
    running = await openApp();
    const started = await startScenario(running.baseUrl, 'outside_window');
    const first = await readRunStream(await openEvents(running.baseUrl, started.runId));
    expect(first.events[first.events.length - 1]?.type).toBe('run_completed');
    const replay = await readRunStream(await openEvents(running.baseUrl, started.runId));
    expect(replay.events).toEqual(first.events);
  });

  it('returns 204 when Last-Event-ID is the terminal event', async () => {
    running = await openApp();
    const started = await startScenario(running.baseUrl, 'outside_window');
    const replay = await readRunStream(await openEvents(running.baseUrl, started.runId));
    const caughtUp = await openEvents(running.baseUrl, started.runId, {
      lastEventId: String(terminalEventId(replay.events)),
    });
    expect(caughtUp.status).toBe(204);
    expect(await caughtUp.text()).toBe('');
  });

  it('replays a finished run from after=0', async () => {
    running = await openApp();
    const started = await startScenario(running.baseUrl, 'outside_window');
    const response = await openEvents(running.baseUrl, started.runId, { after: '0' });
    expect(response.status).toBe(200);
    const replay = await readRunStream(response);
    expect(replay.events[0]?.type).toBe('run_started');
    expect(replay.events[replay.events.length - 1]?.type).toBe('run_completed');
  });

  it('streams an active run when the cursor is past the last event', async () => {
    running = await openApp({ stepDelayMs: 200 });
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    const stream = await openEvents(running.baseUrl, started.runId, { lastEventId: '1000' });
    expect(stream.status).toBe(200);
    await stream.body?.cancel();
  });

  it('sends a heartbeat while a slow run is active', async () => {
    running = await openApp({ stepDelayMs: 400, heartbeatIntervalMs: 20, flushIntervalMs: 5 });
    const started = await startScenario(running.baseUrl, 'duplicate_charge');
    const stream = await openEvents(running.baseUrl, started.runId);
    const read = await readSseStream(stream, {
      stopAfter: (message) => message.comment === 'ping',
      timeoutMs: 2000,
    });
    expect(read.raw).toContain(': ping');
  });
});

async function startScenario(baseUrl: string, scenarioId: string): Promise<StartRunResponse> {
  const response = await postRun(baseUrl, { scenarioId });
  expect(response.status).toBe(201);
  return StartRunResponseSchema.parse(await response.json());
}

function terminalEventId(events: StoredEvent[]): number {
  const last = events[events.length - 1];
  if (last === undefined) {
    throw new Error('Expected a terminal event');
  }
  return last.id;
}

function expectContiguousRun(events: StoredEvent[]): void {
  expect(events.length).toBeGreaterThan(1);
  expect(events[0]?.type).toBe('run_started');
  const last = events[events.length - 1];
  expect(last?.type).toBe('run_failed');
  if (last?.type === 'run_failed') {
    expect(last.errorCode).toBe('tool_not_available');
  }
  for (let index = 0; index < events.length; index += 1) {
    expect(events[index]?.id).toBe(index + 1);
  }
}
