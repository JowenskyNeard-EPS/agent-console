import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isTerminalEventType, type StoredEvent } from '@console/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSqliteEventStore } from './events/sqlite-event-store.js';
import { startServer } from './server.js';
import {
  SECRET_TEST_KEY,
  createFakeAnthropicFetch,
  messageReply,
  type FakeAnthropic,
  type FakeReply,
} from './test-helpers/fake-anthropic-fetch.js';
import { SECRET_TEST_PASSCODE, openLiveSession } from './test-helpers/live-session.js';

// startServer reads only the environment, so the fake fetch is slipped in where the model setup is
// built. Everything else, including how server.ts hands the setup to the app, runs as in production.
const fakeModel = vi.hoisted(() => ({ fetch: undefined as typeof fetch | undefined }));

vi.mock('./model-setup.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./model-setup.js')>();
  return {
    ...actual,
    createModelSetup: (input: Parameters<typeof actual.createModelSetup>[0]) => {
      if (fakeModel.fetch === undefined) {
        throw new Error('A test started the live server without a fake fetch');
      }
      return actual.createModelSetup({ ...input, fetch: fakeModel.fetch });
    },
  };
});

const liveEnv: NodeJS.ProcessEnv = {
  MODEL_PROVIDER: 'live',
  ANTHROPIC_API_KEY: SECRET_TEST_KEY,
  LIVE_MODEL: 'fake-model',
  LIVE_MAX_OUTPUT_TOKENS: '256',
  LIVE_MAX_STEPS: '2',
  LIVE_DAILY_TOKEN_BUDGET: '100000',
  LIVE_PASSCODE: SECRET_TEST_PASSCODE,
  PORT: '0',
  HOST: '127.0.0.1',
  SCRIPT_STEP_DELAY_MS: '0',
};

describe('live server started from the environment', () => {
  let directoryPath: string;
  let databasePath: string;
  let app: FastifyInstance | undefined;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-live-limits-'));
    databasePath = path.join(directoryPath, 'events.sqlite');
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    fakeModel.fetch = undefined;
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('marks runs live and allows one live run at a time', async () => {
    useFakeModel([{ kind: 'hang' }]);
    app = await startServer({ ...liveEnv, DATABASE_PATH: databasePath });
    const first = await startRun(app);
    const second = await startRun(app);

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(429);
    expect(second.json()).toEqual({ error: 'live_busy' });

    const runId = readRunId(first);
    await app.inject({ method: 'POST', url: `/api/runs/${runId}/stop` });
    const events = await waitForTerminal(app, databasePath, runId);
    expect(events[0]).toMatchObject({ type: 'run_started', mode: 'live' });
  });

  it('stops a run at LIVE_MAX_STEPS model calls', async () => {
    const fake = useFakeModel([lookupReply(10), lookupReply(10), lookupReply(10)]);
    app = await startServer({ ...liveEnv, DATABASE_PATH: databasePath });
    const runId = readRunId(await startRun(app));
    const events = await waitForTerminal(app, databasePath, runId);

    expect(fake.requests).toHaveLength(2);
    expect(events.at(-1)).toMatchObject({ type: 'run_failed', errorCode: 'step_limit_reached' });
  });

  it('records usage and makes no call once LIVE_DAILY_TOKEN_BUDGET is used up', async () => {
    const fake = useFakeModel([lookupReply(150), lookupReply(10)]);
    app = await startServer({
      ...liveEnv,
      LIVE_MAX_STEPS: '10',
      LIVE_DAILY_TOKEN_BUDGET: '100',
      DATABASE_PATH: databasePath,
    });
    const runId = readRunId(await startRun(app));
    const events = await waitForTerminal(app, databasePath, runId);

    expect(fake.requests).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({
      type: 'run_failed',
      errorCode: 'daily_budget_exhausted',
    });
  });
});

function useFakeModel(replies: FakeReply[]): FakeAnthropic {
  const fake = createFakeAnthropicFetch(replies);
  fakeModel.fetch = fake.fetch;
  return fake;
}

function lookupReply(inputTokens: number): FakeReply {
  return messageReply({
    content: [
      { type: 'tool_use', id: 'toolu_fake', name: 'lookup_charge', input: { chargeId: 'ch_1042' } },
    ],
    stopReason: 'tool_use',
    inputTokens,
    outputTokens: 0,
  });
}

// Opens the live window first: without it every run is scripted.
async function startRun(app: FastifyInstance): Promise<LightMyRequestResponse> {
  const cookie = await openLiveSession(app);
  return app.inject({
    method: 'POST',
    url: '/api/runs',
    headers: { cookie },
    payload: { scenarioId: 'duplicate_charge' },
  });
}

function readRunId(response: LightMyRequestResponse): string {
  return String(response.json<{ runId: string }>().runId);
}

// Reads through a second connection to the same file while the server keeps running.
async function waitForTerminal(
  app: FastifyInstance,
  databasePath: string,
  runId: string,
): Promise<StoredEvent[]> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const events = await readStoredRun(databasePath, runId);
    const lastEvent = events.at(-1);
    if (lastEvent !== undefined && isTerminalEventType(lastEvent.type)) {
      return events;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await app.close();
  throw new Error('The run never ended');
}

async function readStoredRun(databasePath: string, runId: string): Promise<StoredEvent[]> {
  const eventStore = createSqliteEventStore({ databasePath });
  try {
    const results = await eventStore.readEvents(runId, 0);
    const events: StoredEvent[] = [];
    for (const result of results) {
      if (result.kind === 'event') {
        events.push(result.event);
      }
    }
    return events;
  } finally {
    await eventStore.close();
  }
}
