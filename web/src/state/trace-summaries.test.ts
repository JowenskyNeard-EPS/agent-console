import type { NewEvent, StoredEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import { storedEvent } from './sample-events.js';
import {
  eventSummary,
  formatRelativeTime,
  GUARD_TRACE_SUMMARY,
  needsAttention,
} from './trace-summaries.js';

function summaryOf(body: NewEvent, others: StoredEvent[] = []): string {
  const event = storedEvent(1, body);
  return eventSummary(event, [...others, event]);
}

const APPROVAL_REQUEST: NewEvent = {
  type: 'approval_requested',
  approvalId: 'approval_1',
  callId: 'call_2',
  chargeId: 'ch_1042',
  proposedAmountCents: 4800,
  maxAllowedAmountCents: 4800,
  policySummary: 'Within 60 days.',
  agentReasoning: 'Duplicate charge.',
};

describe('trace summaries', () => {
  it('summarizes run_started with the scenario title, mode and retry', () => {
    const demo: NewEvent = {
      type: 'run_started',
      scenarioId: 'duplicate_charge',
      mode: 'demo',
      retryOf: null,
    };
    expect(summaryOf(demo)).toBe('Started Duplicate charge (refund), Demo run');
    expect(summaryOf({ ...demo, mode: 'live' })).toBe(
      'Started Duplicate charge (refund), Live run',
    );
    expect(summaryOf({ ...demo, retryOf: 'run_old' })).toBe(
      'Started Duplicate charge (refund), Demo run (retry)',
    );
    expect(summaryOf({ ...demo, scenarioId: 'unknown_scenario' })).toBe(
      'Started unknown_scenario, Demo run',
    );
  });

  it('summarizes model_call with its step', () => {
    expect(
      summaryOf({ type: 'model_call', callId: 'call_1', step: 3, providerName: 'scripted' }),
    ).toBe('Model call 3');
  });

  it('summarizes token_chunk text as plain text, cut at 80 characters', () => {
    expect(summaryOf({ type: 'token_chunk', callId: 'call_1', text: 'Checking the charge.' })).toBe(
      'Agent text: Checking the charge.',
    );
    const longText = `${'a'.repeat(80)}<b>tail</b>`;
    expect(summaryOf({ type: 'token_chunk', callId: 'call_1', text: longText })).toBe(
      `Agent text: ${'a'.repeat(80)}...`,
    );
    expect(
      summaryOf({ type: 'token_chunk', callId: 'call_1', text: 'Line one\n\nline <i>two</i>' }),
    ).toBe('Agent text: Line one line <i>two</i>');
  });

  it('summarizes tool_call with the charge, and a proposed refund with its amount', () => {
    expect(
      summaryOf({
        type: 'tool_call',
        callId: 'call_1',
        toolName: 'lookup_charge',
        arguments: { chargeId: 'ch_1042' },
      }),
    ).toBe('Looked up charge on ch_1042');
    expect(
      summaryOf({
        type: 'tool_call',
        callId: 'call_2',
        toolName: 'issue_refund',
        arguments: { chargeId: 'ch_1042', amountCents: 4800 },
      }),
    ).toBe('Proposed refund of $48.00 on ch_1042');
    expect(
      summaryOf({
        type: 'tool_call',
        callId: 'call_3',
        toolName: 'check_refund_policy',
        arguments: {},
      }),
    ).toBe('Checked refund policy');
  });

  it('summarizes a tool_result that passed and one that failed', () => {
    const passed: NewEvent = {
      type: 'tool_result',
      callId: 'call_1',
      toolName: 'lookup_charge',
      ok: true,
      output: { chargeId: 'ch_1042' },
      errorMessage: null,
    };
    expect(summaryOf(passed)).toBe('Looked up charge ok');
    const failed: NewEvent = {
      ...passed,
      ok: false,
      output: null,
      errorMessage: `Upstream timeout ${'x'.repeat(100)}`,
    };
    const expectedMessage = `Upstream timeout ${'x'.repeat(63)}`;
    expect(summaryOf(failed)).toBe(`Looked up charge failed: ${expectedMessage}...`);
  });

  it('summarizes a failed refund as a refund that failed, never as issued', () => {
    const refundResult: NewEvent = {
      type: 'tool_result',
      callId: 'call_refund',
      toolName: 'issue_refund',
      ok: true,
      output: { refundId: 'refund_1', chargeId: 'ch_1042', amountCents: 4800 },
      errorMessage: null,
    };
    expect(summaryOf(refundResult)).toBe('Issued refund (mock) ok');
    const failedRefund: NewEvent = {
      ...refundResult,
      ok: false,
      output: null,
      errorMessage: 'Refund blocked (simulated)',
    };
    expect(summaryOf(failedRefund)).toBe('Refund failed: Refund blocked (simulated)');
    expect(summaryOf(failedRefund)).not.toContain('Issued');
    const longFailedRefund: NewEvent = {
      ...failedRefund,
      errorMessage: `Refund blocked ${'x'.repeat(100)}`,
    };
    expect(summaryOf(longFailedRefund)).toBe(`Refund failed: Refund blocked ${'x'.repeat(65)}...`);
  });

  it('summarizes approval_requested with the proposed and maximum amounts', () => {
    expect(summaryOf({ ...APPROVAL_REQUEST, maxAllowedAmountCents: 3000 })).toBe(
      'Approval requested: $48.00 proposed, $30.00 maximum',
    );
  });

  it('summarizes approved, edited and rejected decisions', () => {
    const approved: NewEvent = {
      type: 'approval_decided',
      approvalId: 'approval_1',
      decision: 'approved',
      edited: false,
      originalAmountCents: 4800,
      finalAmountCents: 4800,
      rejectionReason: null,
    };
    expect(summaryOf(approved)).toBe('You approved $48.00');
    expect(summaryOf({ ...approved, edited: true, finalAmountCents: 3000 })).toBe(
      'You changed $48.00 to $30.00 and approved',
    );
    expect(
      summaryOf({
        ...approved,
        decision: 'rejected',
        finalAmountCents: null,
        rejectionReason: 'Separate order.',
      }),
    ).toBe('You rejected the refund');
  });

  it('summarizes run_interrupted, run_failed and guard_flagged', () => {
    expect(summaryOf({ type: 'run_interrupted', reason: 'user_stop' })).toBe('Run stopped');
    expect(summaryOf({ type: 'run_interrupted', reason: 'live_window_closed' })).toBe(
      'Run stopped: the live window closed',
    );
    expect(
      summaryOf({ type: 'run_failed', errorCode: 'provider_error', message: 'Internal detail' }),
    ).toBe('Run failed: provider_error');
    expect(
      summaryOf({
        type: 'guard_flagged',
        callId: 'call_1',
        guardName: 'injection_suspected',
        detail: 'Matched: ignore previous instructions',
      }),
    ).toBe(GUARD_TRACE_SUMMARY);
  });

  it('summarizes run_completed with the existing outcome copy', () => {
    expect(summaryOf({ type: 'run_completed', outcome: 'no_action', summary: 'Done.' })).toBe(
      'Run completed: No action taken.',
    );
    const decided = storedEvent(5, {
      type: 'approval_decided',
      approvalId: 'approval_1',
      decision: 'approved',
      edited: true,
      originalAmountCents: 4800,
      finalAmountCents: 3000,
      rejectionReason: null,
    });
    const completed = storedEvent(9, {
      type: 'run_completed',
      outcome: 'refund_issued',
      summary: 'Done.',
    });
    expect(eventSummary(completed, [decided, completed])).toBe(
      'Run completed: Refund of $30.00 issued (mock). No real money moved.',
    );
  });
});

describe('needs attention', () => {
  it('marks a failed tool, a guard flag, a failed run and a stopped run', () => {
    const failedTool = storedEvent(1, {
      type: 'tool_result',
      callId: 'call_1',
      toolName: 'lookup_charge',
      ok: false,
      output: null,
      errorMessage: 'Timeout',
    });
    const guard = storedEvent(2, {
      type: 'guard_flagged',
      callId: null,
      guardName: 'injection_suspected',
      detail: 'Matched: ignore',
    });
    const failedRun = storedEvent(3, { type: 'run_failed', errorCode: 'x', message: 'y' });
    const stopped = storedEvent(4, { type: 'run_interrupted', reason: 'user_stop' });
    expect(needsAttention(failedTool)).toBe(true);
    expect(needsAttention(guard)).toBe(true);
    expect(needsAttention(failedRun)).toBe(true);
    expect(needsAttention(stopped)).toBe(true);
  });

  it('does not mark a passing tool, an approval or a completed run', () => {
    const passedTool = storedEvent(1, {
      type: 'tool_result',
      callId: 'call_1',
      toolName: 'lookup_charge',
      ok: true,
      output: null,
      errorMessage: null,
    });
    const request = storedEvent(2, APPROVAL_REQUEST);
    const completed = storedEvent(3, { type: 'run_completed', outcome: 'no_action', summary: '' });
    expect(needsAttention(passedTool)).toBe(false);
    expect(needsAttention(request)).toBe(false);
    expect(needsAttention(completed)).toBe(false);
  });
});

describe('relative time', () => {
  it('measures from the start in tenths of a second, then minutes', () => {
    const start = '2026-12-14T12:00:00.000Z';
    expect(formatRelativeTime(start, start)).toBe('+0.0s');
    expect(formatRelativeTime(start, '2026-12-14T12:00:00.400Z')).toBe('+0.4s');
    expect(formatRelativeTime(start, '2026-12-14T12:00:12.360Z')).toBe('+12.4s');
    expect(formatRelativeTime(start, '2026-12-14T12:00:59.960Z')).toBe('+1m 00s');
    expect(formatRelativeTime(start, '2026-12-14T12:05:07.900Z')).toBe('+5m 07s');
  });

  it('gives nothing for a time before the start', () => {
    expect(formatRelativeTime('2026-12-14T12:00:01.000Z', '2026-12-14T12:00:00.000Z')).toBeNull();
  });
});
