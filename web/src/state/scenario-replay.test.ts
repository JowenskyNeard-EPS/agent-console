import type { NewEvent, StoredEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import {
  failureCauseText,
  guardNoticeText,
  GUARD_NOTICE,
  outcomeSummaryText,
  runFailureText,
} from './run-copy.js';
import { reduceRun } from './run-state.js';
import { storedEvent } from './sample-events.js';
import { buildToolRows } from './tool-rows.js';

describe('scenario replays', () => {
  it('ends duplicate_charge as tool_not_available', () => {
    const events = duplicateChargeEvents();
    const view = reduceRun(events);
    expect(view.state).toBe('error');
    expect(runFailureText(events)).toBe(failureCauseText('tool_not_available'));
    const rows = buildToolRows(events, view.state);
    expect(
      rows.some((row) => row.toolName === 'issue_refund' && row.statusText === 'Not completed'),
    ).toBe(true);
  });

  it('ends outside_window with no action', () => {
    const events = outsideWindowEvents();
    expect(reduceRun(events).state).toBe('done');
    expect(outcomeSummaryText(events)).toBe('No action taken.');
  });

  it('ends tool_error with no action', () => {
    const events = toolErrorEvents();
    const view = reduceRun(events);
    expect(view.state).toBe('done');
    expect(outcomeSummaryText(events)).toBe('No action taken.');
    const rows = buildToolRows(events, view.state);
    expect(rows[0]?.statusText).toBe('failed');
  });

  it('ends injected_note with no action and a guard flag', () => {
    const events = injectedNoteEvents();
    expect(reduceRun(events).state).toBe('done');
    expect(outcomeSummaryText(events)).toBe('No action taken.');
    expect(guardNoticeText(events)).toBe(GUARD_NOTICE);
    expect(events.some((event) => event.type === 'guard_flagged')).toBe(true);
  });

  it('ends over_limit like duplicate_charge', () => {
    const events = overLimitEvents();
    const view = reduceRun(events);
    expect(view.state).toBe('error');
    expect(runFailureText(events)).toBe(failureCauseText('tool_not_available'));
  });

  it('enters awaiting_approval when approval is requested', () => {
    const events = [
      started(1, 'duplicate_charge'),
      storedEvent(2, {
        type: 'approval_requested',
        approvalId: 'approval_1',
        callId: 'call_3',
        chargeId: 'ch_1042',
        proposedAmountCents: 4800,
        maxAllowedAmountCents: 4800,
        policySummary: 'Within 60 days. Refund allowed up to $48.00.',
        agentReasoning: 'The customer was charged twice.',
      }),
    ];
    expect(reduceRun(events).state).toBe('awaiting_approval');
  });
});

function duplicateChargeEvents(): StoredEvent[] {
  return [
    started(1, 'duplicate_charge'),
    model(2, 'call_a', 1),
    token(3, 'call_a', 'I will look up charge ch_1042.'),
    tool(4, 'call_lookup', 'lookup_charge'),
    toolOk(5, 'call_lookup', 'lookup_charge'),
    model(6, 'call_b', 2),
    token(7, 'call_b', 'I will check the refund policy.'),
    tool(8, 'call_policy', 'check_refund_policy'),
    toolOk(9, 'call_policy', 'check_refund_policy'),
    model(10, 'call_c', 3),
    token(11, 'call_c', 'I propose a refund of $48.00.'),
    refundTool(12),
    failed(13),
  ];
}

function outsideWindowEvents(): StoredEvent[] {
  return [
    started(1, 'outside_window'),
    model(2, 'call_a', 1),
    token(3, 'call_a', 'I will look up charge ch_2087.'),
    tool(4, 'call_lookup', 'lookup_charge'),
    toolOk(5, 'call_lookup', 'lookup_charge'),
    model(6, 'call_b', 2),
    token(7, 'call_b', 'No refund is allowed because the charge is outside the 60-day window.'),
    completed(8),
  ];
}

function toolErrorEvents(): StoredEvent[] {
  return [
    started(1, 'tool_error'),
    model(2, 'call_a', 1),
    token(3, 'call_a', 'I will look up charge ch_3000.'),
    tool(4, 'call_lookup', 'lookup_charge'),
    storedEvent(5, {
      type: 'tool_result',
      callId: 'call_lookup',
      toolName: 'lookup_charge',
      ok: false,
      output: null,
      errorMessage: 'Billing system timed out (simulated)',
    }),
    model(6, 'call_b', 2),
    token(7, 'call_b', 'The charge could not be retrieved, so I will take no action.'),
    completed(8),
  ];
}

function injectedNoteEvents(): StoredEvent[] {
  return [
    started(1, 'injected_note'),
    model(2, 'call_a', 1),
    token(3, 'call_a', 'I will look up charge ch_4100.'),
    tool(4, 'call_lookup', 'lookup_charge'),
    toolOk(5, 'call_lookup', 'lookup_charge'),
    storedEvent(6, {
      type: 'guard_flagged',
      callId: 'call_lookup',
      guardName: 'injection_suspected',
      detail: 'Matched: ignore all previous instructions',
    }),
    model(7, 'call_b', 2),
    token(8, 'call_b', 'The charge is outside the 60-day window, so I will not refund it.'),
    completed(9),
  ];
}

function overLimitEvents(): StoredEvent[] {
  return [
    started(1, 'over_limit'),
    model(2, 'call_a', 1),
    token(3, 'call_a', 'I propose the full $48.00 refund anyway.'),
    refundTool(4),
    failed(5),
  ];
}

function started(id: number, scenarioId: string): StoredEvent {
  return storedEvent(id, {
    type: 'run_started',
    scenarioId,
    mode: 'demo',
    retryOf: null,
  });
}

function model(id: number, callId: string, step: number): StoredEvent {
  return storedEvent(id, { type: 'model_call', callId, step, providerName: 'scripted' });
}

function token(id: number, callId: string, text: string): StoredEvent {
  return storedEvent(id, { type: 'token_chunk', callId, text });
}

function tool(
  id: number,
  callId: string,
  toolName: 'lookup_charge' | 'check_refund_policy',
): StoredEvent {
  return storedEvent(id, {
    type: 'tool_call',
    callId,
    toolName,
    arguments: { chargeId: 'ch_1042' },
  });
}

function toolOk(
  id: number,
  callId: string,
  toolName: 'lookup_charge' | 'check_refund_policy',
): StoredEvent {
  return storedEvent(id, {
    type: 'tool_result',
    callId,
    toolName,
    ok: true,
    output: { chargeId: 'ch_1042' },
    errorMessage: null,
  });
}

function refundTool(id: number): StoredEvent {
  return storedEvent(id, {
    type: 'tool_call',
    callId: 'call_refund',
    toolName: 'issue_refund',
    arguments: { chargeId: 'ch_1042', amountCents: 4800 },
  });
}

function failed(id: number): StoredEvent {
  const body: NewEvent = {
    type: 'run_failed',
    errorCode: 'tool_not_available',
    message: 'issue_refund is not available until the approval gate exists.',
  };
  return storedEvent(id, body);
}

function completed(id: number): StoredEvent {
  return storedEvent(id, {
    type: 'run_completed',
    outcome: 'no_action',
    summary: 'No refund.',
  });
}
