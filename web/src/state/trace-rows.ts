import { isTerminalEventType, type StoredEvent } from '@console/shared';
import {
  agentTextSummary,
  eventSummary,
  formatRelativeTime,
  needsAttention,
} from './trace-summaries.js';

type TraceRowContent =
  | {
      kind: 'event';
      id: number;
      at: string;
      relativeTime: string | null;
      eventType: string;
      summary: string;
      needsAttention: boolean;
      detailJson: string;
    }
  | {
      kind: 'tokens';
      id: number;
      at: string;
      relativeTime: string | null;
      summary: string;
      text: string;
      detailJson: string;
    }
  | {
      kind: 'unreadable';
      id: number;
    };

// step is the model call a row belongs to; null before the first model call and on the
// run_started and final rows, which stay unindented.
type TraceRowGroup = {
  step: number | null;
  isIndented: boolean;
};

export type TraceRowView = TraceRowContent & TraceRowGroup;

type TokenChunkEvent = StoredEvent & { type: 'token_chunk' };

export function buildTraceRows(events: StoredEvent[], unreadableIds: number[]): TraceRowView[] {
  const rows = rowsFromEvents(events);
  for (const eventId of unreadableIds) {
    rows.push({ kind: 'unreadable', id: eventId });
  }
  return groupRowsByStep(sortRows(rows), events);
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

function rowsFromEvents(events: StoredEvent[]): TraceRowContent[] {
  const rows: TraceRowContent[] = [];
  const seenCallIds: string[] = [];
  const startedAt = findRunStartedAt(events);
  for (const event of events) {
    if (event.type === 'token_chunk') {
      pushTokenRow({ rows, events, event, seenCallIds, startedAt });
      continue;
    }
    rows.push(eventTraceRow(event, events, startedAt));
  }
  return rows;
}

function findRunStartedAt(events: StoredEvent[]): string | null {
  for (const event of events) {
    if (event.type === 'run_started') {
      return event.at;
    }
  }
  return null;
}

function relativeTimeFor(startedAt: string | null, at: string): string | null {
  if (startedAt === null) {
    return null;
  }
  return formatRelativeTime(startedAt, at);
}

function pushTokenRow(input: {
  rows: TraceRowContent[];
  events: StoredEvent[];
  event: TokenChunkEvent;
  seenCallIds: string[];
  startedAt: string | null;
}): void {
  if (input.seenCallIds.includes(input.event.callId)) {
    return;
  }
  input.seenCallIds.push(input.event.callId);
  const chunks = chunksForCall(input.events, input.event.callId);
  const first = chunks[0];
  const last = chunks[chunks.length - 1];
  if (first === undefined || last === undefined) {
    return;
  }
  const text = joinChunkText(chunks);
  input.rows.push({
    kind: 'tokens',
    id: first.id,
    at: last.at,
    relativeTime: relativeTimeFor(input.startedAt, last.at),
    summary: agentTextSummary(text),
    text,
    detailJson: JSON.stringify(chunks, null, 2),
  });
}

function chunksForCall(events: StoredEvent[], callId: string): TokenChunkEvent[] {
  const chunks: TokenChunkEvent[] = [];
  for (const event of events) {
    if (event.type === 'token_chunk' && event.callId === callId) {
      chunks.push(event);
    }
  }
  return chunks;
}

function joinChunkText(chunks: TokenChunkEvent[]): string {
  let text = '';
  for (const chunk of chunks) {
    text += chunk.text;
  }
  return text;
}

function eventTraceRow(
  event: StoredEvent,
  events: StoredEvent[],
  startedAt: string | null,
): TraceRowContent {
  return {
    kind: 'event',
    id: event.id,
    at: event.at,
    relativeTime: relativeTimeFor(startedAt, event.at),
    eventType: event.type,
    summary: eventSummary(event, events),
    needsAttention: needsAttention(event),
    detailJson: JSON.stringify(event, null, 2),
  };
}

function sortRows(rows: TraceRowContent[]): TraceRowContent[] {
  const sorted = rows.slice();
  sorted.sort((left, right) => left.id - right.id);
  return sorted;
}

function groupRowsByStep(rows: TraceRowContent[], events: StoredEvent[]): TraceRowView[] {
  const eventsById = new Map<number, StoredEvent>();
  for (const event of events) {
    eventsById.set(event.id, event);
  }
  const grouped: TraceRowView[] = [];
  let currentStep: number | null = null;
  for (const row of rows) {
    const event = eventsById.get(row.id);
    if (event?.type === 'model_call') {
      currentStep = event.step;
      grouped.push({ ...row, step: event.step, isIndented: false });
      continue;
    }
    if (event !== undefined && isOutsideSteps(event)) {
      grouped.push({ ...row, step: null, isIndented: false });
      continue;
    }
    grouped.push({ ...row, step: currentStep, isIndented: currentStep !== null });
  }
  return grouped;
}

function isOutsideSteps(event: StoredEvent): boolean {
  return event.type === 'run_started' || isTerminalEventType(event.type);
}
