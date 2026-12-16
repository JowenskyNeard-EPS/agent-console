import {
  TERMINAL_EVENT_TYPES,
  type ReadEventResult,
  type StoredEvent,
  type UnreadableEvent,
} from '@console/shared';

export function formatEventBatch(results: ReadEventResult[]): string {
  let payload = '';
  for (const result of results) {
    payload += formatReadResult(result);
  }
  return payload;
}

function formatReadResult(result: ReadEventResult): string {
  if (result.kind === 'unreadable') {
    return formatUnreadableEvent(result.unreadable);
  }
  return formatRunEvent(result.event);
}

function formatRunEvent(event: StoredEvent): string {
  const data = JSON.stringify(event);
  return `id: ${event.id}\nevent: run_event\ndata: ${data}\n\n`;
}

// The stored reason can quote the bad payload. Callers only learn the id.
function formatUnreadableEvent(unreadable: UnreadableEvent): string {
  const data = JSON.stringify({ id: unreadable.id });
  return `event: unreadable\ndata: ${data}\n\n`;
}

export function formatStreamError(): string {
  return 'event: stream_error\ndata: {"code":"run_ended_unexpectedly"}\n\n';
}

export function formatHeartbeat(): string {
  return ': ping\n\n';
}

export function hasTerminalEvent(results: ReadEventResult[]): boolean {
  for (const result of results) {
    if (result.kind === 'event' && isTerminalEventType(result.event.type)) {
      return true;
    }
  }
  return false;
}

function isTerminalEventType(eventType: string): boolean {
  for (const terminalEventType of TERMINAL_EVENT_TYPES) {
    if (terminalEventType === eventType) {
      return true;
    }
  }
  return false;
}

export function lastEventId(results: ReadEventResult[], fallback: number): number {
  let cursor = fallback;
  for (const result of results) {
    cursor = readResultId(result);
  }
  return cursor;
}

function readResultId(result: ReadEventResult): number {
  if (result.kind === 'event') {
    return result.event.id;
  }
  return result.unreadable.id;
}
