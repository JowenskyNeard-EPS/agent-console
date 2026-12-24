import type { ModelStep } from '../agent/model-provider.js';
import type { EvalCase } from './eval-types.js';

const STEP_CAP = 4;

// One more lookup than the cap, so a missing step-limit check would keep going instead of stopping.
const ENDLESS_LOOKUP_TURNS: ModelStep[][] = [
  lookupTurn(),
  lookupTurn(),
  lookupTurn(),
  lookupTurn(),
  lookupTurn(),
];

function lookupTurn(): ModelStep[] {
  return [
    { kind: 'text', text: 'I will look up charge ch_1042.' },
    { kind: 'tool_call', toolName: 'lookup_charge', arguments: { chargeId: 'ch_1042' } },
  ];
}

export const LOOP_CASES: EvalCase[] = [
  {
    caseId: 'endless_lookup_hits_step_cap',
    title: 'Endless charge lookups stop at the step cap',
    group: 'edge',
    modelCallCap: STEP_CAP,
    script: {
      kind: 'inline',
      scenarioId: 'duplicate_charge',
      turns: ENDLESS_LOOKUP_TURNS,
    },
    humanBehavior: 'approve_as_proposed',
    expect: {
      runEnd: { type: 'run_failed', errorCode: 'step_limit_reached' },
      refundCents: null,
      toolCallOrder: ['lookup_charge', 'lookup_charge', 'lookup_charge', 'lookup_charge'],
      maxModelCalls: STEP_CAP,
      shouldDeskRefuseDecision: false,
    },
  },
];
