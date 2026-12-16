import type { FastifyRequest } from 'fastify';
import { z } from 'zod';

const cursorQuerySchema = z.strictObject({
  after: z.string().optional(),
});

export type EventCursor = { ok: true; afterEventId: number } | { ok: false };

export function readEventCursor(request: FastifyRequest): EventCursor {
  const headerCursor = readHeaderCursor(request.headers['last-event-id']);
  if (headerCursor !== undefined) {
    return headerCursor;
  }
  return readQueryCursor(request.query);
}

function readHeaderCursor(header: string | string[] | undefined): EventCursor | undefined {
  if (header === undefined) {
    return undefined;
  }
  if (Array.isArray(header)) {
    return { ok: false };
  }
  if (header.length === 0) {
    return undefined;
  }
  return parseCursor(header);
}

function readQueryCursor(query: unknown): EventCursor {
  const parsed = cursorQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { ok: false };
  }
  if (parsed.data.after === undefined) {
    return { ok: true, afterEventId: 0 };
  }
  return parseCursor(parsed.data.after);
}

function parseCursor(value: string): EventCursor {
  const afterEventId = parseNonNegativeInteger(value);
  if (afterEventId === undefined) {
    return { ok: false };
  }
  return { ok: true, afterEventId };
}

function parseNonNegativeInteger(value: string): number | undefined {
  if (value.length === 0) {
    return undefined;
  }
  for (const character of value) {
    if (character < '0' || character > '9') {
      return undefined;
    }
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    return undefined;
  }
  return parsed;
}
