import { SCENARIO_REFERENCE_DATE, checkRefundPolicy, findCharge } from '@console/shared';
import { describe, expect, it } from 'vitest';
import { checkRefundPolicyTool } from './check-refund-policy.js';
import { SIMULATED_BILLING_TIMEOUT_CHARGE_ID, lookupChargeTool } from './lookup-charge.js';
import { getTool } from './registry.js';
import type { ToolContext } from './tool.js';

const context: ToolContext = { now: SCENARIO_REFERENCE_DATE, chargeId: 'ch_1042' };

describe('lookup_charge', () => {
  it('returns the fixture charge', () => {
    const charge = findCharge('ch_1042');
    expect(charge).toBeDefined();
    expect(lookupChargeTool.execute({ chargeId: 'ch_1042' }, context)).toEqual({
      ok: true,
      output: charge,
    });
  });

  it('returns charge not found for an unknown id', () => {
    expect(lookupChargeTool.execute({ chargeId: 'ch_missing' }, context)).toEqual({
      ok: false,
      errorMessage: 'Charge not found',
    });
  });

  it('fails ch_3000 with the simulated billing timeout', () => {
    const timeoutContext: ToolContext = { now: SCENARIO_REFERENCE_DATE, chargeId: 'ch_3000' };
    expect(SIMULATED_BILLING_TIMEOUT_CHARGE_ID).toBe('ch_3000');
    expect(lookupChargeTool.execute({ chargeId: 'ch_3000' }, timeoutContext)).toEqual({
      ok: false,
      errorMessage: 'Billing system timed out (simulated)',
    });
  });

  it('rejects an extra argument field', () => {
    const result = lookupChargeTool.execute({ chargeId: 'ch_1042', extra: true }, context);
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('Expected invalid arguments');
    }
    expect(result.errorMessage).toContain('Invalid arguments:');
    expect(result.errorMessage).toContain('extra');
  });
});

describe('check_refund_policy', () => {
  it('loads the charge and ignores nothing from the model except the id', () => {
    const charge = findCharge('ch_1042');
    if (charge === undefined) {
      throw new Error('Missing charge ch_1042');
    }
    const decision = checkRefundPolicy({
      totalCents: charge.totalCents,
      refundedCents: charge.refundedCents,
      chargedAt: charge.chargedAt,
      now: context.now,
    });
    expect(checkRefundPolicyTool.execute({ chargeId: 'ch_1042' }, context)).toEqual({
      ok: true,
      output: { chargeId: 'ch_1042', ...decision },
    });
  });

  it('returns charge not found for an unknown id', () => {
    expect(checkRefundPolicyTool.execute({ chargeId: 'ch_missing' }, context)).toEqual({
      ok: false,
      errorMessage: 'Charge not found',
    });
  });

  it('returns invalid charge data when now is before chargedAt', () => {
    const charge = findCharge('ch_1042');
    if (charge === undefined) {
      throw new Error('Missing charge ch_1042');
    }
    const earlierNow = new Date(Date.parse(charge.chargedAt) - 1000).toISOString();
    expect(
      checkRefundPolicyTool.execute(
        { chargeId: 'ch_1042' },
        { now: earlierNow, chargeId: 'ch_1042' },
      ),
    ).toEqual({
      ok: false,
      errorMessage: 'Charge data is invalid',
    });
  });

  it('rejects amountCents supplied by the caller', () => {
    const result = checkRefundPolicyTool.execute(
      { chargeId: 'ch_1042', amountCents: 4800 },
      context,
    );
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error('Expected invalid arguments');
    }
    expect(result.errorMessage).toContain('Invalid arguments:');
    expect(result.errorMessage).toContain('amountCents');
  });
});

describe('scenario charge scope', () => {
  it('returns charge not found for another charge and still serves ch_1042', () => {
    const scopedContext: ToolContext = { now: SCENARIO_REFERENCE_DATE, chargeId: 'ch_1042' };
    expect(lookupChargeTool.execute({ chargeId: 'ch_4100' }, scopedContext)).toEqual({
      ok: false,
      errorMessage: 'Charge not found',
    });
    expect(checkRefundPolicyTool.execute({ chargeId: 'ch_4100' }, scopedContext)).toEqual({
      ok: false,
      errorMessage: 'Charge not found',
    });
    expect(lookupChargeTool.execute({ chargeId: 'ch_1042' }, scopedContext).ok).toBe(true);
    expect(checkRefundPolicyTool.execute({ chargeId: 'ch_1042' }, scopedContext).ok).toBe(true);
  });
});

describe('getTool', () => {
  it('returns lookup and policy tools and has no issue_refund implementation', () => {
    expect(getTool('lookup_charge')?.toolName).toBe('lookup_charge');
    expect(getTool('check_refund_policy')?.toolName).toBe('check_refund_policy');
    expect(getTool('issue_refund')).toBeUndefined();
  });
});
