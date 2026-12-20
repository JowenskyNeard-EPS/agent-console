import { StoredEventSchema, type StoredEvent } from '@console/shared';
import { readSseStream, type SseMessage, type SseRead } from './read-sse.js';

export function postRun(baseUrl: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}/api/runs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function openEvents(
  baseUrl: string,
  runId: string,
  cursor?: { after?: string; lastEventId?: string },
): Promise<Response> {
  const query = cursor?.after === undefined ? '' : `?after=${encodeURIComponent(cursor.after)}`;
  const headers: Record<string, string> = {};
  if (cursor?.lastEventId !== undefined) {
    headers['Last-Event-ID'] = cursor.lastEventId;
  }
  return fetch(`${baseUrl}/api/runs/${runId}/events${query}`, { headers });
}

export async function readRunStream(
  response: Response,
  stopAfter?: (message: SseMessage) => boolean,
): Promise<SseRead & { events: StoredEvent[] }> {
  const read = await readSseStream(response, { stopAfter });
  return { ...read, events: runEventsFrom(read.messages) };
}

export function runEventsFrom(messages: SseMessage[]): StoredEvent[] {
  const events: StoredEvent[] = [];
  for (const message of messages) {
    if (message.event !== 'run_event' || message.data === null) {
      continue;
    }
    const payload: unknown = JSON.parse(message.data);
    events.push(StoredEventSchema.parse(payload));
  }
  return events;
}

export async function stopRun(baseUrl: string, runId: string): Promise<Response> {
  return fetch(`${baseUrl}/api/runs/${runId}/stop`, { method: 'POST' });
}

export async function postApproval(
  baseUrl: string,
  runId: string,
  body: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}/api/runs/${runId}/approval`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
