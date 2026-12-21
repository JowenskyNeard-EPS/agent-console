import type { ServerResponse } from 'node:http';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { readVisitorKey } from '../limits/visitor-key.js';
import type { NotifyingEventStore } from '../runs/event-notifier.js';
import type { RunRegistry } from '../runs/run-registry.js';
import { readRunId, sendApiError } from './api-response.js';
import { readEventCursor } from './event-cursor.js';
import { streamRunEvents } from './event-stream-session.js';
import { hasTerminalEvent } from './sse-format.js';
import type { StreamGate } from './stream-gate.js';

export type EventStreamRouteOptions = {
  eventStore: NotifyingEventStore;
  registry: RunRegistry;
  streamGate: StreamGate;
  flushIntervalMs: number;
  heartbeatIntervalMs: number;
  maxStreamSeconds: number;
  reportError: (error: unknown) => void;
};

export function registerEventStreamRoute(
  routes: FastifyInstance,
  options: EventStreamRouteOptions,
): void {
  routes.get('/runs/:runId/events', async (request, reply) => {
    await handleEventStream(request, reply, options);
  });
}

async function handleEventStream(
  request: FastifyRequest,
  reply: FastifyReply,
  options: EventStreamRouteOptions,
): Promise<void> {
  const runId = readRunId(request.params);
  if (runId === undefined) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  const cursor = readEventCursor(request);
  if (!cursor.ok) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  const exists = await options.eventStore.runExists(runId);
  if (!exists) {
    sendApiError(reply, 404, 'run_not_found');
    return;
  }
  const caughtUp = await isCaughtUpPastTerminal(options, runId, cursor.afterEventId);
  if (caughtUp) {
    reply.code(204).send();
    return;
  }
  openEventStream(reply, options, {
    runId,
    afterEventId: cursor.afterEventId,
    visitor: readVisitorKey(request.ip),
  });
}

async function isCaughtUpPastTerminal(
  options: EventStreamRouteOptions,
  runId: string,
  afterEventId: number,
): Promise<boolean> {
  if (options.registry.isRunActive(runId)) {
    return false;
  }
  const pending = await options.eventStore.readEvents(runId, afterEventId);
  if (pending.length > 0) {
    return false;
  }
  const history = await options.eventStore.readEvents(runId, 0);
  return hasTerminalEvent(history);
}

type StreamTarget = {
  runId: string;
  afterEventId: number;
  // The visitor key from the client address. Used for the per-visitor cap, never written.
  visitor: string;
};

function openEventStream(
  reply: FastifyReply,
  options: EventStreamRouteOptions,
  target: StreamTarget,
): void {
  const streamController = new AbortController();
  const openStream = {
    abort: () => {
      streamController.abort();
    },
    end: () => {
      endRaw(reply.raw);
    },
  };
  const release = options.streamGate.tryOpen(openStream, target.visitor);
  if (release === undefined) {
    sendApiError(reply, 429, 'stream_limit');
    return;
  }
  reply.hijack();
  writeSseHeaders(reply.raw);
  reply.raw.on('close', () => {
    streamController.abort();
  });
  void runStream(reply.raw, options, target, streamController.signal)
    .catch((error: unknown) => {
      options.reportError(error);
    })
    .finally(() => {
      release();
      endRaw(reply.raw);
    });
}

function runStream(
  raw: ServerResponse,
  options: EventStreamRouteOptions,
  target: StreamTarget,
  signal: AbortSignal,
): Promise<void> {
  return streamRunEvents({
    eventStore: options.eventStore,
    runId: target.runId,
    afterEventId: target.afterEventId,
    raw,
    signal,
    isRunActive: () => options.registry.isRunActive(target.runId),
    flushIntervalMs: options.flushIntervalMs,
    heartbeatIntervalMs: options.heartbeatIntervalMs,
    maxStreamSeconds: options.maxStreamSeconds,
    startedAtMs: Date.now(),
  });
}

function writeSseHeaders(raw: ServerResponse): void {
  raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
}

function endRaw(raw: ServerResponse): void {
  if (raw.writableEnded || raw.destroyed) {
    return;
  }
  raw.end();
}
