import type { NewEvent, StoredEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import { reduceRun } from './run-state.js';
import { storedEvent } from './sample-events.js';
import { buildToolRows, REFUND_FAILED_LABEL, type ToolRowView } from './tool-rows.js';

describe('refund tool row', () => {
  it('reads as a proposal waiting for a decision while the run awaits approval', () => {
    const row = refundRow(waitingEvents());
    expect(row).toMatchObject({
      label: 'Refund proposed',
      statusText: 'waiting for your decision',
      durationText: null,
      resultJson: null,
    });
  });

  it('keeps the issued label once the human approves', () => {
    const approved = [...waitingEvents(), approvedDecision(4)];
    expect(refundRow(approved)).toMatchObject({
      label: 'Issued refund (mock)',
      statusText: 'running',
    });

    const issued = [...approved, refundResult(5), completed(6, 'refund_issued')];
    expect(refundRow(issued)).toMatchObject({ label: 'Issued refund (mock)', statusText: 'ok' });
  });

  it('never says issued after a rejection', () => {
    const events = [...waitingEvents(), rejectedDecision(4), completed(5, 'rejected_by_human')];
    expectNotIssued(refundRow(events));
  });

  it('never says issued between a rejection and the end of the run', () => {
    expectNotIssued(refundRow([...waitingEvents(), rejectedDecision(4)]));
  });

  it('never says issued after the approval expires', () => {
    const events = [
      ...waitingEvents(),
      event(4, {
        type: 'run_failed',
        errorCode: 'approval_expired',
        message: 'No decision was made in time. No refund was issued.',
      }),
    ];
    expectNotIssued(refundRow(events));
  });

  it('never says issued after a Stop while waiting', () => {
    const events = [...waitingEvents(), event(4, { type: 'run_interrupted', reason: 'user_stop' })];
    expectNotIssued(refundRow(events));
  });

  it('never says issued after a Stop between the approval and the refund', () => {
    const events = [
      ...waitingEvents(),
      approvedDecision(4),
      event(5, { type: 'run_interrupted', reason: 'user_stop' }),
    ];
    expectNotIssued(refundRow(events));
  });
});

describe('tool row labels after a result', () => {
  it('reads as a failed refund when an approved refund comes back with ok false', () => {
    const events = [
      ...waitingEvents(),
      approvedDecision(4),
      failedRefundResult(5),
      event(6, {
        type: 'run_failed',
        errorCode: 'refund_blocked',
        message: 'The refund was blocked.',
      }),
    ];
    const row = refundRow(events);
    expect(REFUND_FAILED_LABEL).toBe('Refund failed');
    expect(row).toMatchObject({
      label: REFUND_FAILED_LABEL,
      statusText: 'failed',
      failureText: 'Tool failed: Refund blocked (simulated)',
    });
    expect(row.label).not.toContain('Issued');
  });

  it('keeps the issued label for a successful refund', () => {
    const events = [
      ...waitingEvents(),
      approvedDecision(4),
      refundResult(5),
      completed(6, 'refund_issued'),
    ];
    expect(refundRow(events)).toMatchObject({
      label: 'Issued refund (mock)',
      statusText: 'ok',
      failureText: null,
    });
  });

  it('keeps the issued label while an approved refund is still running', () => {
    const events = [...waitingEvents(), approvedDecision(4)];
    expect(refundRow(events)).toMatchObject({
      label: 'Issued refund (mock)',
      statusText: 'running',
    });
  });

  it('keeps the lookup label when a lookup fails', () => {
    const events = [
      event(1, {
        type: 'run_started',
        scenarioId: 'duplicate_charge',
        mode: 'demo',
        retryOf: null,
      }),
      event(2, {
        type: 'tool_call',
        callId: 'call_lookup',
        toolName: 'lookup_charge',
        arguments: { chargeId: 'ch_1042' },
      }),
      event(3, {
        type: 'tool_result',
        callId: 'call_lookup',
        toolName: 'lookup_charge',
        ok: false,
        output: null,
        errorMessage: 'Billing system timed out (simulated)',
      }),
    ];
    const rows = buildToolRows(events, reduceRun(events).state);
    expect(rows[0]).toMatchObject({
      label: 'Looked up charge',
      statusText: 'failed',
      failureText: 'Tool failed: Billing system timed out (simulated)',
    });
  });
});

function expectNotIssued(row: ToolRowView): void {
  expect(row).toMatchObject({ label: 'Refund proposed', statusText: 'Not completed' });
  expect(row.label).not.toContain('Issued');
}

function refundRow(events: StoredEvent[]): ToolRowView {
  const rows = buildToolRows(events, reduceRun(events).state);
  const row = rows.find((toolRow) => toolRow.toolName === 'issue_refund');
  if (row === undefined) {
    throw new Error('Expected an issue_refund row');
  }
  return row;
}

function event(id: number, body: NewEvent): StoredEvent {
  return storedEvent(id, body);
}

function waitingEvents(): StoredEvent[] {
  return [
    event(1, { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'demo', retryOf: null }),
    event(2, {
      type: 'tool_call',
      callId: 'call_refund',
      toolName: 'issue_refund',
      arguments: { chargeId: 'ch_1042', amountCents: 4800 },
    }),
    event(3, {
      type: 'approval_requested',
      approvalId: 'approval_call_refund',
      callId: 'call_refund',
      chargeId: 'ch_1042',
      proposedAmountCents: 4800,
      maxAllowedAmountCents: 4800,
      policySummary: 'Within 60 days. Refund allowed up to $48.00.',
      agentReasoning: 'I propose a refund of $48.00.',
    }),
  ];
}

function approvedDecision(id: number): StoredEvent {
  return event(id, {
    type: 'approval_decided',
    approvalId: 'approval_call_refund',
    decision: 'approved',
    edited: false,
    originalAmountCents: 4800,
    finalAmountCents: 4800,
    rejectionReason: null,
  });
}

function rejectedDecision(id: number): StoredEvent {
  return event(id, {
    type: 'approval_decided',
    approvalId: 'approval_call_refund',
    decision: 'rejected',
    edited: false,
    originalAmountCents: 4800,
    finalAmountCents: null,
    rejectionReason: null,
  });
}

function refundResult(id: number): StoredEvent {
  return event(id, {
    type: 'tool_result',
    callId: 'call_refund',
    toolName: 'issue_refund',
    ok: true,
    output: { refundId: 'refund_run_test_call_refund', chargeId: 'ch_1042', amountCents: 4800 },
    errorMessage: null,
  });
}

function failedRefundResult(id: number): StoredEvent {
  return event(id, {
    type: 'tool_result',
    callId: 'call_refund',
    toolName: 'issue_refund',
    ok: false,
    output: null,
    errorMessage: 'Refund blocked (simulated)',
  });
}

function completed(id: number, outcome: 'refund_issued' | 'rejected_by_human'): StoredEvent {
  return event(id, { type: 'run_completed', outcome, summary: 'Done.' });
}
