import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { isTerminalEventType, type StoredEvent } from '@console/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { EventStore } from './events/event-store.js';
import { createSqliteEventStore } from './events/sqlite-event-store.js';
import { createModelSetup, type ModelSetup } from './model-setup.js';
import { readProviderConfig } from './provider-config.js';
import {
  SECRET_TEST_KEY,
  createFakeAnthropicFetch,
  messageReply,
  type FakeAnthropic,
  type FakeReply,
} from './test-helpers/fake-anthropic-fetch.js';
import {
  SECRET_TEST_PASSCODE,
  openLiveSession,
  readSessionCookie,
} from './test-helpers/live-session.js';

const liveEnv: NodeJS.ProcessEnv = {
  MODEL_PROVIDER: 'live',
  ANTHROPIC_API_KEY: SECRET_TEST_KEY,
  LIVE_MODEL: 'fake-model',
  LIVE_MAX_OUTPUT_TOKENS: '256',
  LIVE_MAX_STEPS: '4',
  LIVE_DAILY_TOKEN_BUDGET: '100000',
  LIVE_PASSCODE: SECRET_TEST_PASSCODE,
};

type LiveAppSetup = {
  replies?: FakeReply[];
  windowMs?: number;
  isScriptedServer?: boolean;
  now?: () => number;
};

type LiveApp = {
  app: FastifyInstance;
  fake: FakeAnthropic;
};

describe('live toggle', () => {
  let directoryPath: string;
  let databasePath: string;
  let store: EventStore;
  let modelSetup: ModelSetup | undefined;
  let app: FastifyInstance | undefined;
  let logLines: string[];

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-live-toggle-'));
    databasePath = path.join(directoryPath, 'events.sqlite');
    store = createSqliteEventStore({ databasePath });
    logLines = [];
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await modelSetup?.close();
    modelSetup = undefined;
    await rm(directoryPath, { recursive: true, force: true });
  });

  async function openLiveApp(setup: LiveAppSetup = {}): Promise<LiveApp> {
    const fake = createFakeAnthropicFetch(setup.replies ?? []);
    const providerEnv = setup.isScriptedServer === true ? {} : liveEnv;
    modelSetup = createModelSetup({
      providerConfig: readProviderConfig(providerEnv),
      databasePath,
      stepDelayMs: 0,
      fetch: fake.fetch,
    });
    const live =
      modelSetup.live === undefined
        ? undefined
        : { ...modelSetup.live, windowMs: setup.windowMs ?? modelSetup.live.windowMs };
    app = buildApp({
      logger: { level: 'info', stream: lineCollector(logLines) },
      eventStore: store,
      modelProvider: modelSetup.modelProvider,
      live,
      runsPerMinute: 1000,
      runsPerHour: 1000,
      maxActiveRunsPerVisitor: 100,
      now: setup.now,
    });
    await app.ready();
    return { app, fake };
  }

  it('is closed by default and gives a visitor without a session a scripted run', async () => {
    const opened = await openLiveApp();
    const status = await readStatus(opened.app);
    const runId = readRunId(await startRun(opened.app));
    const events = await waitForTerminal(store, runId);

    expect(status).toEqual({ status: 'closed' });
    expect(events[0]).toMatchObject({ type: 'run_started', mode: 'demo' });
    expect(events[1]).toMatchObject({ type: 'model_call', providerName: 'scripted' });
    expect(opened.fake.requests).toHaveLength(0);
  });

  it('never opens on a server without the live provider, even with the right passcode', async () => {
    const opened = await openLiveApp({ isScriptedServer: true });
    const response = await postPasscode(opened.app, SECRET_TEST_PASSCODE);

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'passcode_incorrect' });
    expect(response.headers['set-cookie']).toBeUndefined();
    expect(await readStatus(opened.app)).toEqual({ status: 'closed' });
  });

  it('refuses a wrong passcode without a cookie', async () => {
    const opened = await openLiveApp();
    const response = await postPasscode(opened.app, `${SECRET_TEST_PASSCODE}x`);

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'passcode_incorrect' });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('opens for the passcode session only, with a locked-down cookie', async () => {
    const opened = await openLiveApp({ replies: [{ kind: 'hang' }] });
    const response = await postPasscode(opened.app, SECRET_TEST_PASSCODE);
    const cookie = readSessionCookie(response);
    const setCookie = String(response.headers['set-cookie']);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'open', closesInSeconds: 900 });
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/api');
    expect(setCookie).toContain('Max-Age=900');
    expect(await readStatus(opened.app, cookie)).toEqual({ status: 'open', closesInSeconds: 900 });
    expect(await readStatus(opened.app)).toEqual({ status: 'closed' });
    expect(await readStatus(opened.app, 'live_session=forged-token')).toEqual({
      status: 'closed',
    });

    const liveRunId = readRunId(await startRun(opened.app, cookie));
    const liveEvents = await readEvents(store, liveRunId);
    expect(liveEvents[0]).toMatchObject({ type: 'run_started', mode: 'live' });
    await stopAndWait(opened.app, store, liveRunId);
  });

  it('keeps every other visitor scripted while a live run is going', async () => {
    const opened = await openLiveApp({ replies: [{ kind: 'hang' }] });
    const cookie = await openLiveSession(opened.app);
    const liveRunId = readRunId(await startRun(opened.app, cookie));
    const visitorStart = await startRun(opened.app, 'live_session=forged-token');
    const visitorRunId = readRunId(visitorStart);
    const visitorEvents = await waitForTerminal(store, visitorRunId);

    expect(visitorStart.statusCode).toBe(201);
    expect(visitorEvents[0]).toMatchObject({ type: 'run_started', mode: 'demo' });
    expect(opened.fake.requests).toHaveLength(1);
    await stopAndWait(opened.app, store, liveRunId);
  });

  it('accepts a live approval only from the passcode session', async () => {
    const opened = await openLiveApp({ replies: [lookupReply(), refundProposalReply()] });
    const cookie = await openLiveSession(opened.app);
    const runId = readRunId(await startRun(opened.app, cookie, 'duplicate_charge'));
    const approvalId = await waitForApprovalId(store, runId);
    const decision = { approvalId, decision: 'approved' };

    const withoutSession = await postApproval(opened.app, runId, { decision });
    const forged = await postApproval(opened.app, runId, {
      decision,
      cookie: 'live_session=forged-token',
    });
    const withSession = await postApproval(opened.app, runId, { decision, cookie });
    const events = await waitForTerminal(store, runId);

    expect(withoutSession.statusCode).toBe(403);
    expect(withoutSession.json()).toEqual({ error: 'live_session_required' });
    expect(forged.statusCode).toBe(403);
    expect(withSession.statusCode).toBe(202);
    expect(events.at(-1)).toMatchObject({ type: 'run_completed', outcome: 'refund_issued' });
  });

  it('stops a live run with live_window_closed when the window ends', async () => {
    const opened = await openLiveApp({ replies: [{ kind: 'hang' }], windowMs: 300 });
    const cookie = await openLiveSession(opened.app);
    const runId = readRunId(await startRun(opened.app, cookie));
    const events = await waitForTerminal(store, runId);

    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'live_window_closed' });
    expect(await readStatus(opened.app, cookie)).toEqual({ status: 'closed' });
    const afterWindow = readRunId(await startRun(opened.app, cookie));
    const afterEvents = await waitForTerminal(store, afterWindow);
    expect(afterEvents[0]).toMatchObject({ type: 'run_started', mode: 'demo' });
  });

  it('voids a pending live approval when the window ends, so no refund runs', async () => {
    const opened = await openLiveApp({
      replies: [lookupReply(), refundProposalReply()],
      windowMs: 300,
    });
    const cookie = await openLiveSession(opened.app);
    const runId = readRunId(await startRun(opened.app, cookie, 'duplicate_charge'));
    const approvalId = await waitForApprovalId(store, runId);
    const events = await waitForTerminal(store, runId);
    const lateDecision = await postApproval(opened.app, runId, {
      decision: { approvalId, decision: 'approved' },
      cookie,
    });

    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'live_window_closed' });
    expect(events.some((event) => event.type === 'approval_decided')).toBe(false);
    expect(lateDecision.statusCode).not.toBe(202);
  });

  it('closes on request from the session and stops its live run', async () => {
    const opened = await openLiveApp({ replies: [{ kind: 'hang' }] });
    const cookie = await openLiveSession(opened.app);
    const runId = readRunId(await startRun(opened.app, cookie));

    const stranger = await closeSession(opened.app, 'live_session=forged-token');
    expect(stranger.json()).toEqual({ status: 'closed' });
    expect(await readStatus(opened.app, cookie)).toMatchObject({ status: 'open' });

    const closed = await closeSession(opened.app, cookie);
    const events = await waitForTerminal(store, runId);

    expect(closed.json()).toEqual({ status: 'closed' });
    expect(String(closed.headers['set-cookie'])).toContain('Max-Age=0');
    expect(await readStatus(opened.app, cookie)).toEqual({ status: 'closed' });
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'live_window_closed' });
  });

  it('closes the session when the server restarts', async () => {
    const first = await openLiveApp();
    const cookie = await openLiveSession(first.app);
    await first.app.close();
    await modelSetup?.close();
    store = createSqliteEventStore({ databasePath });

    const second = await openLiveApp();

    expect(await readStatus(second.app, cookie)).toEqual({ status: 'closed' });
  });

  it('limits wrong passcodes per visitor and refuses even the right one while limited', async () => {
    let nowMs = 1_000_000;
    const opened = await openLiveApp({ now: () => nowMs });
    const wrongAnswers: number[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await postPasscode(opened.app, 'wrong-passcode-guess');
      wrongAnswers.push(response.statusCode);
    }
    const limited = await postPasscode(opened.app, SECRET_TEST_PASSCODE);

    expect(wrongAnswers).toEqual([401, 401, 401]);
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: 'rate_limited' });
    expect(limited.headers['retry-after']).toBeDefined();
    expect(limited.headers['set-cookie']).toBeUndefined();

    nowMs += 61_000;
    const afterMinute = await postPasscode(opened.app, SECRET_TEST_PASSCODE);
    expect(afterMinute.statusCode).toBe(200);
  });

  it('does not count a right passcode against the limit', async () => {
    const opened = await openLiveApp();
    const answers: number[] = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await postPasscode(opened.app, SECRET_TEST_PASSCODE);
      answers.push(response.statusCode);
    }

    expect(answers).toEqual([200, 200, 200, 200, 200]);
  });

  it('keeps the passcode and the session token out of logs, bodies and events', async () => {
    const opened = await openLiveApp({ replies: [lookupReply(), refundProposalReply()] });
    const bodies: string[] = [];
    bodies.push((await postPasscode(opened.app, `${SECRET_TEST_PASSCODE}-wrong`)).body);
    const malformed = await opened.app.inject({
      method: 'POST',
      url: '/api/live/session',
      headers: { 'content-type': 'application/json' },
      payload: `{"passcode": "${SECRET_TEST_PASSCODE}`,
    });
    bodies.push(malformed.body);
    const openResponse = await postPasscode(opened.app, SECRET_TEST_PASSCODE);
    bodies.push(openResponse.body);
    const cookie = readSessionCookie(openResponse);
    const token = cookie.slice('live_session='.length);
    const runId = readRunId(await startRun(opened.app, cookie, 'duplicate_charge'));
    const approvalId = await waitForApprovalId(store, runId);
    const stranger = await postApproval(opened.app, runId, {
      decision: { approvalId, decision: 'approved' },
    });
    bodies.push(stranger.body);
    await postApproval(opened.app, runId, {
      decision: { approvalId, decision: 'approved' },
      cookie,
    });
    const events = await waitForTerminal(store, runId);
    bodies.push(JSON.stringify(await readStatus(opened.app, cookie)));

    expect(malformed.statusCode).toBe(400);
    expect(token.length).toBeGreaterThan(30);
    const everything = [...bodies, JSON.stringify(events), logLines.join('\n')].join('\n');
    expect(everything).not.toContain(SECRET_TEST_PASSCODE);
    expect(everything).not.toContain(token);
    expect(everything).not.toContain(SECRET_TEST_KEY);
  });
});

function lookupReply(): FakeReply {
  return messageReply({
    content: [
      {
        type: 'tool_use',
        id: 'toolu_fake_lookup',
        name: 'lookup_charge',
        input: { chargeId: 'ch_1042' },
      },
    ],
    stopReason: 'tool_use',
  });
}

function refundProposalReply(): FakeReply {
  return messageReply({
    content: [
      {
        type: 'tool_use',
        id: 'toolu_fake_refund',
        name: 'issue_refund',
        input: { chargeId: 'ch_1042', amountCents: 4800 },
      },
    ],
    stopReason: 'tool_use',
  });
}

function postPasscode(app: FastifyInstance, passcode: string): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'POST', url: '/api/live/session', payload: { passcode } });
}

function closeSession(app: FastifyInstance, cookie: string): Promise<LightMyRequestResponse> {
  return app.inject({ method: 'DELETE', url: '/api/live/session', headers: { cookie } });
}

async function readStatus(app: FastifyInstance, cookie?: string): Promise<unknown> {
  const headers = cookie === undefined ? {} : { cookie };
  const response = await app.inject({ method: 'GET', url: '/api/live', headers });
  expect(response.headers['cache-control']).toBe('no-store');
  return response.json();
}

// outside_window ends without an approval when scripted. A live run follows the fake model;
// its refund proposals are for duplicate_charge's charge.
function startRun(
  app: FastifyInstance,
  cookie?: string,
  scenarioId = 'outside_window',
): Promise<LightMyRequestResponse> {
  const headers = cookie === undefined ? {} : { cookie };
  return app.inject({
    method: 'POST',
    url: '/api/runs',
    headers,
    payload: { scenarioId },
  });
}

function postApproval(
  app: FastifyInstance,
  runId: string,
  request: { decision: Record<string, unknown>; cookie?: string },
): Promise<LightMyRequestResponse> {
  const headers = request.cookie === undefined ? {} : { cookie: request.cookie };
  return app.inject({
    method: 'POST',
    url: `/api/runs/${runId}/approval`,
    headers,
    payload: request.decision,
  });
}

function readRunId(response: LightMyRequestResponse): string {
  if (response.statusCode !== 201) {
    throw new Error(`Start answered ${response.statusCode}: ${response.body}`);
  }
  return String(response.json<{ runId: string }>().runId);
}

async function stopAndWait(
  app: FastifyInstance,
  eventStore: EventStore,
  runId: string,
): Promise<void> {
  await app.inject({ method: 'POST', url: `/api/runs/${runId}/stop` });
  await waitForTerminal(eventStore, runId);
}

async function waitForApprovalId(eventStore: EventStore, runId: string): Promise<string> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const events = await readEvents(eventStore, runId);
    const request = events.find((event) => event.type === 'approval_requested');
    if (request !== undefined && request.type === 'approval_requested') {
      return request.approvalId;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('No approval was requested');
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
