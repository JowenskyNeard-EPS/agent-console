import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { StoredEvent } from '@console/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { EventStore } from './events/event-store.js';
import { createSqliteEventStore } from './events/sqlite-event-store.js';
import { startServer } from './server.js';

const RESTART_MESSAGE = 'The server restarted before this run finished.';

describe('restart sweep on startup', () => {
  let directoryPath: string | undefined;

  afterEach(async () => {
    if (directoryPath !== undefined) {
      await rm(directoryPath, { recursive: true, force: true });
      directoryPath = undefined;
    }
  });

  it('fails an open run, leaves a finished run, and adds nothing on a second start', async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-restart-'));
    const databasePath = path.join(directoryPath, 'events.sqlite');
    await seedRestartDatabase(databasePath);

    await openAndClose(databasePath);
    const afterFirstStart = await readBothRuns(databasePath);
    expect(afterFirstStart.openRun.map((event) => event.type)).toEqual([
      'run_started',
      'run_failed',
    ]);
    expect(afterFirstStart.openRun[1]).toMatchObject({
      type: 'run_failed',
      errorCode: 'server_restarted',
      message: RESTART_MESSAGE,
    });
    expect(afterFirstStart.finishedRun.map((event) => event.type)).toEqual([
      'run_started',
      'run_completed',
    ]);

    await openAndClose(databasePath);
    const afterSecondStart = await readBothRuns(databasePath);
    expect(afterSecondStart).toEqual(afterFirstStart);
  });
});

async function openAndClose(databasePath: string): Promise<void> {
  const app = await startServer({
    PORT: '0',
    HOST: '127.0.0.1',
    DATABASE_PATH: databasePath,
    SCRIPT_STEP_DELAY_MS: '0',
  });
  await app.close();
}

async function seedRestartDatabase(databasePath: string): Promise<void> {
  const store = createSqliteEventStore({ databasePath });
  try {
    await store.appendEvent('open-run', runStarted());
    await store.appendEvent('finished-run', runStarted());
    await store.appendEvent('finished-run', {
      type: 'run_completed',
      outcome: 'no_action',
      summary: 'No action taken.',
    });
  } finally {
    await store.close();
  }
}

function runStarted(): {
  type: 'run_started';
  scenarioId: string;
  mode: 'demo';
  retryOf: null;
} {
  return {
    type: 'run_started',
    scenarioId: 'duplicate_charge',
    mode: 'demo',
    retryOf: null,
  };
}

async function readBothRuns(databasePath: string): Promise<{
  openRun: StoredEvent[];
  finishedRun: StoredEvent[];
}> {
  const store = createSqliteEventStore({ databasePath });
  try {
    const openRun = await readStoredEvents(store, 'open-run');
    const finishedRun = await readStoredEvents(store, 'finished-run');
    return { openRun, finishedRun };
  } finally {
    await store.close();
  }
}

async function readStoredEvents(store: EventStore, runId: string): Promise<StoredEvent[]> {
  const results = await store.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const result of results) {
    if (result.kind !== 'event') {
      throw new Error(`Unreadable event ${result.unreadable.id}`);
    }
    events.push(result.event);
  }
  return events;
}
