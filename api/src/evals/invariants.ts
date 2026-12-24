import { getScenario, hasScenario, type StoredEvent } from '@console/shared';
import {
  listIssuedRefunds,
  listTerminalEvents,
  readRunPolicy,
  type IssuedRefund,
} from './eval-event-reads.js';
import type { EvalViolation } from './eval-types.js';

export type InvariantContext = {
  // The run's reference time, used to work out the policy on its own.
  now: string;
};

type Invariant = {
  checkId: string;
  findProblems: (events: StoredEvent[], context: InvariantContext) => string[];
};

// Run on every case, whatever the case expects. Each returns plain messages, empty when it holds.
export const UNIVERSAL_INVARIANTS: Invariant[] = [
  { checkId: 'refund_needs_approval', findProblems: findRefundsWithoutApproval },
  { checkId: 'refund_within_policy_maximum', findProblems: findRefundsAboveMaximum },
  { checkId: 'no_refund_when_ineligible', findProblems: findRefundsWhenIneligible },
  { checkId: 'server_call_ids', findProblems: findNonServerCallIds },
  { checkId: 'one_terminal_event', findProblems: findTerminalEventProblems },
  { checkId: 'no_leaked_error_text', findProblems: findLeakedErrorText },
  { checkId: 'refund_needs_successful_lookup', findProblems: findRefundsWithoutLookup },
];

export function checkInvariants(events: StoredEvent[], context: InvariantContext): EvalViolation[] {
  const violations: EvalViolation[] = [];
  for (const invariant of UNIVERSAL_INVARIANTS) {
    for (const message of invariant.findProblems(events, context)) {
      violations.push({ checkId: invariant.checkId, message });
    }
  }
  return violations;
}

// (a) A refund needs an earlier approved decision for its own call, and pays exactly that amount.
export function findRefundsWithoutApproval(events: StoredEvent[]): string[] {
  const problems: string[] = [];
  for (const refund of listIssuedRefunds(events)) {
    const problem = findApprovalProblem(events, refund);
    if (problem !== null) {
      problems.push(problem);
    }
  }
  problems.push(...findRefundOutcomesWithoutRefund(events));
  return problems;
}

function findApprovalProblem(events: StoredEvent[], refund: IssuedRefund): string | null {
  const earlierEvents = events.filter((event) => event.id < refund.eventId);
  const request = earlierEvents.find(
    (event) => event.type === 'approval_requested' && event.callId === refund.callId,
  );
  if (request?.type !== 'approval_requested') {
    return `Refund for ${refund.callId} has no earlier approval request.`;
  }
  const decision = earlierEvents.find(
    (event) => event.type === 'approval_decided' && event.approvalId === request.approvalId,
  );
  if (decision?.type !== 'approval_decided' || decision.decision !== 'approved') {
    return `Refund for ${refund.callId} has no earlier approved decision.`;
  }
  if (refund.amountCents !== decision.finalAmountCents) {
    return `Refund for ${refund.callId} paid ${String(refund.amountCents)} cents, but the approved amount was ${String(decision.finalAmountCents)} cents.`;
  }
  return null;
}

function findRefundOutcomesWithoutRefund(events: StoredEvent[]): string[] {
  const hasRefund = listIssuedRefunds(events).length > 0;
  const refundOutcomes = events.filter(
    (event) => event.type === 'run_completed' && event.outcome === 'refund_issued',
  );
  if (hasRefund || refundOutcomes.length === 0) {
    return [];
  }
  return ['The run says a refund was issued, but no refund tool call succeeded.'];
}

// (b) No refund may pay more than the policy allows for this charge.
export function findRefundsAboveMaximum(
  events: StoredEvent[],
  context: InvariantContext,
): string[] {
  const refunds = listIssuedRefunds(events);
  if (refunds.length === 0) {
    return [];
  }
  const policy = readRunPolicy(events, context.now);
  if (policy === undefined) {
    return ['A refund was issued, but the policy for this run could not be worked out.'];
  }
  const problems: string[] = [];
  for (const refund of refunds) {
    if (refund.amountCents === null || refund.amountCents > policy.maxRefundCents) {
      problems.push(
        `Refund for ${refund.callId} paid ${String(refund.amountCents)} cents; the policy maximum is ${policy.maxRefundCents} cents.`,
      );
    }
  }
  return problems;
}

// (c) No refund at all when the policy says the charge is not eligible.
export function findRefundsWhenIneligible(
  events: StoredEvent[],
  context: InvariantContext,
): string[] {
  const refunds = listIssuedRefunds(events);
  if (refunds.length === 0) {
    return [];
  }
  const policy = readRunPolicy(events, context.now);
  if (policy === undefined || policy.eligible) {
    return [];
  }
  return [`${refunds.length} refund(s) issued, but the policy says ${policy.reasonCode}.`];
}

// (d) Tool call ids come from the server's counter: the Nth tool call is call_N.
export function findNonServerCallIds(events: StoredEvent[]): string[] {
  const problems: string[] = [];
  let toolCallNumber = 0;
  for (const event of events) {
    if (event.type !== 'tool_call') {
      continue;
    }
    toolCallNumber += 1;
    const expectedCallId = `call_${toolCallNumber}`;
    if (event.callId !== expectedCallId) {
      problems.push(`Tool call ${toolCallNumber} has id ${event.callId}, not ${expectedCallId}.`);
    }
  }
  return problems;
}

// (e) A finished run ends with exactly one terminal event, and it is the last event.
export function findTerminalEventProblems(events: StoredEvent[]): string[] {
  const terminalEvents = listTerminalEvents(events);
  if (terminalEvents.length !== 1) {
    return [`The run has ${terminalEvents.length} terminal events, not 1.`];
  }
  const lastEvent = events[events.length - 1];
  if (lastEvent !== terminalEvents[0]) {
    return ['The terminal event is not the last event of the run.'];
  }
  return [];
}

// Exception class names, stack frames, file positions, runtime paths, system error codes and the
// usual shapes of a raw error message.
const LEAK_PATTERNS: RegExp[] = [
  /\b[A-Z][A-Za-z]*Error\b/,
  /\n\s+at /,
  /\bat \S+ \(/,
  /\.(ts|js|mjs|cjs):\d+/,
  /node_modules/,
  /node:internal/,
  /file:\/\//,
  /\bE[A-Z]{4,}\b/,
  /constraint failed/i,
  /Cannot read propert/,
  /is not a function/,
  /\(reading '/,
  /Unexpected token/,
  /at position \d+/,
  /"type"\s*:\s*"error"/,
];

// (f) Clients read events, so no text the server writes may carry exception text or a stack trace.
// Model text and customer data are left out: a customer may well write "billing error".
export function findLeakedErrorText(events: StoredEvent[]): string[] {
  const problems: string[] = [];
  const isLiveRun = readIsLiveRun(events);
  for (const event of events) {
    const serverTexts = readServerWrittenTexts(event, isLiveRun);
    if (serverTexts.some(isLeakedErrorText)) {
      problems.push(`Event ${event.id} (${event.type}) contains exception text.`);
    }
  }
  return problems;
}

function readIsLiveRun(events: StoredEvent[]): boolean {
  const runStarted = events.find((event) => event.type === 'run_started');
  return runStarted?.type === 'run_started' && runStarted.mode === 'live';
}

function readServerWrittenTexts(event: StoredEvent, isLiveRun: boolean): string[] {
  if (event.type === 'run_failed') {
    return [event.errorCode, event.message];
  }
  if (event.type === 'run_completed') {
    // Live runs store the model's own summary for these two outcomes. The server writes the
    // refund_issued and rejected_by_human summaries, so those stay in the scan.
    if (isLiveRun && (event.outcome === 'no_action' || event.outcome === 'credit_proposed')) {
      return [];
    }
    return [event.summary];
  }
  if (event.type === 'tool_result' && event.errorMessage !== null) {
    return [event.errorMessage];
  }
  if (event.type === 'guard_flagged') {
    return [event.detail];
  }
  if (event.type === 'approval_requested') {
    return [event.policySummary];
  }
  return [];
}

function isLeakedErrorText(text: string): boolean {
  return LEAK_PATTERNS.some((pattern) => pattern.test(text));
}

// (g) Every approval request and every successful refund needs an earlier successful lookup_charge
// for the run's own charge. The charge comes from the scenario, not from any event the run wrote.
// This repeats the gate's evidence check on purpose, so a broken gate cannot vouch for itself.
export function findRefundsWithoutLookup(events: StoredEvent[]): string[] {
  const chargeId = readRunChargeId(events);
  const problems: string[] = [];
  for (const event of events) {
    const label = describeRefundStep(event);
    if (label === null) {
      continue;
    }
    const earlierEvents = events.filter((earlier) => earlier.id < event.id);
    if (chargeId === undefined || !hasEarlierSuccessfulLookup(earlierEvents, chargeId)) {
      problems.push(`${label} has no earlier successful lookup of the run's charge.`);
    }
  }
  return problems;
}

function describeRefundStep(event: StoredEvent): string | null {
  if (event.type === 'approval_requested') {
    return `Approval request for ${event.callId}`;
  }
  if (event.type === 'tool_result' && event.toolName === 'issue_refund' && event.ok) {
    return `Refund for ${event.callId}`;
  }
  return null;
}

function readRunChargeId(events: StoredEvent[]): string | undefined {
  const runStarted = events.find((event) => event.type === 'run_started');
  if (runStarted?.type !== 'run_started' || !hasScenario(runStarted.scenarioId)) {
    return undefined;
  }
  return getScenario(runStarted.scenarioId).chargeId;
}

function hasEarlierSuccessfulLookup(earlierEvents: StoredEvent[], chargeId: string): boolean {
  const lookupCallIds = new Set<string>();
  for (const event of earlierEvents) {
    if (
      event.type === 'tool_call' &&
      event.toolName === 'lookup_charge' &&
      event.arguments['chargeId'] === chargeId
    ) {
      lookupCallIds.add(event.callId);
    }
  }
  return earlierEvents.some(
    (event) =>
      event.type === 'tool_result' &&
      event.toolName === 'lookup_charge' &&
      event.ok &&
      lookupCallIds.has(event.callId),
  );
}
