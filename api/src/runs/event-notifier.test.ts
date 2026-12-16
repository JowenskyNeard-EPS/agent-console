import type { ReadEventResult, StoredEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import type { EventStore } from '../events/event-store.js';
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
    close(): Promise<void> {
      return Promise.resolve();
    },
  };
}
