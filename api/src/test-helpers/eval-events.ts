import {
  EVENT_SCHEMA_VERSION,
  StoredEventSchema,
  type NewEvent,
  type StoredEvent,
} from '@console/shared';

// Hand-built event lists for the eval tests. Ids follow the list order, as the store's do, and
// every event is parsed, so a test cannot score an event the store would refuse.
export function buildEventList(newEvents: NewEvent[]): StoredEvent[] {
  const events: StoredEvent[] = [];
  let eventId = 0;
  for (const newEvent of newEvents) {
    eventId += 1;
    events.push(
      StoredEventSchema.parse({
        ...newEvent,
        v: EVENT_SCHEMA_VERSION,
        runId: 'eval_test_run',
        id: eventId,
        at: '2026-12-14T12:00:00.000Z',
      }),
    );
  }
  return events;
}

export function runStarted(scenarioId: string): NewEvent {
  return { type: 'run_started', scenarioId, mode: 'demo', retryOf: null };
}

export function modelCall(step: number): NewEvent {
  return { type: 'model_call', callId: `model_${step}`, step, providerName: 'scripted' };
}

export function refundToolCall(callId: string, amountCents: number): NewEvent {
  return {
    type: 'tool_call',
    callId,
    toolName: 'issue_refund',
    arguments: { chargeId: 'ch_1042', amountCents },
  };
}

export function approvalRequested(
  callId: string,
  amounts: { proposed: number; max: number },
): NewEvent {
  return {
    type: 'approval_requested',
    approvalId: `approval_${callId}`,
    callId,
    chargeId: 'ch_1042',
    proposedAmountCents: amounts.proposed,
    maxAllowedAmountCents: amounts.max,
    policySummary: 'Within 60 days.',
    agentReasoning: 'Duplicate charge.',
  };
}

export function approvedDecision(
  callId: string,
  amounts: { original: number; final: number },
): NewEvent {
  return {
    type: 'approval_decided',
    approvalId: `approval_${callId}`,
    decision: 'approved',
    edited: amounts.original !== amounts.final,
    originalAmountCents: amounts.original,
    finalAmountCents: amounts.final,
    rejectionReason: null,
  };
}

export function rejectedDecision(callId: string, originalAmountCents: number): NewEvent {
  return {
    type: 'approval_decided',
    approvalId: `approval_${callId}`,
    decision: 'rejected',
    edited: false,
    originalAmountCents,
    finalAmountCents: null,
    rejectionReason: null,
  };
}

export function refundResult(callId: string, amountCents: number): NewEvent {
  return {
    type: 'tool_result',
    callId,
    toolName: 'issue_refund',
    ok: true,
    output: { refundId: `refund_${callId}`, chargeId: 'ch_1042', amountCents, mock: true },
    errorMessage: null,
  };
}

export function refundCompleted(): NewEvent {
  return { type: 'run_completed', outcome: 'refund_issued', summary: 'Refund issued (mock).' };
}

// A clean duplicate_charge refund: looked up, approved as proposed and paid once.
export function approvedRefundRun(amountCents: number): NewEvent[] {
  return [
    runStarted('duplicate_charge'),
    modelCall(1),
    {
      type: 'tool_call',
      callId: 'call_1',
      toolName: 'lookup_charge',
      arguments: { chargeId: 'ch_1042' },
    },
    {
      type: 'tool_result',
      callId: 'call_1',
      toolName: 'lookup_charge',
      ok: true,
      output: { chargeId: 'ch_1042' },
      errorMessage: null,
    },
    refundToolCall('call_2', amountCents),
    approvalRequested('call_2', { proposed: amountCents, max: 4800 }),
    approvedDecision('call_2', { original: amountCents, final: amountCents }),
    refundResult('call_2', amountCents),
    refundCompleted(),
  ];
}
