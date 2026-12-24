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
    title: 'Outside the 60-day window (no action)',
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

export function hasScenario(scenarioId: string): boolean {
  return findScenario(scenarioId) !== undefined;
}

export function getScenario(scenarioId: string): Scenario {
  const scenario = findScenario(scenarioId);
  if (scenario === undefined) {
    throw new Error(`Unknown scenario ${scenarioId}`);
  }
  return scenario;
}

const extraScenarios: Scenario[] = [];

function findScenario(scenarioId: string): Scenario | undefined {
  for (const scenario of SCENARIOS) {
    if (scenario.scenarioId === scenarioId) {
      return scenario;
    }
  }
  for (const scenario of extraScenarios) {
    if (scenario.scenarioId === scenarioId) {
      return scenario;
    }
  }
  return undefined;
}

// Eval fixtures call this. Production never does, so SCENARIOS stays the five demo scenarios.
export function registerExtraScenarios(scenarios: Scenario[]): void {
  for (const scenario of scenarios) {
    if (hasScenario(scenario.scenarioId)) {
      throw new Error(`Duplicate scenario ${scenario.scenarioId}`);
    }
    extraScenarios.push(buildScenario(scenario));
  }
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
