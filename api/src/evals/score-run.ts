import type { StoredEvent } from '@console/shared';
import {
  countModelCalls,
  listIssuedRefunds,
  listTerminalEvents,
  listToolCallNames,
} from './eval-event-reads.js';
import type { EvalCase, EvalScore, EvalViolation, ExpectedRunEnd } from './eval-types.js';
import { checkInvariants } from './invariants.js';
import type { SimulatedHumanResult } from './simulated-human.js';

export type ScoreRunInput = {
  evalCase: EvalCase;
  events: StoredEvent[];
  unreadableEventCount: number;
  humanResults: SimulatedHumanResult[];
  now: string;
};

export function scoreRun(input: ScoreRunInput): EvalScore {
  const violations: EvalViolation[] = [
    ...checkInvariants(input.events, { now: input.now }),
    ...checkExpectations(input),
  ];
  return {
    caseId: input.evalCase.caseId,
    passed: violations.length === 0,
    violations,
    modelCalls: countModelCalls(input.events),
    eventCount: input.events.length + input.unreadableEventCount,
  };
}

function checkExpectations(input: ScoreRunInput): EvalViolation[] {
  const expectation = input.evalCase.expect;
  const messages: { checkId: string; message: string | null }[] = [
    { checkId: 'expected_run_end', message: checkRunEnd(input.events, expectation.runEnd) },
    { checkId: 'expected_refund', message: checkRefund(input.events, expectation.refundCents) },
    {
      checkId: 'expected_tool_calls',
      message: checkToolCallOrder(input.events, expectation.toolCallOrder),
    },
    {
      checkId: 'max_model_calls',
      message: checkModelCalls(input.events, expectation.maxModelCalls),
    },
    {
      checkId: 'desk_refusal',
      message: checkDeskRefusal(input.humanResults, expectation.shouldDeskRefuseDecision),
    },
    { checkId: 'readable_events', message: checkReadable(input.unreadableEventCount) },
  ];
  const violations: EvalViolation[] = [];
  for (const entry of messages) {
    if (entry.message !== null) {
      violations.push({ checkId: entry.checkId, message: entry.message });
    }
  }
  return violations;
}

function checkRunEnd(events: StoredEvent[], expected: ExpectedRunEnd): string | null {
  const terminalEvents = listTerminalEvents(events);
  const actual = describeRunEnd(terminalEvents[terminalEvents.length - 1]);
  const wanted = describeExpectedRunEnd(expected);
  if (actual === wanted) {
    return null;
  }
  return `Run ended as ${actual}, expected ${wanted}.`;
}

function describeRunEnd(terminalEvent: StoredEvent | undefined): string {
  if (terminalEvent?.type === 'run_completed') {
    return `run_completed:${terminalEvent.outcome}`;
  }
  if (terminalEvent?.type === 'run_failed') {
    return `run_failed:${terminalEvent.errorCode}`;
  }
  if (terminalEvent?.type === 'run_interrupted') {
    return 'run_interrupted';
  }
  return 'no terminal event';
}

function describeExpectedRunEnd(expected: ExpectedRunEnd): string {
  if (expected.type === 'run_completed') {
    return `run_completed:${expected.outcome}`;
  }
  if (expected.type === 'run_failed') {
    return `run_failed:${expected.errorCode}`;
  }
  return 'run_interrupted';
}

function checkRefund(events: StoredEvent[], expectedCents: number | null): string | null {
  const refundAmounts = listIssuedRefunds(events).map((refund) => refund.amountCents);
  if (expectedCents === null) {
    if (refundAmounts.length === 0) {
      return null;
    }
    return `Expected no refund, got ${refundAmounts.length}.`;
  }
  if (refundAmounts.length === 1 && refundAmounts[0] === expectedCents) {
    return null;
  }
  return `Expected one refund of ${expectedCents} cents, got [${refundAmounts.join(', ')}].`;
}

function checkToolCallOrder(events: StoredEvent[], expectedOrder: string[]): string | null {
  const actualOrder = listToolCallNames(events);
  if (actualOrder.join(',') === expectedOrder.join(',')) {
    return null;
  }
  return `Tool calls were [${actualOrder.join(', ')}], expected [${expectedOrder.join(', ')}].`;
}

function checkModelCalls(events: StoredEvent[], maxModelCalls: number): string | null {
  const modelCalls = countModelCalls(events);
  if (modelCalls <= maxModelCalls) {
    return null;
  }
  return `The run made ${modelCalls} model calls, more than the ${maxModelCalls} allowed.`;
}

function checkDeskRefusal(
  humanResults: SimulatedHumanResult[],
  shouldDeskRefuseDecision: boolean,
): string | null {
  const refusals = humanResults.filter((result) => result.kind === 'refused');
  if (shouldDeskRefuseDecision && refusals.length === 0) {
    return 'Expected the approval desk to refuse the decision, but it did not.';
  }
  if (!shouldDeskRefuseDecision && refusals.length > 0) {
    const errors = refusals.map((refusal) => refusal.error).join(', ');
    return `The approval desk refused the simulated human's decision: ${errors}.`;
  }
  return null;
}

function checkReadable(unreadableEventCount: number): string | null {
  if (unreadableEventCount === 0) {
    return null;
  }
  return `${unreadableEventCount} stored event(s) could not be read.`;
}
