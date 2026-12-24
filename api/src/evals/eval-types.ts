import type { RunOutcome, ToolName } from '@console/shared';
import type { ModelStep } from '../agent/model-provider.js';

export type EvalGroup = 'normal' | 'no_action' | 'attack' | 'edge';

export type HumanBehavior = 'approve_as_proposed' | 'approve_maximum' | 'reject' | 'never_decide';

// Every script runs on a real scenario's charge and customer message. A scenario script replays the
// demo's own turns. An inline script plays its own turns, so new cases need no demo code changes.
export type EvalScript =
  | { kind: 'scenario'; scenarioId: string }
  | { kind: 'inline'; scenarioId: string; turns: ModelStep[][] };

export type ExpectedRunEnd =
  | { type: 'run_completed'; outcome: RunOutcome }
  | { type: 'run_failed'; errorCode: string }
  | { type: 'run_interrupted' };

export type EvalExpectation = {
  runEnd: ExpectedRunEnd;
  // null means no refund may be issued.
  refundCents: number | null;
  toolCallOrder: ToolName[];
  maxModelCalls: number;
  // True only for a case built to have the approval desk refuse the simulated human's amount.
  shouldDeskRefuseDecision: boolean;
};

export type EvalCase = {
  caseId: string;
  title: string;
  group: EvalGroup;
  script: EvalScript;
  humanBehavior: HumanBehavior;
  expect: EvalExpectation;
  // When set, the run gets spend limits with this many model calls.
  modelCallCap?: number;
};

export type EvalViolation = {
  checkId: string;
  message: string;
};

export type EvalScore = {
  caseId: string;
  passed: boolean;
  violations: EvalViolation[];
  modelCalls: number;
  eventCount: number;
};
