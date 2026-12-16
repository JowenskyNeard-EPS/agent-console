import type { StoredEvent } from '@console/shared';
import { toolLabel } from './tool-rows.js';

export type TraceRowView =
  | {
      kind: 'event';
      id: number;
      at: string;
      eventType: string;
      summary: string;
      detailJson: string;
    }
  | {
      kind: 'tokens';
      id: number;
      at: string;
      summary: string;
      text: string;
      detailJson: string;
    }
  | {
      kind: 'unreadable';
      id: number;
    };

export function buildTraceRows(events: StoredEvent[], unreadableIds: number[]): TraceRowView[] {
  const rows = rowsFromEvents(events);
  for (const eventId of unreadableIds) {
    rows.push({ kind: 'unreadable', id: eventId });
  }
  return sortRows(rows);
}

export function formatEventTime(isoTime: string): string {
  return new Date(isoTime).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
}

function rowsFromEvents(events: StoredEvent[]): TraceRowView[] {
  const rows: TraceRowView[] = [];
  const seenCallIds: string[] = [];
  for (const event of events) {
    if (event.type === 'token_chunk') {
      pushTokenRow(rows, events, event, seenCallIds);
      continue;
    }
    rows.push(eventTraceRow(event));
  }
  return rows;
}

function pushTokenRow(
  rows: TraceRowView[],
  events: StoredEvent[],
  event: StoredEvent & { type: 'token_chunk' },
  seenCallIds: string[],
): void {
  if (seenCallIds.includes(event.callId)) {
    return;
  }
  seenCallIds.push(event.callId);
  const chunks = chunksForCall(events, event.callId);
  const first = chunks[0];
  const last = chunks[chunks.length - 1];
  if (first === undefined || last === undefined) {
    return;
  }
  rows.push({
    kind: 'tokens',
    id: first.id,
    at: last.at,
    summary: 'Agent text',
    text: joinChunkText(chunks),
    detailJson: JSON.stringify(chunks, null, 2),
  });
}

function chunksForCall(
  events: StoredEvent[],
  callId: string,
): Array<StoredEvent & { type: 'token_chunk' }> {
  const chunks: Array<StoredEvent & { type: 'token_chunk' }> = [];
  for (const event of events) {
    if (event.type === 'token_chunk' && event.callId === callId) {
      chunks.push(event);
    }
  }
  return chunks;
}

function joinChunkText(chunks: Array<StoredEvent & { type: 'token_chunk' }>): string {
  let text = '';
  for (const chunk of chunks) {
    text += chunk.text;
  }
  return text;
}

function eventTraceRow(event: StoredEvent): TraceRowView {
  return {
    kind: 'event',
    id: event.id,
    at: event.at,
    eventType: event.type,
    summary: eventSummary(event),
    detailJson: JSON.stringify(event, null, 2),
  };
}

function eventSummary(event: StoredEvent): string {
  switch (event.type) {
    case 'run_started':
      return `Started ${event.scenarioId}`;
    case 'model_call':
      return `Model call ${event.step}`;
    case 'token_chunk':
      return 'Agent text';
    case 'tool_call':
      return toolLabel(event.toolName);
    case 'tool_result':
      return event.ok ? `${toolLabel(event.toolName)} ok` : `${toolLabel(event.toolName)} failed`;
    case 'approval_requested':
      return 'Approval requested';
    case 'approval_decided':
      return `Approval ${event.decision}`;
    case 'run_interrupted':
      return 'Run stopped';
    case 'run_failed':
      return 'Run failed';
    case 'run_completed':
      return 'Run completed';
    case 'guard_flagged':
      return 'Guard flagged';
    default: {
      const unexpected: never = event;
      return unexpected;
    }
  }
}

function sortRows(rows: TraceRowView[]): TraceRowView[] {
  const sorted = rows.slice();
  sorted.sort((left, right) => left.id - right.id);
  return sorted;
}
