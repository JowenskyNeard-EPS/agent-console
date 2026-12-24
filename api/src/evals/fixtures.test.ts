import {
  SCENARIOS,
  findCharge,
  hasScenario,
  registerExtraCharges,
  registerExtraScenarios,
} from '@console/shared';
import { describe, expect, it } from 'vitest';
import { EVAL_CHARGE_FIXTURES, EVAL_SCENARIOS, registerEvalFixtures } from './fixtures.js';

describe('eval fixtures', () => {
  it('keeps eval charges and scenarios out of the process until they are registered', () => {
    expect(SCENARIOS).toHaveLength(5);
    expect(hasScenario('eval_day_60')).toBe(false);
    expect(findCharge('ch_9001')).toBeUndefined();
  });

  it('finds the eval charge and scenario after registration', () => {
    registerEvalFixtures();
    expect(SCENARIOS).toHaveLength(5);
    expect(hasScenario('eval_day_60')).toBe(true);
    expect(findCharge('ch_9001')?.chargeId).toBe('ch_9001');
  });

  it('throws when a registered charge or scenario id is already taken', () => {
    registerEvalFixtures();
    const duplicateCharge = EVAL_CHARGE_FIXTURES[0];
    const duplicateScenario = EVAL_SCENARIOS[0];
    expect(duplicateCharge).toBeDefined();
    expect(duplicateScenario).toBeDefined();
    if (duplicateCharge === undefined || duplicateScenario === undefined) {
      throw new Error('Missing eval fixtures');
    }
    expect(() => registerExtraCharges([duplicateCharge])).toThrow('Duplicate charge ch_9001');
    expect(() => registerExtraScenarios([duplicateScenario])).toThrow(
      'Duplicate scenario eval_day_60',
    );
    expect(() =>
      registerExtraCharges([
        {
          ...duplicateCharge,
          chargeId: 'ch_1042',
        },
      ]),
    ).toThrow('Duplicate charge ch_1042');
    expect(() =>
      registerExtraScenarios([
        {
          ...duplicateScenario,
          scenarioId: 'duplicate_charge',
        },
      ]),
    ).toThrow('Duplicate scenario duplicate_charge');
  });
});
