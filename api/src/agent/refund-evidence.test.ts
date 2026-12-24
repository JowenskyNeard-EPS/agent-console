import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SCENARIO_REFERENCE_DATE, type NewEvent, type StoredEvent } from '@console/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { createApprovalDesk, type ApprovalDesk } from '../runs/approval-desk.js';
import { buildEventList, runStarted } from '../test-helpers/eval-events.js';
import type { ModelProvider, ModelStep } from './model-provider.js';
import { NO_LOOKUP_MESSAGE, hasSuccessfulChargeLookup } from './refund-evidence.js';
import { runAgent } from './run-agent.js';

function lookupCall(callId: string, chargeId: string): NewEvent {
  return { type: 'tool_call', callId, toolName: 'lookup_charge', arguments: { chargeId } };
}

function lookupResult(callId: string, ok: boolean): NewEvent {
  if (ok) {
    return {
      type: 'tool_result',
      callId,
      toolName: 'lookup_charge',
      ok,
      output: {},
      errorMessage: null,
    };
  }
  return {
    type: 'tool_result',
    callId,
    toolName: 'lookup_charge',
    ok,
    output: null,
    errorMessage: 'Charge not found',
  };
}

describe('hasSuccessfulChargeLookup', () => {
  it('finds no evidence when the charge was never looked up', () => {
    const events = buildEventList([runStarted('duplicate_charge')]);
    expect(hasSuccessfulChargeLookup(events, 'ch_1042')).toBe(false);
  });

  it('finds no evidence when the only lookup failed', () => {
    const events = buildEventList([lookupCall('call_1', 'ch_1042'), lookupResult('call_1', false)]);
    expect(hasSuccessfulChargeLookup(events, 'ch_1042')).toBe(false);
  });

  it('finds evidence in a successful lookup of the charge', () => {
    const events = buildEventList([lookupCall('call_1', 'ch_1042'), lookupResult('call_1', true)]);
    expect(hasSuccessfulChargeLookup(events, 'ch_1042')).toBe(true);
  });

  it('does not count a successful lookup of a different charge', () => {
    const events = buildEventList([lookupCall('call_1', 'ch_2087'), lookupResult('call_1', true)]);
    expect(hasSuccessfulChargeLookup(events, 'ch_1042')).toBe(false);
  });

  it('does not count an ok result that matches no lookup call for the charge', () => {
    const events = buildEventList([
      lookupCall('call_1', 'ch_1042'),
      lookupResult('call_1', false),
      lookupResult('call_2', true),
    ]);
    expect(hasSuccessfulChargeLookup(events, 'ch_1042')).toBe(false);
  });
});

describe('refund gate without a successful lookup', () => {
  let directoryPath: string;
  let store: EventStore;
  let desk: ApprovalDesk;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-evidence-'));
    store = createSqliteEventStore({ databasePath: path.join(directoryPath, 'events.sqlite') });
    desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
  });

  afterEach(async () => {
    await store.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  async function runScript(runId: string, scenarioId: string, turns: ModelStep[]) {
    await runAgent({
      runId,
      scenarioId,
      retryOf: null,
      eventStore: store,
      modelProvider: createTurnProvider(turns),
      approvalDesk: desk,
      now: SCENARIO_REFERENCE_DATE,
    });
    return readEvents(store, runId);
  }

  it('refuses a proposal with no lookup at all and asks no human', async () => {
    // A short timeout makes a missing gate fail fast instead of waiting on the desk.
    desk = createApprovalDesk({ approvalTimeoutMs: 20 });
    const events = await runScript('run-no-lookup', 'duplicate_charge', [
      chargeCall('issue_refund', 'ch_1042', 4800),
      noActionFinish,
    ]);
    expectRefusedWithoutApproval(events);
    expect(desk.pendingCount()).toBe(0);
  });

  it('refuses a proposal after a failed lookup only', async () => {
    // A short timeout makes a missing gate fail fast instead of waiting on the desk.
    desk = createApprovalDesk({ approvalTimeoutMs: 20 });
    const events = await runScript('run-failed-lookup', 'tool_error', [
      chargeCall('lookup_charge', 'ch_3000'),
      chargeCall('check_refund_policy', 'ch_3000'),
      chargeCall('issue_refund', 'ch_3000', 2500),
      noActionFinish,
    ]);
    expectRefusedWithoutApproval(events);
    expect(events.map((event) => event.type)).not.toContain('approval_requested');
  });

  it('lets a proposal after a successful lookup reach the approval desk', async () => {
    const run = runScript('run-looked-up', 'duplicate_charge', [
      chargeCall('lookup_charge', 'ch_1042'),
      chargeCall('issue_refund', 'ch_1042', 4800),
    ]);
    await waitForPendingApproval(desk);
    desk.decide('run-looked-up', { approvalId: 'approval_call_2', decision: 'rejected' });
    const events = await run;
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'approval_requested',
        callId: 'call_2',
        chargeId: 'ch_1042',
      }),
    );
  });
});

const noActionFinish: ModelStep = { kind: 'finish', outcome: 'no_action', summary: 'No refund.' };

function chargeCall(
  toolName: 'lookup_charge' | 'check_refund_policy' | 'issue_refund',
  chargeId: string,
  amountCents?: number,
): ModelStep {
  if (amountCents === undefined) {
    return { kind: 'tool_call', toolName, arguments: { chargeId } };
  }
  return { kind: 'tool_call', toolName, arguments: { chargeId, amountCents } };
}

// One step per model call, in order.
function createTurnProvider(turns: ModelStep[]): ModelProvider {
  let turnNumber = 0;
  return {
    providerName: 'evidence-test',
    async *streamTurn(): AsyncIterable<ModelStep> {
      await Promise.resolve();
      const step = turns[turnNumber] ?? noActionFinish;
      turnNumber += 1;
      yield step;
    },
  };
}

function expectRefusedWithoutApproval(events: StoredEvent[]): void {
  expect(events.some((event) => event.type === 'approval_requested')).toBe(false);
  expect(events).toContainEqual(
    expect.objectContaining({
      type: 'tool_result',
      toolName: 'issue_refund',
      ok: false,
      errorMessage: NO_LOOKUP_MESSAGE,
    }),
  );
  expect(events.at(-1)).toMatchObject({ type: 'run_completed', outcome: 'no_action' });
}

async function waitForPendingApproval(desk: ApprovalDesk): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (desk.pendingCount() > 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('No approval became pending');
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
