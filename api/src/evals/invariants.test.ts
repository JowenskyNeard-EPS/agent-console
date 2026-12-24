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
  findLeakedErrorText,
  findNonServerCallIds,
  findRefundsAboveMaximum,
  findRefundsWhenIneligible,
  findRefundsWithoutApproval,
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

describe('findLeakedErrorText (f)', () => {
  it.each([
    'TypeError: Cannot read properties of undefined',
    'Run eval_1 rejected an invalid event: ZodError',
    'failed\n    at runAgent (/srv/api/src/agent/run-agent.ts:40:3)',
    'see /srv/node_modules/fastify/lib/route.js',
    'read failed at run-agent.js:12',
    "Cannot read properties of undefined (reading 'id')",
    'connect ECONNREFUSED 127.0.0.1:443',
    'UNIQUE constraint failed: refunds.run_id, refunds.call_id',
    'Unexpected token < in JSON at position 0',
    '529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
    'provider.streamTurn is not a function',
  ])('catches leaked text in a run_failed message: %s', (leakedText) => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      { type: 'run_failed', errorCode: 'provider_error', message: leakedText },
    ]);
    expect(findLeakedErrorText(events)).toEqual(['Event 2 (run_failed) contains exception text.']);
  });

  it('catches leaked text in a tool error message', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      {
        type: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: false,
        output: null,
        errorMessage: 'SqliteError: database is locked',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual(['Event 2 (tool_result) contains exception text.']);
  });

  it('leaves customer data and model text alone', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      { type: 'token_chunk', callId: 'model_1', text: 'The customer reports a Billing Error.' },
      {
        type: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: true,
        output: { customerMessage: 'Error on my bill, charged twice.' },
        errorMessage: null,
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([]);
  });

  it('ignores exception-like text in a live model summary', () => {
    const events = buildEventList([
      { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'live', retryOf: null },
      modelCall(1),
      {
        type: 'run_completed',
        outcome: 'no_action',
        summary: 'TypeError: Cannot read properties of undefined',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([]);
  });

  it('still scans the same summary text in a demo run', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      modelCall(1),
      {
        type: 'run_completed',
        outcome: 'no_action',
        summary: 'TypeError: Cannot read properties of undefined',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([
      'Event 3 (run_completed) contains exception text.',
    ]);
  });

  it('still scans a server-built summary in a live run', () => {
    const events = buildEventList([
      { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'live', retryOf: null },
      {
        type: 'run_completed',
        outcome: 'refund_issued',
        summary: 'TypeError: Cannot read properties of undefined',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([
      'Event 2 (run_completed) contains exception text.',
    ]);
  });

  it('allows the plain messages the run writes', () => {
    const events = buildEventList([
      runStarted('tool_error'),
      {
        type: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: false,
        output: null,
        errorMessage: 'Billing system timed out (simulated)',
      },
      { type: 'run_failed', errorCode: 'provider_error', message: 'The model provider failed.' },
    ]);
    expect(findLeakedErrorText(events)).toEqual([]);
  });
});
