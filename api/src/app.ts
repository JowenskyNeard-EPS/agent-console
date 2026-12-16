import { HealthResponseSchema, type HealthResponse } from '@console/shared';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import type { ModelProvider } from './agent/model-provider.js';
import type { EventStore } from './events/event-store.js';
import { registerEventStreamRoute } from './routes/event-stream-route.js';
import { registerRunRoutes } from './routes/runs-routes.js';
import { createStreamGate, type StreamGate } from './routes/stream-gate.js';
import { createNotifyingEventStore, type NotifyingEventStore } from './runs/event-notifier.js';
import { createRunRegistry, type RunRegistry } from './runs/run-registry.js';

const DEFAULT_MAX_ACTIVE_RUNS = 5;
const DEFAULT_MAX_OPEN_STREAMS = 20;
const DEFAULT_FLUSH_INTERVAL_MS = 50;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 15000;
const DEFAULT_MAX_STREAM_SECONDS = 300;

export type BuildAppOptions = {
  logger: FastifyServerOptions['logger'];
  eventStore: EventStore;
  modelProvider: ModelProvider;
  maxActiveRuns?: number;
  maxOpenStreams?: number;
  flushIntervalMs?: number;
  heartbeatIntervalMs?: number;
  maxStreamSeconds?: number;
};

type AppSettings = {
  maxActiveRuns: number;
  maxOpenStreams: number;
  flushIntervalMs: number;
  heartbeatIntervalMs: number;
  maxStreamSeconds: number;
};

type ApiRouteDeps = {
  notifyingStore: NotifyingEventStore;
  registry: RunRegistry;
  streamGate: StreamGate;
  settings: AppSettings;
  reportError: (error: unknown) => void;
};

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const settings = readSettings(options);
  const notifyingStore = createNotifyingEventStore(options.eventStore);
  const app = Fastify({
    logger: options.logger,
    forceCloseConnections: true,
  });
  const reportError = (error: unknown): void => {
    logRunError(app, error);
  };
  const registry = createRunRegistry({
    eventStore: notifyingStore,
    modelProvider: options.modelProvider,
    reportError,
    maxActiveRuns: settings.maxActiveRuns,
  });
  const streamGate = createStreamGate(settings.maxOpenStreams);
  registerShutdown(app, registry, streamGate, notifyingStore);
  registerApiRoutes(app, { notifyingStore, registry, streamGate, settings, reportError });
  return app;
}

function readSettings(options: BuildAppOptions): AppSettings {
  return {
    maxActiveRuns: options.maxActiveRuns ?? DEFAULT_MAX_ACTIVE_RUNS,
    maxOpenStreams: options.maxOpenStreams ?? DEFAULT_MAX_OPEN_STREAMS,
    flushIntervalMs: options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS,
    heartbeatIntervalMs: options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS,
    maxStreamSeconds: options.maxStreamSeconds ?? DEFAULT_MAX_STREAM_SECONDS,
  };
}

function registerShutdown(
  app: FastifyInstance,
  registry: RunRegistry,
  streamGate: StreamGate,
  eventStore: NotifyingEventStore,
): void {
  app.addHook('preClose', async () => {
    registry.abortAll();
    streamGate.closeAll();
    await registry.waitUntilIdle();
    await eventStore.close();
  });
}

function registerApiRoutes(app: FastifyInstance, deps: ApiRouteDeps): void {
  app.register(
    (routes) => {
      routes.get('/health', () => {
        const body = { status: 'ok' } satisfies HealthResponse;
        return HealthResponseSchema.parse(body);
      });
      registerRunRoutes(routes, {
        eventStore: deps.notifyingStore,
        registry: deps.registry,
      });
      registerEventStreamRoute(routes, {
        eventStore: deps.notifyingStore,
        registry: deps.registry,
        streamGate: deps.streamGate,
        flushIntervalMs: deps.settings.flushIntervalMs,
        heartbeatIntervalMs: deps.settings.heartbeatIntervalMs,
        maxStreamSeconds: deps.settings.maxStreamSeconds,
        reportError: deps.reportError,
      });
    },
    { prefix: '/api' },
  );
}

function logRunError(app: FastifyInstance, error: unknown): void {
  if (error instanceof Error) {
    app.log.error(error);
    return;
  }
  app.log.error({ error }, 'run failed');
}
