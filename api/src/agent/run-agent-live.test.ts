import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SCENARIO_REFERENCE_DATE, type StoredEvent } from '@console/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { createSqliteTokenUsageStore, type TokenUsageStore } from '../events/sqlite-token-usage.js';
import { createApprovalDesk, type ApprovalDesk } from '../runs/approval-desk.js';
import {
  SECRET_TEST_KEY,
  createFakeAnthropicFetch,
  cutStreamReply,
  messageReply,
  type FakeReply,
} from '../test-helpers/fake-anthropic-fetch.js';
import { createAnthropicProvider } from './anthropic-provider.js';
import { createDailyTokenBudget } from './daily-token-budget.js';
import type { ModelProvider, ModelRequest, ModelStep } from './model-provider.js';
import { PROVIDER_ERROR_MESSAGE, runAgent, type RunAgentOptions } from './run-agent.js';
import type { DailyTokenBudget, SpendLimits } from './spend-limits.js';

describe('run loop with a live-style provider', () => {
  let directoryPath: string;
  let store: EventStore;
  let usageStore: TokenUsageStore;
  let desk: ApprovalDesk;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-live-'));
    const databasePath = path.join(directoryPath, 'events.sqlite');
    store = createSqliteEventStore({ databasePath });
    usageStore = createSqliteTokenUsageStore({ databasePath });
    desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
  });

  afterEach(async () => {
    await usageStore.close();
    await store.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('uses its own call ids for events, approvals and refunds, never the model ids', async () => {
    const finished = runAgent(liveOptions({ runId: 'run-ids', modelProvider: modelIdProvider }));
    await waitForPendingApproval(desk);
    desk.decide('run-ids', { approvalId: 'approval_call_3', decision: 'approved' });
    await finished;
    const events = await readEvents(store, 'run-ids');

    expect(toolCallIds(events)).toEqual(['call_1', 'call_2', 'call_3']);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'approval_requested', approvalId: 'approval_call_3' }),
    );
    const refundResult = events.find(
      (event) => event.type === 'tool_result' && event.toolName === 'issue_refund',
    );
    expect(refundResult).toMatchObject({ ok: true, output: { refundId: 'refund_run-ids_call_3' } });
    expect(JSON.stringify(events)).not.toContain('model-chosen');
  });

  it('keeps Anthropic tool ids out of every event', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({
        content: [
          {
            type: 'tool_use',
            id: 'toolu_anthropic_7',
            name: 'lookup_charge',
            input: { chargeId: 'ch_2087' },
          },
        ],
        stopReason: 'tool_use',
      }),
      messageReply({ content: [{ type: 'text', text: 'No refund.' }], stopReason: 'end_turn' }),
    ]);
    const modelProvider = createAnthropicProvider({
      apiKey: SECRET_TEST_KEY,
      model: 'fake-model',
      maxOutputTokens: 256,
      fetch: fake.fetch,
    });
    await runAgent(
      liveOptions({ runId: 'run-anthropic', scenarioId: 'outside_window', modelProvider }),
    );
    const events = await readEvents(store, 'run-anthropic');

    expect(toolCallIds(events)).toEqual(['call_1']);
    expect(events.at(-1)).toMatchObject({ type: 'run_completed', outcome: 'no_action' });
    expect(JSON.stringify(events)).not.toContain('toolu_anthropic_7');
    expect(JSON.stringify(events)).not.toContain(SECRET_TEST_KEY);
  });

  it('stops after the step cap with run_failed', async () => {
    const provider = countingProvider(() => [lookupCall()]);
    await runAgent(
      liveOptions({
        runId: 'run-steps',
        modelProvider: provider.modelProvider,
        spendLimits: { maxModelCalls: 2, dailyBudget: unlimitedBudget() },
      }),
    );
    const events = await readEvents(store, 'run-steps');

    expect(provider.callCount()).toBe(2);
    expect(events.filter((event) => event.type === 'model_call')).toHaveLength(2);
    expect(events.at(-1)).toEqual(
      expect.objectContaining({
        type: 'run_failed',
        errorCode: 'step_limit_reached',
        message: 'The run reached its limit of model calls.',
      }),
    );
  });

  it('makes no call when the daily budget is used up', async () => {
    await usageStore.addUsage(todayUtc(), { inputTokens: 900, outputTokens: 100 });
    const provider = countingProvider(() => [lookupCall()]);
    await runAgent(
      liveOptions({
        runId: 'run-budget',
        modelProvider: provider.modelProvider,
        spendLimits: { maxModelCalls: 10, dailyBudget: sqliteBudget(usageStore, 1000) },
      }),
    );
    const events = await readEvents(store, 'run-budget');

    expect(provider.callCount()).toBe(0);
    expect(events.map((event) => event.type)).toEqual(['run_started', 'run_failed']);
    expect(events.at(-1)).toMatchObject({ errorCode: 'daily_budget_exhausted' });
  });

  it('records reported usage and blocks the next call once over budget', async () => {
    const provider = countingProvider(() => [usage(700, 400), lookupCall()]);
    await runAgent(
      liveOptions({
        runId: 'run-spend',
        modelProvider: provider.modelProvider,
        spendLimits: { maxModelCalls: 10, dailyBudget: sqliteBudget(usageStore, 1000) },
      }),
    );
    const events = await readEvents(store, 'run-spend');

    expect(provider.callCount()).toBe(1);
    expect(await usageStore.readUsage(todayUtc())).toEqual({ inputTokens: 700, outputTokens: 400 });
    expect(events.at(-1)).toMatchObject({ errorCode: 'daily_budget_exhausted' });
  });

  it('aborts the in-flight request on stop and records run_interrupted', async () => {
    const seenSignals: AbortSignal[] = [];
    const controller = new AbortController();
    const finished = runAgent(
      liveOptions({
        runId: 'run-stop',
        modelProvider: hangingProvider(seenSignals),
        signal: controller.signal,
      }),
    );
    await waitUntil(() => seenSignals.length === 1);
    controller.abort();
    await finished;
    const events = await readEvents(store, 'run-stop');

    expect(seenSignals[0]?.aborted).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'user_stop' });
  });

  it('counts the usage of a call stopped part-way toward the daily budget', async () => {
    const fake = createFakeAnthropicFetch([cutStreamReply({ ending: 'hang', inputTokens: 900 })]);
    const controller = new AbortController();
    const finished = runAgent(
      liveOptions({
        runId: 'run-stop-usage',
        modelProvider: fakeAnthropicProvider(fake.fetch),
        signal: controller.signal,
        spendLimits: { maxModelCalls: 10, dailyBudget: sqliteBudget(usageStore, 100000) },
      }),
    );
    await waitUntil(() => fake.requests.length === 1);
    controller.abort();
    await finished;
    const events = await readEvents(store, 'run-stop-usage');

    expect(await usageStore.readUsage(todayUtc())).toEqual({ inputTokens: 900, outputTokens: 256 });
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'user_stop' });
  });

  it.each<[string, FakeReply]>([
    ['a dropped connection', cutStreamReply({ ending: 'connection_drop', inputTokens: 1000 })],
    ['an API error event', cutStreamReply({ ending: 'error_event', inputTokens: 1000 })],
  ])(
    'counts the usage of a call cut off by %s, so the next run is over budget',
    async (_label, cutReply) => {
      const fake = createFakeAnthropicFetch([cutReply]);
      const spendLimits = { maxModelCalls: 10, dailyBudget: sqliteBudget(usageStore, 1000) };
      await runAgent(
        liveOptions({
          runId: 'run-cut',
          modelProvider: fakeAnthropicProvider(fake.fetch),
          spendLimits,
        }),
      );
      const secondProvider = countingProvider(() => [lookupCall()]);
      await runAgent(
        liveOptions({
          runId: 'run-after-cut',
          modelProvider: secondProvider.modelProvider,
          spendLimits,
        }),
      );

      expect(await usageStore.readUsage(todayUtc())).toEqual({
        inputTokens: 1000,
        outputTokens: 256,
      });
      expect((await readEvents(store, 'run-cut')).at(-1)).toMatchObject({
        type: 'run_failed',
        errorCode: 'provider_error',
      });
      expect(secondProvider.callCount()).toBe(0);
      expect((await readEvents(store, 'run-after-cut')).at(-1)).toMatchObject({
        errorCode: 'daily_budget_exhausted',
      });
    },
  );

  it('ends with incomplete_turn and runs no tool when the output cap cuts off a tool call', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({
        content: [{ type: 'tool_use', id: 'toolu_cut', name: 'lookup_charge', input: {} }],
        stopReason: 'max_tokens',
      }),
    ]);
    await runAgent(
      liveOptions({ runId: 'run-cut-tool', modelProvider: fakeAnthropicProvider(fake.fetch) }),
    );
    const events = await readEvents(store, 'run-cut-tool');

    expect(events.some((event) => event.type === 'tool_call')).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: 'run_failed', errorCode: 'incomplete_turn' });
  });

  it('records usage a provider reports before it fails, then ends with provider_error', async () => {
    const modelProvider: ModelProvider = {
      providerName: 'usage-then-failure',
      async *streamTurn(): AsyncIterable<ModelStep> {
        await Promise.resolve();
        yield usage(250, 30);
        throw new Error('cut off');
      },
    };
    await runAgent(
      liveOptions({
        runId: 'run-usage-failure',
        modelProvider,
        spendLimits: { maxModelCalls: 10, dailyBudget: sqliteBudget(usageStore, 100000) },
      }),
    );
    const events = await readEvents(store, 'run-usage-failure');

    expect(await usageStore.readUsage(todayUtc())).toEqual({ inputTokens: 250, outputTokens: 30 });
    expect(events.at(-1)).toMatchObject({ type: 'run_failed', errorCode: 'provider_error' });
  });

  it('stores only the generic message when the provider fails', async () => {
    const reportedErrors: unknown[] = [];
    const fake = createFakeAnthropicFetch([
      { kind: 'error', status: 500, body: { error: { message: `boom ${SECRET_TEST_KEY}` } } },
    ]);
    const modelProvider = createAnthropicProvider({
      apiKey: SECRET_TEST_KEY,
      model: 'fake-model',
      maxOutputTokens: 256,
      fetch: fake.fetch,
    });
    await runAgent(
      liveOptions({
        runId: 'run-error',
        modelProvider,
        reportError: (error) => reportedErrors.push(error),
      }),
    );
    const events = await readEvents(store, 'run-error');

    expect(events.at(-1)).toEqual(
      expect.objectContaining({
        type: 'run_failed',
        errorCode: 'provider_error',
        message: PROVIDER_ERROR_MESSAGE,
      }),
    );
    expect(JSON.stringify(events)).not.toContain(SECRET_TEST_KEY);
    expect(JSON.stringify(events)).not.toContain('boom');
    expect(reportedErrors).toHaveLength(1);
    expect(String(reportedErrors[0])).not.toContain(SECRET_TEST_KEY);
  });

  it('marks a live run as live in run_started', async () => {
    const provider = countingProvider(() => [
      { kind: 'finish', outcome: 'no_action', summary: 'No refund.' },
    ]);
    await runAgent(liveOptions({ runId: 'run-mode', modelProvider: provider.modelProvider }));
    const events = await readEvents(store, 'run-mode');

    expect(events[0]).toMatchObject({ type: 'run_started', mode: 'live' });
  });

  function liveOptions(input: {
    runId: string;
    modelProvider: ModelProvider;
    scenarioId?: string;
    spendLimits?: SpendLimits;
    signal?: AbortSignal;
    reportError?: (error: unknown) => void;
  }): RunAgentOptions {
    return {
      runId: input.runId,
      scenarioId: input.scenarioId ?? 'duplicate_charge',
      retryOf: null,
      eventStore: store,
      modelProvider: input.modelProvider,
      approvalDesk: desk,
      spendLimits: input.spendLimits ?? { maxModelCalls: 10, dailyBudget: unlimitedBudget() },
      mode: 'live',
      signal: input.signal,
      now: SCENARIO_REFERENCE_DATE,
      reportError: input.reportError,
    };
  }
});

// Sends its own ids at runtime on purpose (ModelStep has no id field), so the test can show the
// run loop ignores them.
const modelIdProvider: ModelProvider = {
  providerName: 'model-ids',
  async *streamTurn(request: ModelRequest): AsyncIterable<ModelStep> {
    await Promise.resolve();
    const turnNumber = countToolCalls(request);
    if (turnNumber === 0) {
      yield toolCall('model-chosen-a', 'lookup_charge', { chargeId: 'ch_1042' });
      return;
    }
    if (turnNumber === 1) {
      yield toolCall('model-chosen-b', 'check_refund_policy', { chargeId: 'ch_1042' });
      return;
    }
    yield { kind: 'text', text: 'I propose a refund of $48.00.' };
    yield toolCall('model-chosen-c', 'issue_refund', { chargeId: 'ch_1042', amountCents: 4800 });
  },
};

function toolCall(
  callId: string,
  toolName: 'lookup_charge' | 'check_refund_policy' | 'issue_refund',
  toolArguments: Record<string, string | number>,
): ModelStep {
  const stepWithModelId = {
    kind: 'tool_call' as const,
    callId,
    toolName,
    arguments: toolArguments,
  };
  return stepWithModelId;
}

function lookupCall(): ModelStep {
  return { kind: 'tool_call', toolName: 'lookup_charge', arguments: { chargeId: 'ch_1042' } };
}

function usage(inputTokens: number, outputTokens: number): ModelStep {
  return { kind: 'usage', inputTokens, outputTokens };
}

function countingProvider(stepsForTurn: () => ModelStep[]): {
  modelProvider: ModelProvider;
  callCount: () => number;
} {
  let calls = 0;
  const modelProvider: ModelProvider = {
    providerName: 'counting',
    async *streamTurn(): AsyncIterable<ModelStep> {
      calls += 1;
      await Promise.resolve();
      for (const step of stepsForTurn()) {
        yield step;
      }
    },
  };
  return { modelProvider, callCount: () => calls };
}

function hangingProvider(seenSignals: AbortSignal[]): ModelProvider {
  return {
    providerName: 'hanging',
    async *streamTurn(request: ModelRequest): AsyncIterable<ModelStep> {
      const signal = request.signal;
      if (signal === undefined) {
        throw new Error('No signal was passed');
      }
      seenSignals.push(signal);
      await new Promise((resolve) => {
        signal.addEventListener('abort', resolve);
      });
      throw new Error('aborted');
      yield { kind: 'text', text: 'never' };
    },
  };
}

function fakeAnthropicProvider(fakeFetch: typeof fetch): ModelProvider {
  return createAnthropicProvider({
    apiKey: SECRET_TEST_KEY,
    model: 'fake-model',
    maxOutputTokens: 256,
    fetch: fakeFetch,
  });
}

function unlimitedBudget(): DailyTokenBudget {
  return {
    hasRoomToday: () => Promise.resolve(true),
    recordUsage: () => Promise.resolve(),
  };
}

function sqliteBudget(usageStore: TokenUsageStore, dailyTokenLimit: number): DailyTokenBudget {
  return createDailyTokenBudget({ usageStore, dailyTokenLimit });
}

function countToolCalls(request: ModelRequest): number {
  return request.messages.filter((message) => message.role === 'assistant_tool_call').length;
}

function toolCallIds(events: StoredEvent[]): string[] {
  const callIds: string[] = [];
  for (const event of events) {
    if (event.type === 'tool_call') {
      callIds.push(event.callId);
    }
  }
  return callIds;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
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

async function waitForPendingApproval(desk: ApprovalDesk): Promise<void> {
  await waitUntil(() => desk.pendingCount() > 0);
}

async function waitUntil(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Condition never became true');
}
