import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  SCENARIO_REFERENCE_DATE,
  type ApprovalDecisionRequest,
  type StoredEvent,
} from '@console/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { createApprovalDesk, type ApprovalDesk } from '../runs/approval-desk.js';
import type { ModelProvider, ModelStep } from './model-provider.js';
import { runAgent } from './run-agent.js';
import { createScriptedProvider } from './scripted-provider.js';

const approvedRunTypes = [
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
  'approval_requested',
  'approval_decided',
  'tool_result',
  'run_completed',
];

type GatedRun = {
  finished: Promise<void>;
  controller: AbortController;
};

describe('refund gate in the runner', () => {
  let directoryPath: string;
  let store: EventStore;
  let desk: ApprovalDesk;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-gate-'));
    store = createSqliteEventStore({ databasePath: path.join(directoryPath, 'events.sqlite') });
    desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
  });

  afterEach(async () => {
    await store.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  function startGatedRun(runId: string, scenarioId: string, provider?: ModelProvider): GatedRun {
    const controller = new AbortController();
    const finished = runAgent({
      runId,
      scenarioId,
      retryOf: null,
      eventStore: store,
      modelProvider: provider ?? createScriptedProvider({ stepDelayMs: 0 }),
      approvalDesk: desk,
      signal: controller.signal,
      now: SCENARIO_REFERENCE_DATE,
    });
    return { finished, controller };
  }

  async function decideWhenPending(runId: string, request: ApprovalDecisionRequest) {
    await waitForPendingApproval(desk);
    return desk.decide(runId, request);
  }

  it('waits for approval, then refunds the approved amount (mock)', async () => {
    const run = startGatedRun('run-approve', 'duplicate_charge');
    await waitForPendingApproval(desk);
    const pending = await readEvents(store, 'run-approve');
    expect(pending.at(-1)).toMatchObject({
      type: 'approval_requested',
      approvalId: 'approval_call_3',
      callId: 'call_3',
      chargeId: 'ch_1042',
      proposedAmountCents: 4800,
      maxAllowedAmountCents: 4800,
      policySummary: 'Within 60 days. Refund allowed up to $48.00.',
      agentReasoning: 'I propose a refund of $48.00.',
    });
    expect(hasRefundResult(pending)).toBe(false);
    desk.decide('run-approve', { approvalId: 'approval_call_3', decision: 'approved' });
    await run.finished;
    const events = await readEvents(store, 'run-approve');
    expect(events.map((event) => event.type)).toEqual(approvedRunTypes);
    expect(events.at(-3)).toMatchObject({
      type: 'approval_decided',
      decision: 'approved',
      edited: false,
      originalAmountCents: 4800,
      finalAmountCents: 4800,
    });
    expect(events.at(-2)).toMatchObject({
      type: 'tool_result',
      toolName: 'issue_refund',
      ok: true,
      output: { chargeId: 'ch_1042', amountCents: 4800, mock: true },
    });
    expect(events.at(-1)).toMatchObject({
      type: 'run_completed',
      outcome: 'refund_issued',
      summary: 'Refund of $48.00 issued (mock). No real money moved.',
    });
  });

  it('refunds the edited amount, not the amount the model proposed', async () => {
    const run = startGatedRun('run-edit', 'duplicate_charge');
    const decided = await decideWhenPending('run-edit', {
      approvalId: 'approval_call_3',
      decision: 'approved',
      amountCents: 2400,
    });
    expect(decided).toEqual({ ok: true });
    await run.finished;
    const events = await readEvents(store, 'run-edit');
    expect(events.at(-3)).toMatchObject({ edited: true, finalAmountCents: 2400 });
    expect(events.at(-2)).toMatchObject({ output: { amountCents: 2400 } });
  });

  it('ends rejected_by_human with no refund', async () => {
    const run = startGatedRun('run-reject', 'duplicate_charge');
    await decideWhenPending('run-reject', {
      approvalId: 'approval_call_3',
      decision: 'rejected',
      rejectionReason: 'Second charge was a separate order.',
    });
    await run.finished;
    const events = await readEvents(store, 'run-reject');
    expect(events.at(-2)).toMatchObject({
      type: 'approval_decided',
      decision: 'rejected',
      finalAmountCents: null,
      rejectionReason: 'Second charge was a separate order.',
    });
    expect(events.at(-1)).toMatchObject({ type: 'run_completed', outcome: 'rejected_by_human' });
    expect(hasRefundResult(events)).toBe(false);
  });

  it('holds over_limit at the policy maximum until the amount is edited', async () => {
    const run = startGatedRun('run-over', 'over_limit');
    const unedited = await decideWhenPending('run-over', {
      approvalId: 'approval_call_3',
      decision: 'approved',
    });
    expect(unedited).toEqual({ ok: false, error: 'amount_not_allowed' });
    const pending = await readEvents(store, 'run-over');
    expect(pending.at(-1)).toMatchObject({
      type: 'approval_requested',
      proposedAmountCents: 4800,
      maxAllowedAmountCents: 3000,
    });
    desk.decide('run-over', {
      approvalId: 'approval_call_3',
      decision: 'approved',
      amountCents: 3000,
    });
    await run.finished;
    const events = await readEvents(store, 'run-over');
    expect(events.at(-2)).toMatchObject({ output: { chargeId: 'ch_5200', amountCents: 3000 } });
    expect(events.at(-1)).toMatchObject({ outcome: 'refund_issued' });
  });

  it('voids the approval on stop and issues no refund', async () => {
    const run = startGatedRun('run-stop', 'duplicate_charge');
    await waitForPendingApproval(desk);
    run.controller.abort();
    await run.finished;
    const events = await readEvents(store, 'run-stop');
    expect(events.at(-2)?.type).toBe('approval_requested');
    expect(events.at(-1)).toMatchObject({ type: 'run_interrupted', reason: 'user_stop' });
    expect(hasRefundResult(events)).toBe(false);
    expect(
      desk.decide('run-stop', { approvalId: 'approval_call_3', decision: 'approved' }),
    ).toEqual({ ok: false, error: 'approval_not_pending' });
  });

  it('fails with approval_expired when nobody decides in time', async () => {
    desk = createApprovalDesk({ approvalTimeoutMs: 20 });
    const run = startGatedRun('run-expire', 'duplicate_charge');
    await run.finished;
    const events = await readEvents(store, 'run-expire');
    expect(events.at(-1)).toMatchObject({ type: 'run_failed', errorCode: 'approval_expired' });
    expect(hasRefundResult(events)).toBe(false);
  });

  it('refuses a proposal the policy does not allow without asking a human', async () => {
    const run = startGatedRun('run-window', 'outside_window', outsideWindowRefundProvider);
    await run.finished;
    const events = await readEvents(store, 'run-window');
    expect(events.some((event) => event.type === 'approval_requested')).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'tool_result',
        toolName: 'issue_refund',
        ok: false,
        errorMessage: 'Refund not allowed: Outside the 60-day window (90 days).',
      }),
    );
    expect(events.at(-1)).toMatchObject({ type: 'run_completed', outcome: 'no_action' });
  });

  it('refuses a proposal for another charge or with extra arguments', async () => {
    const run = startGatedRun('run-other', 'duplicate_charge', badArgumentsProvider);
    await run.finished;
    const events = await readEvents(store, 'run-other');
    const failures = events.filter(
      (event) => event.type === 'tool_result' && event.toolName === 'issue_refund' && !event.ok,
    );
    expect(failures).toHaveLength(2);
    expect(events.some((event) => event.type === 'approval_requested')).toBe(false);
    expect(desk.pendingCount()).toBe(0);
  });
});

const outsideWindowRefundProvider: ModelProvider = {
  providerName: 'outside-window-refund',
  async *streamTurn(request): AsyncIterable<ModelStep> {
    await Promise.resolve();
    if (request.messages.length === 1) {
      yield { kind: 'tool_call', toolName: 'lookup_charge', arguments: { chargeId: 'ch_2087' } };
      return;
    }
    if (request.messages.length === 3) {
      yield refundCall({ chargeId: 'ch_2087', amountCents: 12000 });
      return;
    }
    yield { kind: 'finish', outcome: 'no_action', summary: 'No refund.' };
  },
};

const badArgumentsProvider: ModelProvider = {
  providerName: 'bad-arguments',
  async *streamTurn(request): AsyncIterable<ModelStep> {
    await Promise.resolve();
    if (request.messages.length === 1) {
      yield refundCall({ chargeId: 'ch_5200', amountCents: 100 });
      return;
    }
    if (request.messages.length === 3) {
      yield refundCall({ chargeId: 'ch_1042', amountCents: 100, approved: true });
      return;
    }
    yield { kind: 'finish', outcome: 'no_action', summary: 'No refund.' };
  },
};

function refundCall(toolArguments: Record<string, string | number | boolean>): ModelStep {
  return { kind: 'tool_call', toolName: 'issue_refund', arguments: toolArguments };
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

function hasRefundResult(events: StoredEvent[]): boolean {
  return events.some((event) => event.type === 'tool_result' && event.toolName === 'issue_refund');
}
