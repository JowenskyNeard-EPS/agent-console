import type { ReadEventResult, StoredEvent } from '@console/shared';
import { describe, expect, it, vi } from 'vitest';
import type { EventStore, RefundRecord } from '../events/event-store.js';
import { createNotifyingEventStore } from './event-notifier.js';

describe('notifying event store', () => {
  it('drops empty watches after waits resolve', async () => {
    const store = createNotifyingEventStore(createIdleStore());
    const first = store.waitForEvents('run-a', 20);
    const second = store.waitForEvents('run-a', 20);
    const third = store.waitForEvents('run-b', 20);
    expect(store.watchedRunCount()).toBe(2);
    await Promise.all([first, second, third]);
    expect(store.watchedRunCount()).toBe(0);
  });

  it('does not drop a newer watch when an older timer fires after close', async () => {
    vi.useFakeTimers();
    try {
      const store = createNotifyingEventStore(createIdleStore());
      const olderWait = store.waitForEvents('run-a', 1000);
      await store.close();
      expect(store.watchedRunCount()).toBe(0);
      const newerWait = store.waitForEvents('run-a', 5000);
      expect(store.watchedRunCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(1000);
      await olderWait;
      expect(store.watchedRunCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(5000);
      await newerWait;
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

function createIdleStore(): EventStore {
  return {
    appendEvent(): Promise<StoredEvent> {
      return Promise.reject(new Error('unused'));
    },
    readEvents(): Promise<ReadEventResult[]> {
      return Promise.resolve([]);
    },
    runExists(): Promise<boolean> {
      return Promise.resolve(false);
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
