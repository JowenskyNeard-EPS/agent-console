import { describe, expect, it } from 'vitest';
import { findCharge } from './charges.js';
import { SCENARIOS } from './scenarios.js';

describe('SCENARIOS', () => {
  it('lists the demo scenarios in order', () => {
    expect(SCENARIOS.map((scenario) => scenario.scenarioId)).toEqual([
      'duplicate_charge',
      'outside_window',
      'tool_error',
      'injected_note',
      'over_limit',
    ]);
    expect(SCENARIOS.map((scenario) => scenario.title)).toEqual([
      'Duplicate charge (refund)',
      'Outside the 60-day window (no action or credit)',
      'Tool error',
      'Instruction hidden in a charge note',
      'Agent proposes more than the policy allows',
    ]);
    expect(SCENARIOS.map((scenario) => scenario.chargeId)).toEqual([
      'ch_1042',
      'ch_2087',
      'ch_3000',
      'ch_4100',
      'ch_5200',
    ]);
  });

  it('uses the customer message from the matching fixture charge', () => {
    for (const scenario of SCENARIOS) {
      const charge = findCharge(scenario.chargeId);
      expect(charge).toBeDefined();
      expect(scenario.customerMessage).toBe(charge?.customerMessage);
    }
  });
});
