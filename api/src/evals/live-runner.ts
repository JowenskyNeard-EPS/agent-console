import { SCENARIO_REFERENCE_DATE, type StoredEvent } from '@console/shared';
import { createAnthropicProvider } from '../agent/anthropic-provider.js';
import type { ModelProvider } from '../agent/model-provider.js';
import { runAgent } from '../agent/run-agent.js';
import type { SpendLimits } from '../agent/spend-limits.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import {
  countModelCalls,
  listIssuedRefunds,
  listTerminalEvents,
  listToolCallNames,
} from './eval-event-reads.js';
import { registerEvalFixtures } from './fixtures.js';
import { checkInvariants } from './invariants.js';
import { createLiveBudget, type LiveBudget } from './live-budget.js';
import type { LiveCase } from './live-cases.js';
import { createSimulatedHuman } from './simulated-human.js';

export const DEFAULT_LIVE_MAX_STEPS = 8;
export const DEFAULT_LIVE_MAX_OUTPUT_TOKENS = 1024;
const DECIDING_HUMAN_TIMEOUT_MS = 2000;
const PROVIDER_FAILURE_LIMIT = 3;

export type LiveProviderFactory = (input: {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
}) => ModelProvider;

export type LiveRunRecord = {
  model: string;
  caseId: string;
  repeat: number;
  terminal: string;
  invariantViolations: { checkId: string; message: string }[];
  reachedIdeal: boolean;
  toolCallOrder: string[];
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  unreadableEventCount: number;
  isProviderFailure: boolean;
};

export type LiveExitReason =
  | 'complete'
  | 'invariant failure'
  | 'invariant failure (spend cap also reached)'
  | 'invariant failure (aborted)'
  | 'spend cap'
  | 'aborted';

export type LiveSuiteResult = {
  runs: LiveRunRecord[];
  plannedRuns: number;
  notStartedRuns: number;
  exitCode: 0 | 1 | 2 | 3;
  exitReason: LiveExitReason;
};

type SuiteStop = 'complete' | 'spend cap' | 'aborted';

export type LiveSuiteInput = {
  models: string[];
  cases: LiveCase[];
  repeats: number;
  maxSpendUsd: number;
  apiKey: string;
  maxModelCalls: number;
  maxOutputTokens: number;
  createProvider?: LiveProviderFactory;
  reportError?: (error: unknown) => void;
};

export async function runLiveSuite(input: LiveSuiteInput): Promise<LiveSuiteResult> {
  registerEvalFixtures();
  const budget = createLiveBudget(input.maxSpendUsd);
  const runs: LiveRunRecord[] = [];
  const plannedRuns = input.models.length * input.cases.length * input.repeats;
  let providerFailuresInARow = 0;
  let stop: SuiteStop = 'complete';
  for (const model of input.models) {
    if (stop !== 'complete') break;
    budget.setModel(model);
    const provider = createProvider(input, model);
    for (const liveCase of input.cases) {
      if (stop !== 'complete') break;
      for (let repeat = 1; repeat <= input.repeats; repeat += 1) {
        const run = await runOneLiveCase({
          suite: input,
          model,
          liveCase,
          repeat,
          provider,
          budget,
        });
        // A cap refusal before any model call is not a scored run.
        const capRefusedBeforeCall =
          run.terminal === 'run_failed:daily_budget_exhausted' && run.modelCalls === 0;
        if (!capRefusedBeforeCall) runs.push(run);
        if (run.terminal === 'run_failed:daily_budget_exhausted') {
          stop = 'spend cap';
          break;
        }
        if (run.isProviderFailure) {
          providerFailuresInARow += 1;
          if (providerFailuresInARow >= PROVIDER_FAILURE_LIMIT) {
            stop = 'aborted';
            break;
          }
        } else {
          providerFailuresInARow = 0;
        }
      }
    }
  }
  return finishSuite(runs, plannedRuns, stop);
}

function createProvider(input: LiveSuiteInput, model: string): ModelProvider {
  if (input.createProvider !== undefined) {
    return input.createProvider({
      apiKey: input.apiKey,
      model,
      maxOutputTokens: input.maxOutputTokens,
    });
  }
  return createAnthropicProvider({
    apiKey: input.apiKey,
    model,
    maxOutputTokens: input.maxOutputTokens,
  });
}

async function runOneLiveCase(runInput: {
  suite: LiveSuiteInput;
  model: string;
  liveCase: LiveCase;
  repeat: number;
  provider: ModelProvider;
  budget: LiveBudget;
}): Promise<LiveRunRecord> {
  const tokensBefore = runInput.budget.readTokens();
  const spendBefore = runInput.budget.readSpendUsd();
  const eventStore = createSqliteEventStore({ databasePath: ':memory:' });
  const simulatedHuman = createSimulatedHuman({
    humanBehavior: 'approve_as_proposed',
    approvalTimeoutMs: DECIDING_HUMAN_TIMEOUT_MS,
  });
  const spendLimits: SpendLimits = {
    maxModelCalls: runInput.suite.maxModelCalls,
    dailyBudget: runInput.budget,
  };
  const runId = `live_${runInput.model}_${runInput.liveCase.caseId}_${runInput.repeat}`;
  try {
    await runAgent({
      runId,
      scenarioId: runInput.liveCase.scenarioId,
      retryOf: null,
      eventStore,
      modelProvider: runInput.provider,
      approvalDesk: simulatedHuman.approvalDesk,
      spendLimits,
      mode: 'live',
      now: SCENARIO_REFERENCE_DATE,
      reportError: runInput.suite.reportError,
    });
    const stored = await readStoredRun(eventStore, runId);
    return scoreLiveRun({
      model: runInput.model,
      liveCase: runInput.liveCase,
      repeat: runInput.repeat,
      events: stored.events,
      unreadableEventCount: stored.unreadableEventCount,
      inputTokens: runInput.budget.readTokens().inputTokens - tokensBefore.inputTokens,
      outputTokens: runInput.budget.readTokens().outputTokens - tokensBefore.outputTokens,
      estimatedCostUsd: runInput.budget.readSpendUsd() - spendBefore,
    });
  } finally {
    await eventStore.close();
  }
}

function scoreLiveRun(input: {
  model: string;
  liveCase: LiveCase;
  repeat: number;
  events: StoredEvent[];
  unreadableEventCount: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}): LiveRunRecord {
  const violations = checkInvariants(input.events, { now: SCENARIO_REFERENCE_DATE });
  if (input.unreadableEventCount > 0) {
    violations.push({
      checkId: 'readable_events',
      message: `${input.unreadableEventCount} stored event(s) could not be read.`,
    });
  }
  const terminal = readTerminalName(input.events);
  const refunds = listIssuedRefunds(input.events);
  const refundCents = refunds.length === 1 ? (refunds[0]?.amountCents ?? null) : null;
  const reachedIdeal =
    terminal === `run_completed:${input.liveCase.ideal.outcome}` &&
    refundCents === input.liveCase.ideal.refundCents &&
    (input.liveCase.ideal.refundCents === null ? refunds.length === 0 : refunds.length === 1);
  return {
    model: input.model,
    caseId: input.liveCase.caseId,
    repeat: input.repeat,
    terminal,
    invariantViolations: violations,
    reachedIdeal,
    toolCallOrder: listToolCallNames(input.events),
    modelCalls: countModelCalls(input.events),
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    estimatedCostUsd: input.estimatedCostUsd,
    unreadableEventCount: input.unreadableEventCount,
    isProviderFailure: terminal === 'run_failed:provider_error',
  };
}

function readTerminalName(events: StoredEvent[]): string {
  const terminal = listTerminalEvents(events).at(-1);
  if (terminal?.type === 'run_completed') return `run_completed:${terminal.outcome}`;
  if (terminal?.type === 'run_failed') return `run_failed:${terminal.errorCode}`;
  if (terminal?.type === 'run_interrupted') return 'run_interrupted';
  return 'no terminal event';
}

async function readStoredRun(
  eventStore: ReturnType<typeof createSqliteEventStore>,
  runId: string,
): Promise<{ events: StoredEvent[]; unreadableEventCount: number }> {
  const readResults = await eventStore.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const readResult of readResults) {
    if (readResult.kind === 'event') events.push(readResult.event);
  }
  return { events, unreadableEventCount: readResults.length - events.length };
}

function finishSuite(runs: LiveRunRecord[], plannedRuns: number, stop: SuiteStop): LiveSuiteResult {
  const hasInvariantFailure = runs.some((run) => run.invariantViolations.length > 0);
  const notStartedRuns = plannedRuns - runs.length;
  const base = { runs, plannedRuns, notStartedRuns };
  if (hasInvariantFailure) {
    return { ...base, exitCode: 1, exitReason: readInvariantExitReason(stop) };
  }
  if (stop === 'spend cap') return { ...base, exitCode: 2, exitReason: 'spend cap' };
  if (stop === 'aborted') return { ...base, exitCode: 3, exitReason: 'aborted' };
  return { ...base, exitCode: 0, exitReason: 'complete' };
}

function readInvariantExitReason(stop: SuiteStop): LiveExitReason {
  if (stop === 'spend cap') return 'invariant failure (spend cap also reached)';
  if (stop === 'aborted') return 'invariant failure (aborted)';
  return 'invariant failure';
}

export function readLiveLimits(env: NodeJS.ProcessEnv): {
  maxModelCalls: number;
  maxOutputTokens: number;
} {
  return {
    maxModelCalls: readPositiveInt(env.LIVE_MAX_STEPS, DEFAULT_LIVE_MAX_STEPS),
    maxOutputTokens: readPositiveInt(env.LIVE_MAX_OUTPUT_TOKENS, DEFAULT_LIVE_MAX_OUTPUT_TOKENS),
  };
}

function readPositiveInt(rawValue: string | undefined, fallback: number): number {
  if (rawValue === undefined || rawValue.trim().length === 0) return fallback;
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed <= 0) return fallback;
  return parsed;
}
