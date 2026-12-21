import {
  EVENT_SCHEMA_VERSION,
  type NewEvent,
  type ReadEventResult,
  type StoredEvent,
} from '@console/shared';
import { describe, expect, it, vi } from 'vitest';
import type { EventStore, RefundRecord } from '../events/event-store.js';
import { closeOpenRunsAfterRestart, SERVER_RESTARTED_MESSAGE } from './restart-sweep.js';

const SECRET_DETAIL = 'secret /var/db.sqlite';

describe('restart sweep continues after one append fails', () => {
  it('records run_failed for the later run when the first append throws', async () => {
    const appended: { runId: string; event: NewEvent }[] = [];
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await closeOpenRunsAfterRestart(createStore(appended));
      expect(appended).toEqual([
        {
          runId: 'run-second',
          event: {
            type: 'run_failed',
            errorCode: 'server_restarted',
            message: SERVER_RESTARTED_MESSAGE,
          },
        },
      ]);
      const logged = errorLog.mock.calls.flat().join(' ');
      expect(logged).toContain('run-first');
      expect(logged).toContain('Could not close an open run after restart.');
      expect(logged).not.toContain('secret');
    } finally {
      errorLog.mockRestore();
    }
  });
});

function createStore(appended: { runId: string; event: NewEvent }[]): EventStore {
  return {
    appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent> {
      if (runId === 'run-first') {
        return Promise.reject(new Error(SECRET_DETAIL));
      }
      appended.push({ runId, event: newEvent });
      return Promise.resolve(storedFailure(runId, newEvent));
    },
    readEvents(): Promise<ReadEventResult[]> {
      return Promise.resolve([]);
    },
    runExists(): Promise<boolean> {
      return Promise.resolve(true);
    },
    countRuns(): Promise<number> {
      return Promise.resolve(2);
    },
    listOpenRunIds(): Promise<string[]> {
      return Promise.resolve(['run-first', 'run-second']);
    },
    recordRefund(): Promise<RefundRecord> {
      return Promise.reject(new Error('recordRefund is not used in this test'));
    },
    close(): Promise<void> {
      return Promise.resolve();
    },
  };
}

function storedFailure(runId: string, newEvent: NewEvent): StoredEvent {
  if (newEvent.type !== 'run_failed') {
    throw new Error('unexpected event');
  }
  return {
    v: EVENT_SCHEMA_VERSION,
    id: 2,
    at: '2026-12-17T00:00:00.000Z',
    runId,
    type: 'run_failed',
    errorCode: newEvent.errorCode,
    message: newEvent.message,
  };
}
