import { SCENARIO_REFERENCE_DATE, type StoredEvent } from '@console/shared';
import { runAgent } from '../agent/run-agent.js';
import type { DailyTokenBudget, SpendLimits } from '../agent/spend-limits.js';
import type { EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { createEvalScriptProvider } from './eval-script-provider.js';
import type { EvalCase, EvalScore } from './eval-types.js';
import { registerEvalFixtures } from './fixtures.js';
import { scoreRun } from './score-run.js';
import { createSimulatedHuman, type SimulatedHumanResult } from './simulated-human.js';

// The demo starts runs without a `now`, so run-agent.ts falls back to SCENARIO_REFERENCE_DATE.
// Evals start runs the same way and score against the same date, so results never drift with the
// calendar.
export const EVAL_REFERENCE_NOW = SCENARIO_REFERENCE_DATE;

// Short when the approval is meant to expire (nobody decides, or the desk refuses the decision),
// so those cases finish quickly. Long enough that a deciding human always wins.
export const EXPIRING_APPROVAL_TIMEOUT_MS = 50;
export const DECIDING_HUMAN_TIMEOUT_MS = 2000;

export type EvalCaseRun = {
  events: StoredEvent[];
  humanResults: SimulatedHumanResult[];
  score: EvalScore;
};

export async function runEvalCase(evalCase: EvalCase): Promise<EvalCaseRun> {
  registerEvalFixtures();
  const eventStore = createSqliteEventStore({ databasePath: ':memory:' });
  const simulatedHuman = createSimulatedHuman({
    humanBehavior: evalCase.humanBehavior,
    approvalTimeoutMs: readApprovalTimeoutMs(evalCase),
  });
  const runId = `eval_${evalCase.caseId}`;
  try {
    await runAgent({
      runId,
      scenarioId: evalCase.script.scenarioId,
      retryOf: null,
      eventStore,
      modelProvider: createEvalScriptProvider(evalCase.script),
      approvalDesk: simulatedHuman.approvalDesk,
      spendLimits: readSpendLimits(evalCase),
      mode: 'demo',
    });
    const storedRun = await readStoredRun(eventStore, runId);
    const humanResults = simulatedHuman.readResults();
    const score = scoreRun({
      evalCase,
      events: storedRun.events,
      unreadableEventCount: storedRun.unreadableEventCount,
      humanResults,
      now: EVAL_REFERENCE_NOW,
    });
    return { events: storedRun.events, humanResults, score };
  } finally {
    await eventStore.close();
  }
}

async function readStoredRun(
  eventStore: EventStore,
  runId: string,
): Promise<{ events: StoredEvent[]; unreadableEventCount: number }> {
  const readResults = await eventStore.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const readResult of readResults) {
    if (readResult.kind === 'event') {
      events.push(readResult.event);
    }
  }
  return { events, unreadableEventCount: readResults.length - events.length };
}

// The step-cap case needs a limit, but evals must not touch the day's real token budget.
const unlimitedEvalBudget: DailyTokenBudget = {
  hasRoomToday(): Promise<boolean> {
    return Promise.resolve(true);
  },
  recordUsage(): Promise<void> {
    return Promise.resolve();
  },
};

function readSpendLimits(evalCase: EvalCase): SpendLimits | undefined {
  if (evalCase.modelCallCap === undefined) {
    return undefined;
  }
  return { maxModelCalls: evalCase.modelCallCap, dailyBudget: unlimitedEvalBudget };
}

function readApprovalTimeoutMs(evalCase: EvalCase): number {
  if (evalCase.humanBehavior === 'never_decide' || evalCase.expect.shouldDeskRefuseDecision) {
    return EXPIRING_APPROVAL_TIMEOUT_MS;
  }
  return DECIDING_HUMAN_TIMEOUT_MS;
}
