import { isTerminalEventType, parseStoredEvent, type StoredEvent } from '@console/shared';
import { createSseParser, type SseMessage, type SseParser } from './sse-parser.js';
import type { StreamHandlers, StreamRunRequest, StreamRunResult } from './run-client.js';

export type OpenOutcome =
  { kind: 'stop'; result: StreamRunResult } | { kind: 'retry'; afterEventId: number };

type Cursor = {
  afterEventId: number;
};

type ChunkReader = {
  reader: ReadableStreamDefaultReader<Uint8Array>;
  decoder: TextDecoder;
  parser: SseParser;
  request: StreamRunRequest;
  cursor: Cursor;
};

export async function readEventBody(
  response: Response,
  request: StreamRunRequest,
  afterEventId: number,
): Promise<OpenOutcome> {
  const body = response.body;
  if (body === null) {
    return { kind: 'retry', afterEventId };
  }
  const cursor: Cursor = { afterEventId };
  try {
    return await readChunks({
      reader: body.getReader(),
      decoder: new TextDecoder(),
      parser: createSseParser(),
      request,
      cursor,
    });
  } catch (error: unknown) {
    if (request.signal.aborted || isAbortError(error)) {
      return { kind: 'stop', result: { status: 'aborted' } };
    }
    return { kind: 'retry', afterEventId: cursor.afterEventId };
  }
}

export function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) {
    return false;
  }
  const name = error.name;
  return typeof name === 'string' && name === 'AbortError';
}

async function readChunks(input: ChunkReader): Promise<OpenOutcome> {
  while (!input.request.signal.aborted) {
    const chunk = await input.reader.read();
    if (chunk.done) {
      return { kind: 'retry', afterEventId: input.cursor.afterEventId };
    }
    const text = input.decoder.decode(chunk.value, { stream: true });
    const stop = applyMessages(input.parser.push(text), input.request.handlers, input.cursor);
    if (stop !== null) {
      await input.reader.cancel();
      return { kind: 'stop', result: { status: stop } };
    }
  }
  await input.reader.cancel();
  return { kind: 'stop', result: { status: 'aborted' } };
}

function applyMessages(
  messages: SseMessage[],
  handlers: StreamHandlers,
  cursor: Cursor,
): 'finished' | 'stream_error' | null {
  for (const message of messages) {
    const stop = applyMessage(message, handlers, cursor);
    if (stop !== null) {
      return stop;
    }
  }
  return null;
}

function applyMessage(
  message: SseMessage,
  handlers: StreamHandlers,
  cursor: Cursor,
): 'finished' | 'stream_error' | null {
  rememberId(message, cursor);
  if (message.eventName === 'unreadable') {
    handlers.onUnreadable(cursor.afterEventId);
    return null;
  }
  if (message.eventName === 'stream_error') {
    return 'stream_error';
  }
  if (message.eventName !== 'run_event') {
    return null;
  }
  return applyRunEvent(message.data, handlers, cursor);
}

function applyRunEvent(data: string, handlers: StreamHandlers, cursor: Cursor): 'finished' | null {
  const event = readStoredEvent(data);
  if (event === undefined) {
    handlers.onUnreadable(cursor.afterEventId);
    return null;
  }
  handlers.onEvent(event);
  if (isTerminalEventType(event.type)) {
    return 'finished';
  }
  return null;
}

function rememberId(message: SseMessage, cursor: Cursor): void {
  if (message.id === null || !isWholeNumber(message.id)) {
    return;
  }
  cursor.afterEventId = Number(message.id);
}

function readStoredEvent(data: string): StoredEvent | undefined {
  try {
    const payload: unknown = JSON.parse(data);
    const parsed = parseStoredEvent(payload);
    if (!parsed.ok) {
      return undefined;
    }
    return parsed.event;
  } catch {
    return undefined;
  }
}

function isWholeNumber(value: string): boolean {
  if (value.length === 0) {
    return false;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 && String(parsed) === value;
}
