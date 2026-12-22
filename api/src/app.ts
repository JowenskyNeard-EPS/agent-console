import { HealthResponseSchema, type HealthResponse } from '@console/shared';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyServerOptions,
} from 'fastify';
import type { ModelProvider } from './agent/model-provider.js';
import type { EventStore } from './events/event-store.js';
import { LIMIT_DEFAULTS } from './limits-config.js';
import type { LiveAccess } from './live/live-access.js';
import { createLiveSessionDesk, type LiveSessionDesk } from './live/live-session-desk.js';
import { createRunRateLimiter } from './limits/run-rate-limiter.js';
import type { StartLimits } from './limits/start-limits.js';
import { createVisitorRunTracker } from './limits/visitor-run-tracker.js';
import { buildTrustProxy, withPrivateRequestLog } from './client-address.js';
import { sendApiError } from './routes/api-response.js';
import { registerEventStreamRoute } from './routes/event-stream-route.js';
import { registerLiveRoutes } from './routes/live-routes.js';
import { registerRunRoutes } from './routes/runs-routes.js';
import { registerWebDist } from './routes/web-dist.js';
import { createStreamGate, type StreamGate } from './routes/stream-gate.js';
import { createApprovalDesk, type ApprovalDesk } from './runs/approval-desk.js';
import { createNotifyingEventStore, type NotifyingEventStore } from './runs/event-notifier.js';
import { createRunRegistry, type RunRegistry } from './runs/run-registry.js';
import { createStoredRunWatch } from './runs/stored-run-watch.js';

const DEFAULT_FLUSH_INTERVAL_MS = 50;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 15000;
const DEFAULT_MAX_STREAM_SECONDS = 300;
export const DEFAULT_MAX_STORED_RUNS = 2000;
// Fastify's default of 100 rejects the id before the schema and writes the raw URL.
export const ROUTE_PARAM_LIMIT = 256;
// Wrong live passcodes per visitor. A right one does not count.
const PASSCODE_ATTEMPTS_PER_MINUTE = 3;
const PASSCODE_ATTEMPTS_PER_HOUR = 10;

export type BuildAppOptions = {
  logger: FastifyServerOptions['logger'];
  eventStore: EventStore;
  // The scripted provider every visitor gets.
  modelProvider: ModelProvider;
  // Set only when MODEL_PROVIDER is live. Live opens for one browser at a time, by passcode.
  live?: LiveAccess;
  maxActiveRuns?: number;
  maxOpenStreams?: number;
  flushIntervalMs?: number;
  heartbeatIntervalMs?: number;
  maxStreamSeconds?: number;
  maxStoredRuns?: number;
  approvalTimeoutMs?: number;
  webDistPath?: string;
  // Per-visitor limits. A visitor is the client address Fastify reports as request.ip.
  trustProxyHops?: number;
  runsPerMinute?: number;
  runsPerHour?: number;
  maxActiveRunsPerVisitor?: number;
  maxOpenStreamsPerVisitor?: number;
  now?: () => number;
};

type AppSettings = {
  maxActiveRuns: number;
  maxOpenStreams: number;
  flushIntervalMs: number;
  heartbeatIntervalMs: number;
  maxStreamSeconds: number;
  maxStoredRuns: number;
  approvalTimeoutMs: number;
  trustProxyHops: number;
  runsPerMinute: number;
  runsPerHour: number;
  maxActiveRunsPerVisitor: number;
  maxOpenStreamsPerVisitor: number;
};

type ApiRouteDeps = {
  notifyingStore: NotifyingEventStore;
  registry: RunRegistry;
  approvalDesk: ApprovalDesk;
  streamGate: StreamGate;
  startLimits: StartLimits;
  liveSessions: LiveSessionDesk;
  live: LiveAccess | undefined;
  settings: AppSettings;
  reportError: (error: unknown) => void;
  now: () => number;
};

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const settings = readSettings(options);
  const notifyingStore = createNotifyingEventStore(options.eventStore);
  const app = Fastify({
    logger: withPrivateRequestLog(options.logger),
    // Never true. With 0 hops, X-Forwarded-For is ignored.
    trustProxy: buildTrustProxy(settings.trustProxyHops),
    forceCloseConnections: true,
    routerOptions: {
      maxParamLength: ROUTE_PARAM_LIMIT,
    },
    frameworkErrors(error, _request, reply) {
      logRunError(reply.server, error);
      sendFixedError(reply, error);
    },
  });
  const reportError = (error: unknown): void => {
    logRunError(app, error);
  };
  // Clients receive a fixed code. The original error is logged, not returned.
  registerErrorHandlers(app, reportError);
  const approvalDesk = createApprovalDesk({ approvalTimeoutMs: settings.approvalTimeoutMs });
  const registry = createRunRegistry({
    eventStore: notifyingStore,
    modelProvider: options.modelProvider,
    approvalDesk,
    reportError,
    maxActiveRuns: settings.maxActiveRuns,
    live: options.live,
  });
  const now = options.now ?? Date.now;
  const liveSessions = createLiveSessionDesk({
    windowMs: options.live?.windowMs ?? 0,
    now,
    onSessionEnd: () => {
      registry.stopLiveRuns();
    },
  });
  const streamGate = createStreamGate({
    maxOpenStreams: settings.maxOpenStreams,
    maxOpenStreamsPerVisitor: settings.maxOpenStreamsPerVisitor,
  });
  registerShutdown(app, { registry, streamGate, eventStore: notifyingStore, liveSessions });
  registerApiRoutes(app, {
    notifyingStore,
    registry,
    approvalDesk,
    streamGate,
    startLimits: createStartLimits(settings, registry, now),
    liveSessions,
    live: options.live,
    settings,
    reportError,
    now,
  });
  if (options.webDistPath !== undefined) {
    registerWebDist(app, options.webDistPath);
  }
  return app;
}

function readSettings(options: BuildAppOptions): AppSettings {
  return {
    maxActiveRuns: options.maxActiveRuns ?? LIMIT_DEFAULTS.maxActiveRuns,
    maxOpenStreams: options.maxOpenStreams ?? LIMIT_DEFAULTS.maxOpenStreams,
    flushIntervalMs: options.flushIntervalMs ?? DEFAULT_FLUSH_INTERVAL_MS,
    heartbeatIntervalMs: options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS,
    maxStreamSeconds: options.maxStreamSeconds ?? DEFAULT_MAX_STREAM_SECONDS,
    maxStoredRuns: options.maxStoredRuns ?? DEFAULT_MAX_STORED_RUNS,
    approvalTimeoutMs: options.approvalTimeoutMs ?? LIMIT_DEFAULTS.approvalTimeoutMs,
    trustProxyHops: options.trustProxyHops ?? LIMIT_DEFAULTS.trustProxyHops,
    runsPerMinute: options.runsPerMinute ?? LIMIT_DEFAULTS.runsPerMinute,
    runsPerHour: options.runsPerHour ?? LIMIT_DEFAULTS.runsPerHour,
    maxActiveRunsPerVisitor:
      options.maxActiveRunsPerVisitor ?? LIMIT_DEFAULTS.maxActiveRunsPerVisitor,
    maxOpenStreamsPerVisitor:
      options.maxOpenStreamsPerVisitor ?? LIMIT_DEFAULTS.maxOpenStreamsPerVisitor,
  };
}

function createStartLimits(
  settings: AppSettings,
  registry: RunRegistry,
  now: () => number,
): StartLimits {
  return {
    rateLimiter: createRunRateLimiter({
      runsPerMinute: settings.runsPerMinute,
      runsPerHour: settings.runsPerHour,
      now,
    }),
    visitorRuns: createVisitorRunTracker({
      maxActiveRunsPerVisitor: settings.maxActiveRunsPerVisitor,
      isRunActive: (runId) => registry.isRunActive(runId),
    }),
  };
}

type ShutdownParts = {
  registry: RunRegistry;
  streamGate: StreamGate;
  eventStore: NotifyingEventStore;
  liveSessions: LiveSessionDesk;
};

function registerShutdown(app: FastifyInstance, parts: ShutdownParts): void {
  app.addHook('preClose', async () => {
    parts.liveSessions.shutdown();
    parts.registry.abortAll();
    parts.streamGate.closeAll();
    await parts.registry.waitUntilIdle();
    await parts.eventStore.close();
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
        approvalDesk: deps.approvalDesk,
        maxStoredRuns: deps.settings.maxStoredRuns,
        startLimits: deps.startLimits,
        liveSessions: deps.liveSessions,
        storedRunWatch: createStoredRunWatch({
          maxStoredRuns: deps.settings.maxStoredRuns,
          warn: (details) => {
            routes.log.warn(details, 'Stored runs reached 90% of MAX_STORED_RUNS');
          },
        }),
      });
      registerLiveRoutes(routes, {
        live: deps.live,
        liveSessions: deps.liveSessions,
        passcodeAttempts: createRunRateLimiter({
          runsPerMinute: PASSCODE_ATTEMPTS_PER_MINUTE,
          runsPerHour: PASSCODE_ATTEMPTS_PER_HOUR,
          now: deps.now,
        }),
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

function registerErrorHandlers(app: FastifyInstance, reportError: (error: unknown) => void): void {
  app.setErrorHandler((error, _request, reply) => {
    reportError(error);
    sendFixedError(reply, error);
  });
  app.setNotFoundHandler((_request, reply) => {
    sendApiError(reply, 404, 'not_found');
  });
}

function sendFixedError(reply: FastifyReply, error: unknown): void {
  if (isFastifyClientError(error)) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  sendApiError(reply, 500, 'internal_error');
}

function isFastifyClientError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) {
    return false;
  }
  const statusCode = error.statusCode;
  if (typeof statusCode !== 'number') {
    return false;
  }
  return statusCode >= 400 && statusCode <= 499;
}

function logRunError(app: FastifyInstance, error: unknown): void {
  if (error instanceof Error) {
    app.log.error(error);
    return;
  }
  app.log.error({ error }, 'run failed');
}
