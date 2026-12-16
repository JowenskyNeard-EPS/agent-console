import type { ServerResponse } from 'node:http';
import type { ReadEventResult } from '@console/shared';
import type { NotifyingEventStore } from '../runs/event-notifier.js';
import {
  formatEventBatch,
  formatHeartbeat,
  formatStreamError,
  hasTerminalEvent,
  lastEventId,
} from './sse-format.js';

export type StreamSession = {
  eventStore: NotifyingEventStore;
  runId: string;
  afterEventId: number;
  raw: ServerResponse;
  signal: AbortSignal;
  isRunActive: () => boolean;
  flushIntervalMs: number;
  heartbeatIntervalMs: number;
  maxStreamSeconds: number;
  startedAtMs: number;
};

type EventWake = {
  promise: Promise<void>;
  cancel: () => void;
};

type BatchStep =
  | { kind: 'stop' }
  | { kind: 'heartbeat' }
  | { kind: 'inactive' }
  | { kind: 'events'; cursor: number; reachedTerminal: boolean };

export async function streamRunEvents(session: StreamSession): Promise<void> {
  const replay = await session.eventStore.readEvents(session.runId, session.afterEventId);
  if (!writeBatch(session.raw, replay)) {
    return;
  }
  const cursor = lastEventId(replay, session.afterEventId);
  if (hasTerminalEvent(replay)) {
    return;
  }
  if (await endIfRunStopped(session, cursor)) {
    return;
  }
  await followLive(session, cursor);
}

async function followLive(session: StreamSession, startCursor: number): Promise<void> {
  let cursor = startCursor;
  while (!session.signal.aborted && !isStreamExpired(session)) {
    const step = await waitForNextBatch(session, cursor);
    if (step.kind === 'stop') {
      return;
    }
    if (step.kind === 'heartbeat' && !writeRaw(session.raw, formatHeartbeat())) {
      return;
    }
    if (step.kind === 'heartbeat') {
      continue;
    }
    if (step.kind === 'inactive') {
      await endIfRunStopped(session, cursor);
      return;
    }
    cursor = step.cursor;
    if (step.reachedTerminal) {
      return;
    }
    if (await endIfRunStopped(session, cursor)) {
      return;
    }
  }
}

async function waitForNextBatch(session: StreamSession, cursor: number): Promise<BatchStep> {
  // Subscribe before reading so an append between the read and the wait is not lost.
  const wake = watchForAppend(session);
  const pending = await session.eventStore.readEvents(session.runId, cursor);
  if (pending.length > 0) {
    wake.cancel();
    return readBatchAfterFlush(session, cursor);
  }
  return readAfterWake(session, cursor, wake);
}

async function readAfterWake(
  session: StreamSession,
  cursor: number,
  wake: EventWake,
): Promise<BatchStep> {
  try {
    await wake.promise;
    if (session.signal.aborted || isStreamExpired(session)) {
      return { kind: 'stop' };
    }
    const arrived = await session.eventStore.readEvents(session.runId, cursor);
    if (arrived.length === 0 && !session.isRunActive()) {
      return { kind: 'inactive' };
    }
    if (arrived.length === 0) {
      return { kind: 'heartbeat' };
    }
    return await readBatchAfterFlush(session, cursor);
  } finally {
    wake.cancel();
  }
}

async function readBatchAfterFlush(session: StreamSession, cursor: number): Promise<BatchStep> {
  await delay(session.flushIntervalMs, session.signal);
  if (session.signal.aborted) {
    return { kind: 'stop' };
  }
  const results = await session.eventStore.readEvents(session.runId, cursor);
  if (results.length === 0 && !session.isRunActive()) {
    return { kind: 'inactive' };
  }
  if (results.length === 0) {
    return { kind: 'heartbeat' };
  }
  if (!writeBatch(session.raw, results)) {
    return { kind: 'stop' };
  }
  return {
    kind: 'events',
    cursor: lastEventId(results, cursor),
    reachedTerminal: hasTerminalEvent(results),
  };
}

async function endIfRunStopped(session: StreamSession, cursor: number): Promise<boolean> {
  if (session.isRunActive()) {
    return false;
  }
  const late = await session.eventStore.readEvents(session.runId, cursor);
  if (late.length > 0 && !writeBatch(session.raw, late)) {
    return true;
  }
  if (hasTerminalEvent(late) || (await historyHasTerminal(session))) {
    return true;
  }
  writeRaw(session.raw, formatStreamError());
  return true;
}

async function historyHasTerminal(session: StreamSession): Promise<boolean> {
  const history = await session.eventStore.readEvents(session.runId, 0);
  return hasTerminalEvent(history);
}

function watchForAppend(session: StreamSession): EventWake {
  const controller = new AbortController();
  const onParentAbort = (): void => {
    controller.abort();
  };
  if (session.signal.aborted) {
    controller.abort();
  } else {
    session.signal.addEventListener('abort', onParentAbort);
  }
  const promise = session.eventStore.waitForEvents(
    session.runId,
    nextWaitMs(session),
    controller.signal,
  );
  return {
    promise,
    cancel: () => {
      controller.abort();
      session.signal.removeEventListener('abort', onParentAbort);
    },
  };
}

function nextWaitMs(session: StreamSession): number {
  const remainingMs = session.maxStreamSeconds * 1000 - (Date.now() - session.startedAtMs);
  if (remainingMs < session.heartbeatIntervalMs) {
    return Math.max(remainingMs, 0);
  }
  return session.heartbeatIntervalMs;
}

function isStreamExpired(session: StreamSession): boolean {
  return Date.now() - session.startedAtMs >= session.maxStreamSeconds * 1000;
}

function writeBatch(raw: ServerResponse, results: ReadEventResult[]): boolean {
  if (results.length === 0) {
    return true;
  }
  return writeRaw(raw, formatEventBatch(results));
}

function writeRaw(raw: ServerResponse, payload: string): boolean {
  if (payload.length === 0 || raw.writableEnded || raw.destroyed) {
    return false;
  }
  try {
    raw.write(payload);
    return true;
  } catch (writeError: unknown) {
    void writeError;
    return false;
  }
}

function delay(timeoutMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(finish, timeoutMs);
    function finish(): void {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    signal.addEventListener('abort', finish);
  });
}
