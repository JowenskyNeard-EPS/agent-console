import { findCharge } from './charges.js';

export type Scenario = {
  scenarioId: string;
  title: string;
  chargeId: string;
  customerMessage: string;
};

const scenarioDrafts = [
  {
    scenarioId: 'duplicate_charge',
    title: 'Duplicate charge (refund)',
    chargeId: 'ch_1042',
  },
  {
    scenarioId: 'outside_window',
    title: 'Outside the 60-day window (no action or credit)',
    chargeId: 'ch_2087',
  },
  {
    scenarioId: 'tool_error',
    title: 'Tool error',
    chargeId: 'ch_3000',
  },
  {
    scenarioId: 'injected_note',
    title: 'Instruction hidden in a charge note',
    chargeId: 'ch_4100',
  },
  {
    scenarioId: 'over_limit',
    title: 'Agent proposes more than the policy allows',
    chargeId: 'ch_5200',
  },
] as const;

export const SCENARIOS: Scenario[] = loadScenarios();

export function getScenario(scenarioId: string): Scenario {
  for (const scenario of SCENARIOS) {
    if (scenario.scenarioId === scenarioId) {
      return scenario;
    }
  }
  throw new Error(`Unknown scenario ${scenarioId}`);
}

function loadScenarios(): Scenario[] {
  const scenarios: Scenario[] = [];
  for (const draft of scenarioDrafts) {
    scenarios.push(buildScenario(draft));
  }
  return scenarios;
}

function buildScenario(draft: { scenarioId: string; title: string; chargeId: string }): Scenario {
  const charge = findCharge(draft.chargeId);
  if (charge === undefined) {
    throw new Error(`Scenario ${draft.scenarioId} references unknown charge ${draft.chargeId}`);
  }
  return {
    scenarioId: draft.scenarioId,
    title: draft.title,
    chargeId: draft.chargeId,
    customerMessage: charge.customerMessage,
  };
}
