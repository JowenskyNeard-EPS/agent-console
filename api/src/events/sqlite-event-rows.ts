import {
  EVENT_SCHEMA_VERSION,
  NewEventSchema,
  isTerminalEventType,
  parseStoredEvent,
  type NewEvent,
  type ReadEventResult,
  type StoredEvent,
} from '@console/shared';
import { InvalidEventError } from './event-store.js';

export type LastEventRow = {
  id: number;
  type: string;
};

export type StoredEventRow = {
  id: number;
  at: string;
  v: number;
  type: string;
  payload: string;
};

export type RefundRow = {
  refund_id: string;
  charge_id: string;
  amount_cents: number;
};

export type RunCountRow = {
  run_count: number;
};

export type LastEventTypeRow = {
  run_id: string;
  type: string;
};

export function openRunIdsFrom(rows: LastEventTypeRow[]): string[] {
  const openRunIds: string[] = [];
  for (const row of rows) {
    if (!isTerminalEventType(row.type)) {
      openRunIds.push(row.run_id);
    }
  }
  return openRunIds;
}
export function parseNewEvent(runId: string, newEvent: NewEvent): NewEvent {
  const parsed = NewEventSchema.safeParse(newEvent);
  if (!parsed.success) {
    throw new InvalidEventError(runId, parsed.error.message);
  }
  return parsed.data;
}

export function storedEventFrom(
  runId: string,
  eventId: number,
  storedAt: string,
  newEvent: NewEvent,
): StoredEvent {
  const parsed = parseStoredEvent({
    v: EVENT_SCHEMA_VERSION,
    runId,
    id: eventId,
    at: storedAt,
    ...newEvent,
  });
  if (!parsed.ok) {
    throw new InvalidEventError(runId, parsed.reason);
  }
  return parsed.event;
}

export function readStoredEventRow(runId: string, row: StoredEventRow): ReadEventResult {
  try {
    return parseStoredEventRow(runId, row);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unreadable event';
    return unreadableResult(row.id, row.payload, reason);
  }
}

function parseStoredEventRow(runId: string, row: StoredEventRow): ReadEventResult {
  const payload = parsePayloadObject(row.payload);
  if (!payload.ok) {
    return unreadableResult(row.id, row.payload, payload.reason);
  }
  // A stored payload is untrusted and may repeat envelope keys. The row wins.
  const rawEvent = {
    ...payload.body,
    v: row.v,
    runId,
    id: row.id,
    at: row.at,
    type: row.type,
  };
  const parsed = parseStoredEvent(rawEvent);
  if (!parsed.ok) {
    return unreadableResult(row.id, row.payload, parsed.reason);
  }
  return { kind: 'event', event: parsed.event };
}

function parsePayloadObject(
  payload: string,
): { ok: true; body: Record<string, unknown> } | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload) as unknown;
  } catch {
    return { ok: false, reason: 'Payload is not valid JSON' };
  }
  if (!isJsonObject(parsed)) {
    return { ok: false, reason: 'Payload is not a JSON object' };
  }
  return { ok: true, body: parsed };
}

// Payload keys depend on the event type, so the parsed body is an open record.
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unreadableResult(eventId: number, rawPayload: string, reason: string): ReadEventResult {
  return {
    kind: 'unreadable',
    unreadable: {
      id: eventId,
      rawPayload,
      reason,
    },
  };
}

// The payload is all fields except type.
export function payloadJson(newEvent: NewEvent): string {
  const body: Record<string, unknown> = {};
  for (const [fieldName, fieldValue] of Object.entries(newEvent)) {
    if (fieldName !== 'type') {
      body[fieldName] = fieldValue;
    }
  }
  return JSON.stringify(body);
}
