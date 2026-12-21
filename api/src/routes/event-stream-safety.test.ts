import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  type NewEvent,
  type ReadEventResult,
  type StoredEvent,
  type UnreadableEvent,
} from '@console/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { EventStore, RefundRecord, RefundRequest } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { openEvents, postRun, readRunStream } from '../test-helpers/run-client.js';
import { openApp, type RunningApp } from '../test-helpers/temporary-app.js';

const SECRET_DB_DETAIL = 'secret db detail';
const SECRET_REASON = 'secret reason';

describe('event stream safety', () => {
  let running: RunningApp | undefined;
  let directoryPath: string | undefined;

  afterEach(async () => {
    await running?.close();
    running = undefined;
    if (directoryPath !== undefined) {
      await rm(directoryPath, { recursive: true, force: true });
      directoryPath = undefined;
    }
  });

  it('hides a store failure and reports the original error', async () => {
    const owned = await createTempSqlite();
    directoryPath = owned.directoryPath;
    const lines: string[] = [];
    const eventStore = rejectOnThirdAppend(owned.eventStore);
    running = await openApp({
      eventStore,
      logger: {
        level: 'error',
        stream: {
          write(message: string): void {
            lines.push(message);
          },
        },
      },
    });
    const started = await postRun(running.baseUrl, { scenarioId: 'duplicate_charge' });
    const startText = await started.text();
    expect(started.status).toBe(201);
    expect(startText).not.toContain(SECRET_DB_DETAIL);
    const runId = readRunId(startText);
    const stream = await openEvents(running.baseUrl, runId);
    const read = await readRunStream(stream);
    expect(read.raw).not.toContain(SECRET_DB_DETAIL);
    expect(streamEndedSafely(read.events, read.raw)).toBe(true);
    expect(lines.join('')).toContain(SECRET_DB_DETAIL);
  });

  it('sends an unreadable id and never the reason', async () => {
    running = await openApp({ eventStore: createUnreadableStore() });
    const stream = await openEvents(running.baseUrl, 'run-unreadable');
    expect(stream.status).toBe(200);
    const read = await readRunStream(stream);
    expect(read.raw).not.toContain(SECRET_REASON);
    expect(read.raw).not.toContain('secret raw');
    const unreadable = read.messages.find((message) => message.event === 'unreadable');
    expect(unreadable?.data).toBe(JSON.stringify({ id: 1 }));
  });

  it('does not replay an unreadable row after reconnect', async () => {
    running = await openApp({ eventStore: createUnreadableStore() });
    const first = await readRunStream(await openEvents(running.baseUrl, 'run-unreadable'));
    const unreadable = first.messages.find((message) => message.event === 'unreadable');
    expect(unreadable?.data).toBe(JSON.stringify({ id: 1 }));
    expect(unreadable?.id).toBe('1');
    const second = await readRunStream(
      await openEvents(running.baseUrl, 'run-unreadable', {
        lastEventId: unreadable?.id ?? '0',
      }),
    );
    const replayed = second.messages.some((message) => message.event === 'unreadable');
    expect(replayed).toBe(false);
  });

  it('closes an open stream and aborts the active run', async () => {
    const owned = await createTempSqlite();
    directoryPath = owned.directoryPath;
    const appended: StoredEvent[] = [];
    running = await openApp({
      eventStore: recordAppends(owned.eventStore, appended),
      stepDelayMs: 100,
    });
    const started = await postRun(running.baseUrl, { scenarioId: 'duplicate_charge' });
    expect(started.status).toBe(201);
    const runId = readRunId(await started.text());
    const stream = await openEvents(running.baseUrl, runId);
    expect(stream.status).toBe(200);
    const pending = stream.arrayBuffer();
    const current = running;
    running = undefined;
    const outcome = await Promise.race([
      current.close().then(() => 'closed' as const),
      delay(3000).then(() => 'hung' as const),
    ]);
    expect(outcome).toBe('closed');
    await pending.catch(() => undefined);
    const interrupted = appended.some((event) => event.type === 'run_interrupted');
    expect(interrupted).toBe(true);
  });
});

function readRunId(body: string): string {
  const parsed: unknown = JSON.parse(body);
  if (typeof parsed !== 'object' || parsed === null || !('runId' in parsed)) {
    throw new Error('Missing run id');
  }
  const runId = parsed.runId;
  if (typeof runId !== 'string') {
    throw new Error('Missing run id');
  }
  return runId;
}

function streamEndedSafely(events: StoredEvent[], raw: string): boolean {
  if (raw.includes('event: stream_error') && raw.includes('run_ended_unexpectedly')) {
    return true;
  }
  const last = events[events.length - 1];
  return last?.type === 'run_failed';
}

function rejectOnThirdAppend(inner: EventStore): EventStore {
  let appendCount = 0;
  return {
    appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent> {
      appendCount += 1;
      if (appendCount === 3) {
        return Promise.reject(new Error(SECRET_DB_DETAIL));
      }
      return inner.appendEvent(runId, newEvent);
    },
    readEvents(runId: string, afterEventId: number): Promise<ReadEventResult[]> {
      return inner.readEvents(runId, afterEventId);
    },
    runExists(runId: string): Promise<boolean> {
      return inner.runExists(runId);
    },
    countRuns(): Promise<number> {
      return inner.countRuns();
    },
    listOpenRunIds(): Promise<string[]> {
      return inner.listOpenRunIds();
    },
    recordRefund(request: RefundRequest): Promise<RefundRecord> {
      return inner.recordRefund(request);
    },
    close(): Promise<void> {
      return inner.close();
    },
  };
}

function createUnreadableStore(): EventStore {
  const unreadable: UnreadableEvent = {
    id: 1,
    rawPayload: 'secret raw',
    reason: SECRET_REASON,
  };
  return {
    appendEvent(): Promise<never> {
      return Promise.reject(new Error('unused'));
    },
    readEvents(_runId: string, afterEventId: number): Promise<ReadEventResult[]> {
      if (afterEventId >= unreadable.id) {
        return Promise.resolve([]);
      }
      return Promise.resolve([{ kind: 'unreadable', unreadable }]);
    },
    runExists(): Promise<boolean> {
      return Promise.resolve(true);
    },
    countRuns(): Promise<number> {
      return Promise.resolve(0);
    },
    listOpenRunIds(): Promise<string[]> {
      return Promise.resolve([]);
    },
    recordRefund(): Promise<RefundRecord> {
      return Promise.reject(new Error('recordRefund is not used in this test'));
    },
    close(): Promise<void> {
      return Promise.resolve();
    },
  };
}

function recordAppends(inner: EventStore, appended: StoredEvent[]): EventStore {
  return {
    appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent> {
      return inner.appendEvent(runId, newEvent).then((stored) => {
        appended.push(stored);
        return stored;
      });
    },
    readEvents(runId: string, afterEventId: number): Promise<ReadEventResult[]> {
      return inner.readEvents(runId, afterEventId);
    },
    runExists(runId: string): Promise<boolean> {
      return inner.runExists(runId);
    },
    countRuns(): Promise<number> {
      return inner.countRuns();
    },
    listOpenRunIds(): Promise<string[]> {
      return inner.listOpenRunIds();
    },
    recordRefund(request: RefundRequest): Promise<RefundRecord> {
      return inner.recordRefund(request);
    },
    close(): Promise<void> {
      return inner.close();
    },
  };
}

async function createTempSqlite(): Promise<{ eventStore: EventStore; directoryPath: string }> {
  const directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-runs-'));
  const eventStore = createSqliteEventStore({
    databasePath: path.join(directoryPath, 'events.sqlite'),
  });
  return { eventStore, directoryPath };
}

function delay(timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, timeoutMs);
  });
}
