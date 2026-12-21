import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { isTerminalEventType, type StoredEvent } from '@console/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { EventStore } from './events/event-store.js';
import { createSqliteEventStore } from './events/sqlite-event-store.js';
import { createModelSetup, type ModelSetup } from './model-setup.js';
import { readProviderConfig } from './provider-config.js';
import { startServer } from './server.js';
import { SECRET_TEST_KEY, createFakeAnthropicFetch } from './test-helpers/fake-anthropic-fetch.js';
import { SECRET_TEST_PASSCODE, openLiveSession } from './test-helpers/live-session.js';

const liveEnv: NodeJS.ProcessEnv = {
  MODEL_PROVIDER: 'live',
  ANTHROPIC_API_KEY: SECRET_TEST_KEY,
  LIVE_MODEL: 'fake-model',
  LIVE_MAX_OUTPUT_TOKENS: '256',
  LIVE_MAX_STEPS: '4',
  LIVE_DAILY_TOKEN_BUDGET: '100000',
  LIVE_PASSCODE: SECRET_TEST_PASSCODE,
};

describe('server startup with a model provider', () => {
  let directoryPath: string;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-startup-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('runs the scripted provider when MODEL_PROVIDER is not set', async () => {
    const databasePath = path.join(directoryPath, 'events.sqlite');
    const app = await startServer({
      PORT: '0',
      HOST: '127.0.0.1',
      DATABASE_PATH: databasePath,
      SCRIPT_STEP_DELAY_MS: '0',
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: { scenarioId: 'outside_window' },
    });
    const runId = String(response.json<{ runId: string }>().runId);
    await app.close();
    const events = await readStoredRun(databasePath, runId);

    expect(response.statusCode).toBe(201);
    expect(events[0]).toMatchObject({ type: 'run_started', mode: 'demo' });
    expect(events[1]).toMatchObject({ type: 'model_call', providerName: 'scripted' });
  });

  it('stops live startup on a missing value and never prints the key', async () => {
    const printed: string[] = [];
    captureOutput(printed);
    const databasePath = path.join(directoryPath, 'events.sqlite');
    const startup = startServer({
      ...liveEnv,
      LIVE_MODEL: '',
      PORT: '0',
      DATABASE_PATH: databasePath,
    });

    const error = await startup.then(
      () => new Error('Startup did not fail'),
      (startupError: unknown) => startupError,
    );
    vi.restoreAllMocks();

    expect(String(error)).toContain('LIVE_MODEL');
    expect(String(error)).not.toContain(SECRET_TEST_KEY);
    expect(error instanceof Error ? String(error.stack) : '').not.toContain(SECRET_TEST_KEY);
    expect(printed.join('')).not.toContain(SECRET_TEST_KEY);
    expect(String(error)).not.toContain(SECRET_TEST_PASSCODE);
    expect(printed.join('')).not.toContain(SECRET_TEST_PASSCODE);
    expect(existsSync(databasePath)).toBe(false);
  });
});

describe('live app', () => {
  let directoryPath: string;
  let store: EventStore;
  let modelSetup: ModelSetup;
  let app: FastifyInstance;
  let logLines: string[];
  let sessionCookie: string;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-live-app-'));
    const databasePath = path.join(directoryPath, 'events.sqlite');
    store = createSqliteEventStore({ databasePath });
    const leakyError = { error: { type: 'api_error', message: `upstream saw ${SECRET_TEST_KEY}` } };
    const fake = createFakeAnthropicFetch([
      { kind: 'hang' },
      { kind: 'error', status: 401, body: leakyError },
    ]);
    modelSetup = createModelSetup({
      providerConfig: readProviderConfig(liveEnv),
      databasePath,
      stepDelayMs: 0,
      fetch: fake.fetch,
    });
    logLines = [];
    app = buildApp({
      logger: { level: 'info', stream: lineCollector(logLines) },
      eventStore: store,
      modelProvider: modelSetup.modelProvider,
      live: modelSetup.live,
    });
    await app.ready();
    sessionCookie = await openLiveSession(app);
  });

  afterEach(async () => {
    await app.close();
    await modelSetup.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('allows one live run at a time and answers a second with live_busy', async () => {
    const first = await startRun(app, sessionCookie);
    const second = await startRun(app, sessionCookie);

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(429);
    expect(second.json()).toEqual({ error: 'live_busy' });

    const runId = String(first.json<{ runId: string }>().runId);
    await app.inject({ method: 'POST', url: `/api/runs/${runId}/stop` });
    const events = await waitForTerminal(store, runId);
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted' });
  });

  it('keeps the key out of events, error bodies and log lines when the API fails', async () => {
    const first = await startRun(app, sessionCookie);
    const firstRunId = String(first.json<{ runId: string }>().runId);
    const busy = await startRun(app, sessionCookie);
    await app.inject({ method: 'POST', url: `/api/runs/${firstRunId}/stop` });
    await waitForTerminal(store, firstRunId);

    const failing = await startRun(app, sessionCookie);
    const failingRunId = String(failing.json<{ runId: string }>().runId);
    const events = await waitForTerminal(store, failingRunId);

    expect(events.at(-1)).toMatchObject({ type: 'run_failed', errorCode: 'provider_error' });
    expect(JSON.stringify(events)).not.toContain(SECRET_TEST_KEY);
    expect(busy.body).not.toContain(SECRET_TEST_KEY);
    expect(logLines.some((line) => line.includes('LiveProviderError'))).toBe(true);
    expect(logLines.join('\n')).not.toContain(SECRET_TEST_KEY);
    expect(logLines.join('\n')).not.toContain('upstream saw');
    expect(logLines.join('\n')).not.toContain(SECRET_TEST_PASSCODE);
  });
});

function startRun(app: FastifyInstance, cookie: string): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: '/api/runs',
    headers: { cookie },
    payload: { scenarioId: 'duplicate_charge' },
  });
}

async function waitForTerminal(eventStore: EventStore, runId: string): Promise<StoredEvent[]> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const events = await readEvents(eventStore, runId);
    const lastEvent = events.at(-1);
    if (lastEvent !== undefined && isTerminalEventType(lastEvent.type)) {
      return events;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('The run never ended');
}

async function readStoredRun(databasePath: string, runId: string): Promise<StoredEvent[]> {
  const eventStore = createSqliteEventStore({ databasePath });
  const events = await readEvents(eventStore, runId);
  await eventStore.close();
  return events;
}

async function readEvents(eventStore: EventStore, runId: string): Promise<StoredEvent[]> {
  const results = await eventStore.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const result of results) {
    if (result.kind === 'event') {
      events.push(result.event);
    }
  }
  return events;
}

function lineCollector(lines: string[]): Writable {
  return new Writable({
    write(chunk: Buffer, _encoding, callback): void {
      lines.push(chunk.toString());
      callback();
    },
  });
}

function captureOutput(printed: string[]): void {
  const record = (chunk: unknown): boolean => {
    printed.push(String(chunk));
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(record);
  vi.spyOn(process.stderr, 'write').mockImplementation(record);
  vi.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => {
    printed.push(parts.map(String).join(' '));
  });
}
