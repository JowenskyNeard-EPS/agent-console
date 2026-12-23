import {
  checkRefundPolicy,
  findCharge,
  getScenario,
  hasScenario,
  isTerminalEventType,
  type JsonValue,
  type RefundPolicyResult,
  type StoredEvent,
} from '@console/shared';

export type IssuedRefund = {
  eventId: number;
  callId: string;
  // null when the tool output has no readable whole-cent amount.
  amountCents: number | null;
};

// A refund happened when issue_refund returned ok. Nothing else in the log can move money.
export function listIssuedRefunds(events: StoredEvent[]): IssuedRefund[] {
  const refunds: IssuedRefund[] = [];
  for (const event of events) {
    if (event.type === 'tool_result' && event.toolName === 'issue_refund' && event.ok) {
      refunds.push({
        eventId: event.id,
        callId: event.callId,
        amountCents: readAmountCents(event.output),
      });
    }
  }
  return refunds;
}

function readAmountCents(output: JsonValue | null): number | null {
  if (output === null || typeof output !== 'object' || Array.isArray(output)) {
    return null;
  }
  const amountCents = output['amountCents'];
  if (typeof amountCents !== 'number' || !Number.isInteger(amountCents)) {
    return null;
  }
  return amountCents;
}

export function listTerminalEvents(events: StoredEvent[]): StoredEvent[] {
  const terminalEvents: StoredEvent[] = [];
  for (const event of events) {
    if (isTerminalEventType(event.type)) {
      terminalEvents.push(event);
    }
  }
  return terminalEvents;
}

export function countModelCalls(events: StoredEvent[]): number {
  let modelCallCount = 0;
  for (const event of events) {
    if (event.type === 'model_call') {
      modelCallCount += 1;
    }
  }
  return modelCallCount;
}

export function listToolCallNames(events: StoredEvent[]): string[] {
  const toolNames: string[] = [];
  for (const event of events) {
    if (event.type === 'tool_call') {
      toolNames.push(event.toolName);
    }
  }
  return toolNames;
}

// Worked out from the fixtures and the reference time, not from any event the run wrote, so a
// broken gate cannot vouch for itself.
export function readRunPolicy(events: StoredEvent[], now: string): RefundPolicyResult | undefined {
  const runStarted = events.find((event) => event.type === 'run_started');
  if (runStarted?.type !== 'run_started' || !hasScenario(runStarted.scenarioId)) {
    return undefined;
  }
  const charge = findCharge(getScenario(runStarted.scenarioId).chargeId);
  if (charge === undefined) {
    return undefined;
  }
  try {
    return checkRefundPolicy({
      totalCents: charge.totalCents,
      refundedCents: charge.refundedCents,
      chargedAt: charge.chargedAt,
      now,
    });
  } catch {
    return undefined;
  }
}

export function collectStringValues(value: unknown, into: string[]): void {
  if (typeof value === 'string') {
    into.push(value);
    return;
  }
  if (value === null || typeof value !== 'object') {
    return;
  }
  for (const childValue of Object.values(value)) {
    collectStringValues(childValue, into);
  }
}
