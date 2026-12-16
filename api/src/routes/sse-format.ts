import {
  isTerminalEventType,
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

// Callers only learn the id. The id line advances Last-Event-ID past this row.
function formatUnreadableEvent(unreadable: UnreadableEvent): string {
  const data = JSON.stringify({ id: unreadable.id });
  return `id: ${unreadable.id}\nevent: unreadable\ndata: ${data}\n\n`;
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
