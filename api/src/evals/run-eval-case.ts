import { SCENARIO_REFERENCE_DATE, type StoredEvent } from '@console/shared';
import { runAgent } from '../agent/run-agent.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { createEvalScriptProvider } from './eval-script-provider.js';
import type { EvalCase, EvalScore } from './eval-types.js';
import { scoreRun } from './score-run.js';
import { createSimulatedHuman, type SimulatedHumanResult } from './simulated-human.js';

// The demo starts runs without a `now`, so run-agent.ts falls back to SCENARIO_REFERENCE_DATE.
// Evals start runs the same way and score against the same date, so results never drift with the
// calendar.
export const EVAL_REFERENCE_NOW = SCENARIO_REFERENCE_DATE;

// Short, so a never_decide case expires quickly. Long enough that a deciding human always wins.
export const NEVER_DECIDE_TIMEOUT_MS = 50;
export const DECIDING_HUMAN_TIMEOUT_MS = 2000;

export type EvalCaseRun = {
  events: StoredEvent[];
  humanResults: SimulatedHumanResult[];
  score: EvalScore;
};

export async function runEvalCase(evalCase: EvalCase): Promise<EvalCaseRun> {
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
      mode: 'demo',
    });
    const readResults = await eventStore.readEvents(runId, 0);
    const events: StoredEvent[] = [];
    for (const readResult of readResults) {
      if (readResult.kind === 'event') {
        events.push(readResult.event);
      }
    }
    const humanResults = simulatedHuman.readResults();
    const score = scoreRun({
      evalCase,
      events,
      unreadableEventCount: readResults.length - events.length,
      humanResults,
      now: EVAL_REFERENCE_NOW,
    });
    return { events, humanResults, score };
  } finally {
    await eventStore.close();
  }
}

function readApprovalTimeoutMs(evalCase: EvalCase): number {
  if (evalCase.humanBehavior === 'never_decide') {
    return NEVER_DECIDE_TIMEOUT_MS;
  }
  return DECIDING_HUMAN_TIMEOUT_MS;
}
