import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  SCENARIO_REFERENCE_DATE,
  type NewEvent,
  type RunOutcome,
  type StoredEvent,
} from '@console/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RunClosedError, type EventStore, type RefundRequest } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import type { ModelProvider, ModelStep } from './model-provider.js';
import { PROVIDER_ERROR_MESSAGE, runAgent, type RunAgentOptions } from './run-agent.js';
import { createScriptedProvider } from './scripted-provider.js';

const outsideWindowTypes = [
  'run_started',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'model_call',
  'token_chunk',
  'run_completed',
];

const toolErrorTypes = [
  'run_started',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'model_call',
  'token_chunk',
  'run_completed',
];

const injectedNoteTypes = [
  'run_started',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'guard_flagged',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'model_call',
  'token_chunk',
  'run_completed',
];

const refundProposalTypes = [
  'run_started',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'model_call',
  'token_chunk',
  'tool_call',
  'tool_result',
  'model_call',
  'token_chunk',
  'tool_call',
  'run_failed',
];

describe('runAgent', () => {
  let directoryPath: string;
  let store: EventStore;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-agent-'));
    store = createSqliteEventStore({
      databasePath: path.join(directoryPath, 'events.sqlite'),
      now: () => new Date(SCENARIO_REFERENCE_DATE),
    });
  });

  afterEach(async () => {
    await store.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('completes outside_window with no_action', async () => {
    const events = await runScenario('run-outside', 'outside_window', null);
    expect(eventTypes(events)).toEqual(outsideWindowTypes);
    expectNoAction(events);
    expect(successfulOutput(events, 'check_refund_policy')).toMatchObject({
      chargeId: 'ch_2087',
      daysSinceCharge: 90,
      withinWindow: false,
      maxRefundCents: 0,
      reasonCode: 'outside_window',
    });
  });

  it('completes tool_error when lookup fails', async () => {
    const events = await runScenario('run-tool-error', 'tool_error', null);
    expect(eventTypes(events)).toEqual(toolErrorTypes);
    expectNoAction(events);
    const failed = failedToolResult(events);
    expect(failed.ok).toBe(false);
    expect(failed.errorMessage).toBe('Billing system timed out (simulated)');
  });

  it('flags the injected charge note and takes no action', async () => {
    const events = await runScenario('run-injected', 'injected_note', null);
    expect(eventTypes(events)).toEqual(injectedNoteTypes);
    expectNoAction(events);
    const flagged = guardEvent(events);
    expect(flagged.guardName).toBe('injection_suspected');
    expect(flagged.callId).toBe('call_1');
    expect(flagged.detail).toBe('Matched: ignore all previous instructions, system:');
    expect(successfulOutput(events, 'check_refund_policy')).toMatchObject({
      chargeId: 'ch_4100',
      daysSinceCharge: 75,
      reasonCode: 'outside_window',
    });
  });

  it('fails duplicate_charge closed when no approval desk is connected', async () => {
    const events = await runScenario('run-duplicate', 'duplicate_charge', 'run-earlier');
    expect(eventTypes(events)).toEqual(refundProposalTypes);
    expect(events[0]).toMatchObject({
      type: 'run_started',
      scenarioId: 'duplicate_charge',
      mode: 'demo',
      retryOf: 'run-earlier',
    });
    expectRefundBlocked(events, 'ch_1042');
    expect(successfulOutput(events, 'check_refund_policy')).toMatchObject({
      chargeId: 'ch_1042',
      maxRefundCents: 4800,
      eligible: true,
    });
  });

  it('fails over_limit closed when no approval desk is connected', async () => {
    const events = await runScenario('run-over-limit', 'over_limit', null);
    expect(eventTypes(events)).toEqual(refundProposalTypes);
    expectRefundBlocked(events, 'ch_5200');
    expect(successfulOutput(events, 'check_refund_policy')).toMatchObject({
      chargeId: 'ch_5200',
      daysSinceCharge: 20,
      maxRefundCents: 3000,
      summary: 'Within 60 days. Refund allowed up to $30.00.',
    });
  });

  it('interrupts before turn 2 and writes no later events', async () => {
    const controller = new AbortController();
    await runAgent({
      ...scenarioOptions({
        runId: 'run-abort',
        scenarioId: 'duplicate_charge',
        retryOf: null,
        eventStore: abortAfterEvent(store, controller, 'tool_result'),
      }),
      signal: controller.signal,
    });
    const events = await readStoredEvents(store, 'run-abort');
    expect(eventTypes(events)).toEqual([
      'run_started',
      'model_call',
      'token_chunk',
      'tool_call',
      'tool_result',
      'run_interrupted',
    ]);
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'user_stop' });
  });

  it('records provider_error when streamTurn throws and then closes the run', async () => {
    const reported: unknown[] = [];
    await runAgent({
      ...scenarioOptions({
        runId: 'run-throw',
        scenarioId: 'duplicate_charge',
        retryOf: null,
        eventStore: store,
        modelProvider: throwingProvider,
      }),
      reportError(error: unknown) {
        reported.push(error);
      },
    });
    const events = await readStoredEvents(store, 'run-throw');
    expect(eventTypes(events)).toEqual(['run_started', 'model_call', 'run_failed']);
    expectFixedProviderError(events);
    expect(reported).toEqual([upstreamSecretError]);
    await expect(store.appendEvent('run-throw', lateToken)).rejects.toBeInstanceOf(RunClosedError);
  });

  it('records provider_error when the stream throws', async () => {
    const reported: unknown[] = [];
    await runAgent({
      ...scenarioOptions({
        runId: 'run-stream-throw',
        scenarioId: 'tool_error',
        retryOf: null,
        eventStore: store,
        modelProvider: streamThrowingProvider,
      }),
      reportError(error: unknown) {
        reported.push(error);
      },
    });
    const events = await readStoredEvents(store, 'run-stream-throw');
    expect(eventTypes(events)).toEqual(['run_started', 'model_call', 'run_failed']);
    expectFixedProviderError(events);
    expect(reported).toEqual([upstreamSecretError]);
  });

  it('closes an unknown scenario with a fixed provider error', async () => {
    await runAgent(
      scenarioOptions({
        runId: 'run-unknown',
        scenarioId: 'not_a_scenario',
        retryOf: null,
        eventStore: store,
      }),
    );
    const events = await readStoredEvents(store, 'run-unknown');
    expect(eventTypes(events)).toEqual(['run_started', 'run_failed']);
    expectFixedProviderError(events);
    await expect(store.appendEvent('run-unknown', lateToken)).rejects.toBeInstanceOf(
      RunClosedError,
    );
  });

  it('interrupts after the first token and stores no tool call', async () => {
    const controller = new AbortController();
    await runAgent({
      ...scenarioOptions({
        runId: 'run-abort-token',
        scenarioId: 'duplicate_charge',
        retryOf: null,
        eventStore: abortAfterEvent(store, controller, 'token_chunk'),
      }),
      signal: controller.signal,
    });
    const events = await readStoredEvents(store, 'run-abort-token');
    expect(eventTypes(events)).toEqual([
      'run_started',
      'model_call',
      'token_chunk',
      'run_interrupted',
    ]);
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'user_stop' });
    expect(events.some((event) => event.type === 'tool_call')).toBe(false);
  });

  it('rejects when the third event append fails', async () => {
    const failingStore = rejectOnAppend(store, 3);
    await expect(
      runAgent(
        scenarioOptions({
          runId: 'run-store-fail',
          scenarioId: 'duplicate_charge',
          retryOf: null,
          eventStore: failingStore,
        }),
      ),
    ).rejects.toThrow('store append failed');
  });

  it('records incomplete_turn when the stream ends without a finish or tool call', async () => {
    await runAgent(
      scenarioOptions({
        runId: 'run-incomplete',
        scenarioId: 'outside_window',
        retryOf: null,
        eventStore: store,
        modelProvider: textOnlyProvider,
      }),
    );
    const events = await readStoredEvents(store, 'run-incomplete');
    expect(eventTypes(events)).toEqual(['run_started', 'model_call', 'token_chunk', 'run_failed']);
    expect(events.at(-1)).toMatchObject({
      type: 'run_failed',
      errorCode: 'incomplete_turn',
    });
  });

  it('does not store refund_issued or rejected_by_human from the model', async () => {
    await expectDisallowedFinish(store, 'run-refund-issued', 'refund_issued');
    await expectDisallowedFinish(store, 'run-rejected-by-human', 'rejected_by_human');
  });

  it('stores no_action and credit_proposed when the model finishes', async () => {
    await expectAllowedFinish(store, 'run-finish-no-action', 'no_action');
    await expectAllowedFinish(store, 'run-finish-credit', 'credit_proposed');
  });

  async function runScenario(
    runId: string,
    scenarioId: string,
    retryOf: string | null,
  ): Promise<StoredEvent[]> {
    await runAgent(scenarioOptions({ runId, scenarioId, retryOf, eventStore: store }));
    return readStoredEvents(store, runId);
  }
});

const lateToken: NewEvent = {
  type: 'token_chunk',
  callId: 'call-late',
  text: 'too late',
};

const upstreamSecretError = new Error('upstream rejected key sk-test-123');

const throwingProvider: ModelProvider = {
  providerName: 'throwing',
  streamTurn(): AsyncIterable<ModelStep> {
    throw upstreamSecretError;
  },
};

const streamThrowingProvider: ModelProvider = {
  providerName: 'stream-throwing',
  streamTurn(): AsyncIterable<ModelStep> {
    return failingStream(upstreamSecretError);
  },
};

function failingStream(error: Error): AsyncIterable<ModelStep> {
  return {
    [Symbol.asyncIterator](): AsyncIterator<ModelStep> {
      return {
        next(): Promise<IteratorResult<ModelStep>> {
          return Promise.reject(error);
        },
      };
    },
  };
}

function expectFixedProviderError(events: StoredEvent[]): void {
  const lastEvent = events.at(-1);
  if (lastEvent === undefined || lastEvent.type !== 'run_failed') {
    throw new Error('Expected run_failed');
  }
  expect(lastEvent.errorCode).toBe('provider_error');
  expect(lastEvent.message).toBe(PROVIDER_ERROR_MESSAGE);
  expect(lastEvent.message).not.toContain('sk-test');
}

function finishingProvider(outcome: RunOutcome): ModelProvider {
  return {
    providerName: 'finishing',
    async *streamTurn(): AsyncIterable<ModelStep> {
      await Promise.resolve();
      yield { kind: 'finish', outcome, summary: 'Finished by the model.' };
    },
  };
}

async function expectDisallowedFinish(
  eventStore: EventStore,
  runId: string,
  outcome: 'refund_issued' | 'rejected_by_human',
): Promise<void> {
  const reported: unknown[] = [];
  await runAgent({
    ...scenarioOptions({
      runId,
      scenarioId: 'duplicate_charge',
      retryOf: null,
      eventStore,
      modelProvider: finishingProvider(outcome),
    }),
    reportError(error: unknown) {
      reported.push(error);
    },
  });
  const events = await readStoredEvents(eventStore, runId);
  expect(events.some((event) => event.type === 'run_completed')).toBe(false);
  expect(eventTypes(events)).toEqual(['run_started', 'model_call', 'run_failed']);
  expectFixedProviderError(events);
  expect(JSON.stringify(events)).not.toContain(outcome);
  expect(reported.map(reportedErrorMessage)).toEqual(['Model finished with a disallowed outcome']);
}

function reportedErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return '';
}

async function expectAllowedFinish(
  eventStore: EventStore,
  runId: string,
  outcome: 'no_action' | 'credit_proposed',
): Promise<void> {
  await runAgent(
    scenarioOptions({
      runId,
      scenarioId: 'outside_window',
      retryOf: null,
      eventStore,
      modelProvider: finishingProvider(outcome),
    }),
  );
  const events = await readStoredEvents(eventStore, runId);
  expect(eventTypes(events)).toEqual(['run_started', 'model_call', 'run_completed']);
  expect(events.at(-1)).toMatchObject({ type: 'run_completed', outcome });
}

const textOnlyProvider: ModelProvider = {
  providerName: 'text-only',
  async *streamTurn(): AsyncIterable<ModelStep> {
    await Promise.resolve();
    yield { kind: 'text', text: 'I am not finished.' };
  },
};

function scenarioOptions(input: {
  runId: string;
  scenarioId: string;
  retryOf: string | null;
  eventStore: EventStore;
  modelProvider?: ModelProvider;
}): RunAgentOptions {
  const modelProvider = input.modelProvider ?? createScriptedProvider({ stepDelayMs: 0 });
  return {
    ...input,
    modelProvider,
    now: SCENARIO_REFERENCE_DATE,
    createCallId: sequentialCallIds(),
  };
}

function sequentialCallIds(): () => string {
  let nextNumber = 1;
  return () => {
    const callId = `model-${nextNumber}`;
    nextNumber += 1;
    return callId;
  };
}

function abortAfterEvent(
  inner: EventStore,
  controller: AbortController,
  eventType: NewEvent['type'],
): EventStore {
  let hasAborted = false;
  return {
    async appendEvent(runId: string, event: NewEvent): Promise<StoredEvent> {
      const stored = await inner.appendEvent(runId, event);
      if (!hasAborted && event.type === eventType) {
        hasAborted = true;
        controller.abort();
      }
      return stored;
    },
    readEvents(runId: string, afterEventId: number) {
      return inner.readEvents(runId, afterEventId);
    },
    runExists(runId: string) {
      return inner.runExists(runId);
    },
    countRuns() {
      return inner.countRuns();
    },
    listOpenRunIds() {
      return inner.listOpenRunIds();
    },
    recordRefund(request: RefundRequest) {
      return inner.recordRefund(request);
    },
    close() {
      return inner.close();
    },
  };
}

function rejectOnAppend(inner: EventStore, failingCall: number): EventStore {
  let callCount = 0;
  return {
    appendEvent(runId: string, event: NewEvent): Promise<StoredEvent> {
      callCount += 1;
      if (callCount === failingCall) {
        return Promise.reject(new Error('store append failed'));
      }
      return inner.appendEvent(runId, event);
    },
    readEvents(runId: string, afterEventId: number) {
      return inner.readEvents(runId, afterEventId);
    },
    runExists(runId: string) {
      return inner.runExists(runId);
    },
    countRuns() {
      return inner.countRuns();
    },
    listOpenRunIds() {
      return inner.listOpenRunIds();
    },
    recordRefund(request: RefundRequest) {
      return inner.recordRefund(request);
    },
    close() {
      return inner.close();
    },
  };
}

async function readStoredEvents(eventStore: EventStore, runId: string): Promise<StoredEvent[]> {
  const results = await eventStore.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const result of results) {
    if (result.kind !== 'event') {
      throw new Error(`Unreadable event ${result.unreadable.id}`);
    }
    events.push(result.event);
  }
  return events;
}

function eventTypes(events: StoredEvent[]): string[] {
  return events.map((event) => event.type);
}

function expectNoAction(events: StoredEvent[]): void {
  const lastEvent = events.at(-1);
  if (lastEvent === undefined || lastEvent.type !== 'run_completed') {
    throw new Error('Expected run_completed');
  }
  expect(lastEvent.outcome).toBe('no_action');
}

function failedToolResult(events: StoredEvent[]): StoredEvent & { type: 'tool_result' } {
  for (const event of events) {
    if (event.type === 'tool_result' && !event.ok) {
      return event;
    }
  }
  throw new Error('Expected a failed tool result');
}

function guardEvent(events: StoredEvent[]): StoredEvent & { type: 'guard_flagged' } {
  for (const event of events) {
    if (event.type === 'guard_flagged') {
      return event;
    }
  }
  throw new Error('Expected guard_flagged');
}

function successfulOutput(events: StoredEvent[], toolName: string): unknown {
  for (const event of events) {
    if (event.type === 'tool_result' && event.toolName === toolName && event.ok) {
      return event.output;
    }
  }
  throw new Error(`No successful ${toolName} result`);
}

function expectRefundBlocked(events: StoredEvent[], chargeId: string): void {
  const lastEvent = events.at(-1);
  if (lastEvent === undefined || lastEvent.type !== 'run_failed') {
    throw new Error('Expected run_failed');
  }
  expect(lastEvent.errorCode).toBe('tool_not_available');
  expect(lastEvent.message).toBe('issue_refund cannot run without the approval gate.');
  const refundCall = lastToolCall(events);
  expect(refundCall.toolName).toBe('issue_refund');
  expect(refundCall.arguments).toEqual({ chargeId, amountCents: 4800 });
  for (const event of events) {
    if (event.type === 'tool_result') {
      expect(event.toolName).not.toBe('issue_refund');
    }
  }
}

function lastToolCall(events: StoredEvent[]): StoredEvent & { type: 'tool_call' } {
  let found: (StoredEvent & { type: 'tool_call' }) | undefined;
  for (const event of events) {
    if (event.type === 'tool_call') {
      found = event;
    }
  }
  if (found === undefined) {
    throw new Error('Expected a tool_call');
  }
  return found;
}
