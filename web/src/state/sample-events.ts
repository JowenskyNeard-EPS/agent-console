import {
  EVENT_SCHEMA_VERSION,
  StoredEventSchema,
  type NewEvent,
  type StoredEvent,
} from '@console/shared';

export function storedEvent(id: number, body: NewEvent, at?: string): StoredEvent {
  const payload: Record<string, unknown> = {
    v: EVENT_SCHEMA_VERSION,
    runId: 'run_test',
    id,
    at: at ?? timeForId(id),
  };
  const entries = Object.entries(body);
  for (const [key, value] of entries) {
    payload[key] = value;
  }
  return StoredEventSchema.parse(payload);
}

export function timeForId(id: number): string {
  const baseMs = Date.parse('2026-12-14T12:00:00.000Z');
  return new Date(baseMs + id * 1000).toISOString();
}
