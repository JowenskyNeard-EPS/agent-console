import type { NewEvent, ReadEventResult, StoredEvent } from '@console/shared';
import type { EventStore, RefundRecord, RefundRequest } from '../events/event-store.js';

type Listener = () => void;

type RunWatch = {
  listeners: Set<Listener>;
};

type AppendRequest = {
  runId: string;
  newEvent: NewEvent;
};

type WaitRequest = {
  runId: string;
  timeoutMs: number;
  signal?: AbortSignal;
};

export type NotifyingEventStore = EventStore & {
  waitForEvents(runId: string, timeoutMs: number, signal?: AbortSignal): Promise<void>;
  watchedRunCount(): number;
};

export function createNotifyingEventStore(eventStore: EventStore): NotifyingEventStore {
  const watches = new Map<string, RunWatch>();
  return {
    appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent> {
      return appendAndNotify(eventStore, watches, { runId, newEvent });
    },
    readEvents(runId: string, afterEventId: number): Promise<ReadEventResult[]> {
      return eventStore.readEvents(runId, afterEventId);
    },
    runExists(runId: string): Promise<boolean> {
      return eventStore.runExists(runId);
    },
    countRuns(): Promise<number> {
      return eventStore.countRuns();
    },
    listOpenRunIds(): Promise<string[]> {
      return eventStore.listOpenRunIds();
    },
    recordRefund(request: RefundRequest): Promise<RefundRecord> {
      return eventStore.recordRefund(request);
    },
    close(): Promise<void> {
      watches.clear();
      return eventStore.close();
    },
    waitForEvents(runId: string, timeoutMs: number, signal?: AbortSignal): Promise<void> {
      return waitForRunEvents(watches, { runId, timeoutMs, signal });
    },
    watchedRunCount(): number {
      return watches.size;
    },
  };
}

async function appendAndNotify(
  eventStore: EventStore,
  watches: Map<string, RunWatch>,
  append: AppendRequest,
): Promise<StoredEvent> {
  const storedEvent = await eventStore.appendEvent(append.runId, append.newEvent);
  notifyRun(watches, append.runId);
  return storedEvent;
}

function notifyRun(watches: Map<string, RunWatch>, runId: string): void {
  const watch = watches.get(runId);
  if (watch === undefined) {
    return;
  }
  const listeners = Array.from(watch.listeners);
  for (const listener of listeners) {
    listener();
  }
}

function waitForRunEvents(watches: Map<string, RunWatch>, wait: WaitRequest): Promise<void> {
  if (wait.signal?.aborted) {
    return Promise.resolve();
  }
  const watch = findOrCreateWatch(watches, wait.runId);
  return new Promise((resolve) => {
    let isSettled = false;
    const timer = setTimeout(finish, wait.timeoutMs);
    function finish(): void {
      if (isSettled) {
        return;
      }
      isSettled = true;
      clearTimeout(timer);
      watch.listeners.delete(finish);
      if (watch.listeners.size === 0 && watches.get(wait.runId) === watch) {
        watches.delete(wait.runId);
      }
      wait.signal?.removeEventListener('abort', finish);
      resolve();
    }
    watch.listeners.add(finish);
    wait.signal?.addEventListener('abort', finish);
  });
}

function findOrCreateWatch(watches: Map<string, RunWatch>, runId: string): RunWatch {
  const existing = watches.get(runId);
  if (existing !== undefined) {
    return existing;
  }
  const created: RunWatch = { listeners: new Set() };
  watches.set(runId, created);
  return created;
}
