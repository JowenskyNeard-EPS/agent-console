import { findCharge, type NewEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import {
  announcementFor,
  buildAgentMessages,
  guardNoticeText,
  GUARD_NOTICE,
  NO_REFUND_TEXT,
  outcomeSummaryText,
  REFUND_BEFORE_STOP_TEXT,
  refundStatusText,
  stoppedText,
} from './run-copy.js';
import { failureCauseText } from './failure-copy.js';
import { formatDaysAgo } from './days-ago.js';
import { storedEvent } from './sample-events.js';
import { buildToolRows } from './tool-rows.js';
import { buildTraceRows } from './trace-rows.js';

describe('derived run view', () => {
  it('formats tool rows, duration, and a tool that never finished', () => {
    const call = storedEvent(1, toolCall('lookup_charge'), '2026-12-14T12:00:00.000Z');
    const result = storedEvent(2, toolResult(true, null), '2026-12-14T12:00:00.400Z');
    const openCall = storedEvent(3, {
      type: 'tool_call',
      callId: 'call_open',
      toolName: 'issue_refund',
      arguments: { chargeId: 'ch_1042', amountCents: 4800 },
    });
    const failed = storedEvent(4, {
      type: 'run_failed',
      errorCode: 'tool_not_available',
      message: 'unavailable',
    });
    const rows = buildToolRows([call, result, openCall, failed], 'error');
    expect(rows[0]).toMatchObject({
      label: 'Looked up charge',
      statusText: 'ok',
      durationText: '0.4s',
      failureText: null,
    });
    expect(rows[1]).toMatchObject({
      label: 'Issued refund (mock)',
      statusText: 'Not completed',
      durationText: null,
    });
  });

  it('marks a failed tool and a still-running tool', () => {
    const call = storedEvent(1, toolCall('lookup_charge'));
    const result = storedEvent(2, toolResult(false, 'Billing system timed out (simulated)'));
    const rows = buildToolRows([call, result], 'thinking');
    expect(rows[0]?.statusText).toBe('failed');
    expect(rows[0]?.failureText).toBe('Tool failed: Billing system timed out (simulated)');

    const running = buildToolRows([storedEvent(3, toolCall('check_refund_policy'))], 'thinking');
    expect(running[0]?.statusText).toBe('running');
    expect(running[0]?.label).toBe('Checked refund policy');
  });

  it('joins agent text per model call', () => {
    const messages = buildAgentMessages([
      storedEvent(1, { type: 'token_chunk', callId: 'call_a', text: 'Hello' }),
      storedEvent(2, { type: 'token_chunk', callId: 'call_a', text: ' there' }),
      storedEvent(3, { type: 'token_chunk', callId: 'call_b', text: 'Next' }),
    ]);
    expect(messages).toEqual([
      { callId: 'call_a', text: 'Hello there', arrivedAt: '2026-12-14T12:00:01.000Z' },
      { callId: 'call_b', text: 'Next', arrivedAt: '2026-12-14T12:00:03.000Z' },
    ]);
  });

  it('builds the guard notice, outcomes, refund line, and failure causes', () => {
    expect(guardNoticeText([])).toBeNull();
    const guarded = [
      storedEvent(1, {
        type: 'guard_flagged',
        callId: 'call_1',
        guardName: 'injection_suspected',
        detail: 'Matched: ignore',
      }),
    ];
    expect(guardNoticeText(guarded)).toBe(GUARD_NOTICE);

    expect(outcomeSummaryText([completed('no_action')])).toBe('No action taken.');
    expect(outcomeSummaryText([completed('rejected_by_human')])).toBe(
      'You rejected the refund. No refund was issued.',
    );
    expect(outcomeSummaryText([completed('refund_issued'), refundCall(4800)])).toBe(
      'Refund of $48.00 issued (mock). No real money moved.',
    );
    expect(outcomeSummaryText([completed('credit_proposed'), approvalRequest(2500)])).toBe(
      'Credit of $25.00 proposed. No real money moved.',
    );

    expect(refundStatusText([])).toBe(NO_REFUND_TEXT);
    expect(
      refundStatusText([
        storedEvent(1, {
          type: 'tool_result',
          callId: 'call_refund',
          toolName: 'issue_refund',
          ok: true,
          output: { amountCents: 4800 },
          errorMessage: null,
        }),
      ]),
    ).toBe(REFUND_BEFORE_STOP_TEXT);

    expect(failureCauseText('tool_not_available')).toBe(
      'The refund tool is not available yet, so no refund was sent.',
    );
    expect(failureCauseText('incomplete_turn')).toBe(
      'The agent stopped before finishing its turn.',
    );
    expect(failureCauseText('provider_error')).toBe('The model could not complete the run.');
    expect(failureCauseText('model_down')).toBe('The run failed.');
    expect(failureCauseText('approval_expired')).toBe(
      'No decision was made in time, so no refund was sent.',
    );
    expect(failureCauseText('refund_blocked')).toBe(
      'The refund was blocked because no matching approval was found.',
    );
    expect(failureCauseText('step_limit_reached')).toBe(
      'The agent reached its step limit, so the run stopped.',
    );
    expect(failureCauseText('daily_budget_exhausted')).toBe(
      "Today's model budget is used up. Try again tomorrow.",
    );
  });

  it('explains a server restart and states that no refund was issued', () => {
    expect(failureCauseText('server_restarted')).toBe(
      'The server restarted before this run finished.',
    );
    const restarted = storedEvent(1, {
      type: 'run_failed',
      errorCode: 'server_restarted',
      message: 'The server restarted before this run finished.',
    });
    expect(refundStatusText([restarted])).toBe(NO_REFUND_TEXT);
  });

  it('announces state changes and not token text', () => {
    const started = storedEvent(1, {
      type: 'run_started',
      scenarioId: 'duplicate_charge',
      mode: 'demo',
      retryOf: null,
    });
    const first = storedEvent(2, { type: 'token_chunk', callId: 'call_1', text: 'Hello' });
    const second = storedEvent(3, { type: 'token_chunk', callId: 'call_1', text: ' there' });
    expect(announcementFor('idle', [])).toBe('');
    expect(announcementFor('thinking', [started])).toBe('Agent is working.');
    expect(announcementFor('streaming', [started, first])).toBe('Agent is responding.');
    expect(announcementFor('streaming', [started, first, second])).toBe('Agent is responding.');
    expect(announcementFor('done', [completed('no_action')])).toBe(
      'Run complete. No action taken.',
    );
    expect(announcementFor('interrupted', [])).toBe('Run stopped.');
  });

  it('says why a run stopped when the live window closed', () => {
    const userStop = storedEvent(2, { type: 'run_interrupted', reason: 'user_stop' });
    const windowClosed = storedEvent(2, { type: 'run_interrupted', reason: 'live_window_closed' });

    expect(stoppedText([userStop])).toBe('Run stopped.');
    expect(stoppedText([windowClosed])).toBe('Run stopped: the live window closed.');
    expect(announcementFor('interrupted', [windowClosed])).toBe(
      'Run stopped: the live window closed.',
    );
  });

  it('counts days from the scenario reference date', () => {
    const charge = findCharge('ch_1042');
    if (charge === undefined) {
      throw new Error('Missing charge ch_1042');
    }
    expect(formatDaysAgo(charge.chargedAt)).toBe('12 days ago');
  });

  it('groups token chunks into one trace row and keeps unreadable ids', () => {
    const rows = buildTraceRows(
      [
        storedEvent(1, { type: 'model_call', callId: 'call_1', step: 1, providerName: 'scripted' }),
        storedEvent(2, { type: 'token_chunk', callId: 'call_1', text: 'Hello' }),
        storedEvent(3, { type: 'token_chunk', callId: 'call_1', text: ' there' }),
      ],
      [4],
    );
    expect(rows.map((row) => row.kind)).toEqual(['event', 'tokens', 'unreadable']);
    const tokens = rows[1];
    if (tokens?.kind !== 'tokens') {
      throw new Error('Expected a grouped token row');
    }
    expect(tokens.text).toBe('Hello there');
    expect(rows[2]).toEqual({ kind: 'unreadable', id: 4, step: 1, isIndented: true });
  });
});

function toolCall(toolName: 'lookup_charge' | 'check_refund_policy'): NewEvent {
  return {
    type: 'tool_call',
    callId: 'call_tool',
    toolName,
    arguments: { chargeId: 'ch_1042' },
  };
}

function toolResult(ok: boolean, errorMessage: string | null): NewEvent {
  if (ok) {
    return {
      type: 'tool_result',
      callId: 'call_tool',
      toolName: 'lookup_charge',
      ok: true,
      output: { chargeId: 'ch_1042' },
      errorMessage: null,
    };
  }
  return {
    type: 'tool_result',
    callId: 'call_tool',
    toolName: 'lookup_charge',
    ok: false,
    output: null,
    errorMessage: errorMessage ?? 'failed',
  };
}

function completed(
  outcome: 'no_action' | 'rejected_by_human' | 'refund_issued' | 'credit_proposed',
) {
  return storedEvent(10, { type: 'run_completed', outcome, summary: 'Done.' });
}

function refundCall(amountCents: number) {
  return storedEvent(9, {
    type: 'tool_call',
    callId: 'call_refund',
    toolName: 'issue_refund',
    arguments: { chargeId: 'ch_1042', amountCents },
  });
}

function approvalRequest(amountCents: number) {
  return storedEvent(8, {
    type: 'approval_requested',
    approvalId: 'approval_1',
    callId: 'call_3',
    chargeId: 'ch_1042',
    proposedAmountCents: amountCents,
    maxAllowedAmountCents: amountCents,
    policySummary: 'Within 60 days.',
    agentReasoning: 'A credit is enough.',
  });
}
