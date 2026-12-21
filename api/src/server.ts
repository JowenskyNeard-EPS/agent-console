import { realpathSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { buildApp, DEFAULT_MAX_STORED_RUNS } from './app.js';
import { createSqliteEventStore } from './events/sqlite-event-store.js';
import { readLimitsConfig } from './limits-config.js';
import { createModelSetup } from './model-setup.js';
import { readProviderConfig } from './provider-config.js';
import { closeOpenRunsAfterRestart } from './runs/restart-sweep.js';

const DEFAULT_PORT = 8787;
const DEFAULT_HOST = '127.0.0.1';
const DEFAULT_DATABASE_PATH = 'data/agent-console.sqlite';
const DEFAULT_STEP_DELAY_MS = 400;

type ServerSettings = {
  port: number;
  host: string;
  databasePath: string;
  stepDelayMs: number;
  webDistPath: string | undefined;
  maxStoredRuns: number;
};

type IntegerRange = {
  fallback: number;
  minimum: number;
  maximum: number;
};

export async function startServer(env: NodeJS.ProcessEnv = process.env): Promise<FastifyInstance> {
  // Read first: a live setup with a missing value stops startup before anything opens.
  const providerConfig = readProviderConfig(env);
  const limitsConfig = readLimitsConfig(env);
  const settings = readServerSettings(env);
  await mkdir(dirname(settings.databasePath), { recursive: true });
  const eventStore = createSqliteEventStore({ databasePath: settings.databasePath });
  await closeOpenRunsAfterRestart(eventStore);
  const modelSetup = createModelSetup({
    providerConfig,
    databasePath: settings.databasePath,
    stepDelayMs: settings.stepDelayMs,
  });
  const app = buildApp({
    logger: true,
    eventStore,
    modelProvider: modelSetup.modelProvider,
    spendLimits: modelSetup.spendLimits,
    webDistPath: settings.webDistPath,
    maxStoredRuns: settings.maxStoredRuns,
    ...limitsConfig,
  });
  app.addHook('onClose', () => modelSetup.close());
  try {
    await app.listen({ port: settings.port, host: settings.host });
  } catch (error: unknown) {
    app.log.error(error);
    await app.close();
    throw error;
  }
  return app;
}

function readServerSettings(env: NodeJS.ProcessEnv): ServerSettings {
  return {
    port: readPort(env.PORT),
    host: readHost(env.HOST),
    databasePath: readDatabasePath(env.DATABASE_PATH),
    stepDelayMs: readStepDelayMs(env.SCRIPT_STEP_DELAY_MS),
    webDistPath: readWebDistPath(env.WEB_DIST_PATH),
    maxStoredRuns: readMaxStoredRuns(env.MAX_STORED_RUNS),
  };
}

function readPort(rawValue: string | undefined): number {
  return readInteger(rawValue, { fallback: DEFAULT_PORT, minimum: 0, maximum: 65535 });
}

function readHost(rawValue: string | undefined): string {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return DEFAULT_HOST;
  }
  return rawValue.trim();
}

function readDatabasePath(rawValue: string | undefined): string {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return DEFAULT_DATABASE_PATH;
  }
  return rawValue;
}

function readWebDistPath(rawValue: string | undefined): string | undefined {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return undefined;
  }
  return rawValue;
}

function readMaxStoredRuns(rawValue: string | undefined): number {
  return readInteger(rawValue, {
    fallback: DEFAULT_MAX_STORED_RUNS,
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
  });
}

function readInteger(rawValue: string | undefined, range: IntegerRange): number {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return range.fallback;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < range.minimum || parsed > range.maximum) {
    return range.fallback;
  }
  return parsed;
}

function readStepDelayMs(rawValue: string | undefined): number {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return DEFAULT_STEP_DELAY_MS;
  }
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_STEP_DELAY_MS;
  }
  return parsed;
}

function installShutdown(app: FastifyInstance): void {
  let closing = false;
  async function shutdown(signal: NodeJS.Signals): Promise<void> {
    if (closing) {
      return;
    }
    closing = true;
    app.log.info({ signal }, 'shutting down');
    await app.close();
  }
  function handleSignal(signal: NodeJS.Signals): void {
    void shutdown(signal).then(
      () => {
        process.exit(0);
      },
      (error: unknown) => {
        app.log.error(error);
        process.exit(1);
      },
    );
  }
  process.on('SIGINT', () => {
    handleSignal('SIGINT');
  });
  process.on('SIGTERM', () => {
    handleSignal('SIGTERM');
  });
}

function isDirectExecution(): boolean {
  const entryPath = process.argv[1];
  if (entryPath === undefined) {
    return false;
  }
  const modulePath = fileURLToPath(import.meta.url);
  return realpathSync(modulePath) === realpathSync(entryPath);
}

if (isDirectExecution()) {
  void startServer().then(
    (app) => {
      installShutdown(app);
    },
    (error: unknown) => {
      console.error(error);
      process.exit(1);
    },
  );
}
