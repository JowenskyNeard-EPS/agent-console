import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';
import { createScriptedProvider } from '../agent/scripted-provider.js';
import { buildApp, type BuildAppOptions } from '../app.js';
import type { EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';

export type OpenAppOptions = {
  eventStore?: EventStore;
  stepDelayMs?: number;
  logger?: FastifyServerOptions['logger'];
  maxActiveRuns?: number;
  maxOpenStreams?: number;
  flushIntervalMs?: number;
  heartbeatIntervalMs?: number;
  maxStreamSeconds?: number;
  maxStoredRuns?: number;
  approvalTimeoutMs?: number;
  trustProxyHops?: number;
  runsPerMinute?: number;
  runsPerHour?: number;
  maxActiveRunsPerVisitor?: number;
  maxOpenStreamsPerVisitor?: number;
  now?: () => number;
};

// Most tests start many runs from one address, so per-visitor limits are high unless a test
// sets them. The global caps keep their app defaults.
const TEST_VISITOR_LIMITS = {
  runsPerMinute: 100_000,
  runsPerHour: 100_000,
  maxActiveRunsPerVisitor: 1000,
  maxOpenStreamsPerVisitor: 1000,
};

export type RunningApp = {
  app: FastifyInstance;
  baseUrl: string;
  close: () => Promise<void>;
};

export async function openApp(options: OpenAppOptions = {}): Promise<RunningApp> {
  const owned = await createOwnedStore(options.eventStore);
  const appOptions: BuildAppOptions = {
    logger: options.logger ?? false,
    eventStore: owned.eventStore,
    modelProvider: createScriptedProvider({ stepDelayMs: options.stepDelayMs ?? 0 }),
    maxActiveRuns: options.maxActiveRuns,
    maxOpenStreams: options.maxOpenStreams,
    flushIntervalMs: options.flushIntervalMs,
    heartbeatIntervalMs: options.heartbeatIntervalMs,
    maxStreamSeconds: options.maxStreamSeconds,
    maxStoredRuns: options.maxStoredRuns,
    approvalTimeoutMs: options.approvalTimeoutMs,
    trustProxyHops: options.trustProxyHops,
    runsPerMinute: options.runsPerMinute ?? TEST_VISITOR_LIMITS.runsPerMinute,
    runsPerHour: options.runsPerHour ?? TEST_VISITOR_LIMITS.runsPerHour,
    maxActiveRunsPerVisitor:
      options.maxActiveRunsPerVisitor ?? TEST_VISITOR_LIMITS.maxActiveRunsPerVisitor,
    maxOpenStreamsPerVisitor:
      options.maxOpenStreamsPerVisitor ?? TEST_VISITOR_LIMITS.maxOpenStreamsPerVisitor,
    now: options.now,
  };
  const app = buildApp(appOptions);
  const baseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
  return {
    app,
    baseUrl,
    close: async () => {
      await app.close();
      await owned.cleanup();
    },
  };
}

async function createOwnedStore(
  eventStore: EventStore | undefined,
): Promise<{ eventStore: EventStore; cleanup: () => Promise<void> }> {
  if (eventStore !== undefined) {
    return {
      eventStore,
      cleanup: () => Promise.resolve(),
    };
  }
  const directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-runs-'));
  const databasePath = path.join(directoryPath, 'events.sqlite');
  return {
    eventStore: createSqliteEventStore({ databasePath }),
    cleanup: () => rm(directoryPath, { recursive: true, force: true }),
  };
}
