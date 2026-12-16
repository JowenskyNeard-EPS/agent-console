import type { StoredEvent } from '@console/shared';
import type { StreamHandlers, StreamRunResult } from '../api/run-client.js';
import { appendEventId, appendStoredEvent } from './event-list.js';
import type { SessionNotice } from './useRunSession.js';

export type StreamControls = {
  setEvents: (update: (events: StoredEvent[]) => StoredEvent[]) => void;
  setUnreadableIds: (update: (ids: number[]) => number[]) => void;
  setIsReconnecting: (value: boolean) => void;
  setIsStarting: (value: boolean) => void;
  setNotice: (notice: SessionNotice) => void;
  isStartingRef: { current: boolean };
};

export function createHandlers(isCurrent: () => boolean, setters: StreamControls): StreamHandlers {
  return {
    onEvent(event) {
      if (!isCurrent()) {
        return;
      }
      setters.setEvents((current) => appendStoredEvent(current, event));
      setters.setIsReconnecting(false);
      setters.setIsStarting(false);
      setters.isStartingRef.current = false;
    },
    onUnreadable(eventId) {
      if (!isCurrent()) {
        return;
      }
      setters.setUnreadableIds((current) => appendEventId(current, eventId));
    },
    onReconnecting() {
      if (!isCurrent()) {
        return;
      }
      setters.setIsReconnecting(true);
    },
  };
}

export function finishStream(input: StreamControls & { result: StreamRunResult }): void {
  const next = noticeForStatus(input.result.status);
  if (
    next === null &&
    input.result.status !== 'finished' &&
    input.result.status !== 'stream_error'
  ) {
    return;
  }
  input.setIsReconnecting(false);
  input.isStartingRef.current = false;
  input.setIsStarting(false);
  if (next !== null) {
    input.setNotice(next);
  }
}

function noticeForStatus(status: StreamRunResult['status']): SessionNotice {
  if (status === 'not_found') {
    return 'not_found';
  }
  if (status === 'busy') {
    return 'busy';
  }
  if (status === 'stream_error') {
    return 'stream_error';
  }
  if (status === 'failed') {
    return 'stream_failed';
  }
  return null;
}
