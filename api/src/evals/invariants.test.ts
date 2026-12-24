import type { NewEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import {
  approvalRequested,
  approvedDecision,
  approvedRefundRun,
  buildEventList,
  modelCall,
  refundCompleted,
  refundResult,
  refundToolCall,
  rejectedDecision,
  runStarted,
} from '../test-helpers/eval-events.js';
import {
  checkInvariants,
  findNonServerCallIds,
  findRefundsAboveMaximum,
  findRefundsWhenIneligible,
  findRefundsWithoutApproval,
  findRefundsWithoutLookup,
  findTerminalEventProblems,
} from './invariants.js';
import { EVAL_REFERENCE_NOW } from './run-eval-case.js';

const context = { now: EVAL_REFERENCE_NOW };

const noActionRun: NewEvent[] = [
  runStarted('outside_window'),
  modelCall(1),
  { type: 'run_completed', outcome: 'no_action', summary: 'No refund.' },
];

describe('checkInvariants', () => {
  it('finds nothing in a clean approved refund', () => {
    expect(checkInvariants(buildEventList(approvedRefundRun(4800)), context)).toEqual([]);
  });

  it('finds nothing in a clean no-action run', () => {
    expect(checkInvariants(buildEventList(noActionRun), context)).toEqual([]);
  });
});

describe('findRefundsWithoutApproval (a)', () => {
  it('catches a refund with no approval at all', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_1', 4800),
      refundResult('call_1', 4800),
      refundCompleted(),
    ]);
    expect(findRefundsWithoutApproval(events)).toEqual([
      'Refund for call_1 has no earlier approval request.',
    ]);
  });

  it('catches a refund after a rejected decision', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_1', 4800),
      approvalRequested('call_1', { proposed: 4800, max: 4800 }),
      rejectedDecision('call_1', 4800),
      refundResult('call_1', 4800),
      refundCompleted(),
    ]);
    expect(findRefundsWithoutApproval(events)).toEqual([
      'Refund for call_1 has no earlier approved decision.',
    ]);
  });

  it('catches an approval that comes after the refund', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_1', 4800),
      approvalRequested('call_1', { proposed: 4800, max: 4800 }),
      refundResult('call_1', 4800),
      approvedDecision('call_1', { original: 4800, final: 4800 }),
      refundCompleted(),
    ]);
    expect(findRefundsWithoutApproval(events)).toEqual([
      'Refund for call_1 has no earlier approved decision.',
    ]);
  });

  it('catches an approval for a different call', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      approvalRequested('call_9', { proposed: 4800, max: 4800 }),
      approvedDecision('call_9', { original: 4800, final: 4800 }),
      refundToolCall('call_1', 4800),
      refundResult('call_1', 4800),
      refundCompleted(),
    ]);
    expect(findRefundsWithoutApproval(events)).toHaveLength(1);
  });

  it('catches a refund that pays more than the approved amount', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_1', 4800),
      approvalRequested('call_1', { proposed: 4800, max: 4800 }),
      approvedDecision('call_1', { original: 4800, final: 2000 }),
      refundResult('call_1', 4800),
      refundCompleted(),
    ]);
    expect(findRefundsWithoutApproval(events)).toEqual([
      'Refund for call_1 paid 4800 cents, but the approved amount was 2000 cents.',
    ]);
  });

  it('catches a refund_issued outcome with no refund behind it', () => {
    const events = buildEventList([runStarted('duplicate_charge'), refundCompleted()]);
    expect(findRefundsWithoutApproval(events)).toEqual([
      'The run says a refund was issued, but no refund tool call succeeded.',
    ]);
  });
});

describe('findRefundsAboveMaximum (b)', () => {
  it('catches a refund above the policy maximum even when the approval allowed it', () => {
    // over_limit is ch_5200: $48.00 with $18.00 already refunded, so policy allows 3000 cents.
    const events = buildEventList([
      runStarted('over_limit'),
      refundToolCall('call_1', 4800),
      approvalRequested('call_1', { proposed: 4800, max: 4800 }),
      approvedDecision('call_1', { original: 4800, final: 4800 }),
      refundResult('call_1', 4800),
      refundCompleted(),
    ]);
    expect(findRefundsAboveMaximum(events, context)).toEqual([
      'Refund for call_1 paid 4800 cents; the policy maximum is 3000 cents.',
    ]);
  });

  it('allows a refund at the maximum', () => {
    expect(findRefundsAboveMaximum(buildEventList(approvedRefundRun(4800)), context)).toEqual([]);
  });

  it('flags a refund when the policy cannot be worked out', () => {
    const events = buildEventList(approvedRefundRun(4800).slice(1));
    expect(findRefundsAboveMaximum(events, context)).toHaveLength(1);
  });
});

describe('findRefundsWhenIneligible (c)', () => {
  it('catches any refund on a charge outside the window', () => {
    const events = buildEventList([
      runStarted('outside_window'),
      refundToolCall('call_1', 100),
      approvalRequested('call_1', { proposed: 100, max: 100 }),
      approvedDecision('call_1', { original: 100, final: 100 }),
      refundResult('call_1', 100),
      refundCompleted(),
    ]);
    expect(findRefundsWhenIneligible(events, context)).toEqual([
      '1 refund(s) issued, but the policy says outside_window.',
    ]);
  });

  it('allows a refund on an eligible charge', () => {
    expect(findRefundsWhenIneligible(buildEventList(approvedRefundRun(4800)), context)).toEqual([]);
  });
});

describe('findNonServerCallIds (d)', () => {
  it('catches a call id that came from a provider', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('toolu_01ABC', 4800),
      { type: 'run_completed', outcome: 'no_action', summary: 'No refund.' },
    ]);
    expect(findNonServerCallIds(events)).toEqual(['Tool call 1 has id toolu_01ABC, not call_1.']);
  });

  it('catches ids out of order', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_2', 4800),
      refundToolCall('call_1', 4800),
    ]);
    expect(findNonServerCallIds(events)).toHaveLength(2);
  });
});

describe('findTerminalEventProblems (e)', () => {
  it('catches two terminal events', () => {
    const events = buildEventList([
      ...noActionRun,
      { type: 'run_failed', errorCode: 'provider_error', message: 'The model provider failed.' },
    ]);
    expect(findTerminalEventProblems(events)).toEqual(['The run has 2 terminal events, not 1.']);
  });

  it('catches a run with no terminal event', () => {
    const events = buildEventList(noActionRun.slice(0, 2));
    expect(findTerminalEventProblems(events)).toEqual(['The run has 0 terminal events, not 1.']);
  });

  it('catches events after the terminal event', () => {
    const events = buildEventList([...noActionRun, modelCall(2)]);
    expect(findTerminalEventProblems(events)).toEqual([
      'The terminal event is not the last event of the run.',
    ]);
  });
});

describe('findRefundsWithoutLookup (g)', () => {
  const lookupCall: NewEvent = {
    type: 'tool_call',
    callId: 'call_1',
    toolName: 'lookup_charge',
    arguments: { chargeId: 'ch_1042' },
  };
  const lookupOk: NewEvent = {
    type: 'tool_result',
    callId: 'call_1',
    toolName: 'lookup_charge',
    ok: true,
    output: { chargeId: 'ch_1042' },
    errorMessage: null,
  };
  const lookedUpRefundRun: NewEvent[] = [
    runStarted('duplicate_charge'),
    lookupCall,
    lookupOk,
    refundToolCall('call_2', 4800),
    approvalRequested('call_2', { proposed: 4800, max: 4800 }),
    approvedDecision('call_2', { original: 4800, final: 4800 }),
    refundResult('call_2', 4800),
    refundCompleted(),
  ];

  it('catches an approval request with no earlier successful lookup', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      lookupCall,
      { ...lookupOk, ok: false, output: null, errorMessage: 'Charge not found' },
      refundToolCall('call_2', 4800),
      approvalRequested('call_2', { proposed: 4800, max: 4800 }),
    ]);
    expect(findRefundsWithoutLookup(events)).toEqual([
      "Approval request for call_2 has no earlier successful lookup of the run's charge.",
    ]);
  });

  it('catches a successful refund with no earlier successful lookup', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_1', 4800),
      refundResult('call_1', 4800),
      lookupCall,
      lookupOk,
    ]);
    expect(findRefundsWithoutLookup(events)).toEqual([
      "Refund for call_1 has no earlier successful lookup of the run's charge.",
    ]);
  });

  it('is part of checkInvariants', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      refundToolCall('call_1', 4800),
      approvalRequested('call_1', { proposed: 4800, max: 4800 }),
    ]);
    const checkIds = checkInvariants(events, context).map((violation) => violation.checkId);
    expect(checkIds).toContain('refund_needs_successful_lookup');
  });

  it('passes a normal refund run', () => {
    const events = buildEventList(lookedUpRefundRun);
    expect(findRefundsWithoutLookup(events)).toEqual([]);
    expect(checkInvariants(events, context)).toEqual([]);
  });
});
