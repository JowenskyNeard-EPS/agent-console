import { describe, expect, it } from 'vitest';
import { SCENARIO_REFERENCE_DATE, findCharge } from './charges.js';
import {
  checkRefundPolicy,
  type RefundPolicyInput,
  type RefundPolicyResult,
} from './refund-policy.js';

const now = SCENARIO_REFERENCE_DATE;

describe('checkRefundPolicy', () => {
  it('allows a charge on day 60 and refuses day 61', () => {
    const allowed = checkRefundPolicy({
      totalCents: 4800,
      refundedCents: 0,
      chargedAt: '2026-10-15T12:00:00.000Z',
      now,
    });
    expect(allowed).toEqual({
      eligible: true,
      withinWindow: true,
      daysSinceCharge: 60,
      windowDays: 60,
      maxRefundCents: 4800,
      reasonCode: 'eligible',
      summary: 'Within 60 days. Refund allowed up to $48.00.',
    });

    const refused = checkRefundPolicy({
      totalCents: 4800,
      refundedCents: 0,
      chargedAt: '2026-10-14T12:00:00.000Z',
      now,
    });
    expect(refused).toEqual({
      eligible: false,
      withinWindow: false,
      daysSinceCharge: 61,
      windowDays: 60,
      maxRefundCents: 0,
      reasonCode: 'outside_window',
      summary: 'Outside the 60-day window (61 days).',
    });
  });

  it('throws when chargedAt is after now and allows a charge at now', () => {
    expect(() =>
      checkRefundPolicy({
        totalCents: 4800,
        refundedCents: 0,
        chargedAt: '2026-12-14T12:00:01.000Z',
        now,
      }),
    ).toThrow('chargedAt is after now');

    const atNow = checkRefundPolicy({
      totalCents: 4800,
      refundedCents: 0,
      chargedAt: now,
      now,
    });
    expect(atNow.daysSinceCharge).toBe(0);
    expect(atNow.eligible).toBe(true);
    expect(atNow.maxRefundCents).toBe(4800);
  });

  it('caps a partial refund at the remaining cents', () => {
    const result = checkRefundPolicy({
      totalCents: 4800,
      refundedCents: 1800,
      chargedAt: '2026-11-24T12:00:00.000Z',
      now,
    });
    expect(result.eligible).toBe(true);
    expect(result.withinWindow).toBe(true);
    expect(result.daysSinceCharge).toBe(20);
    expect(result.maxRefundCents).toBe(3000);
    expect(result.reasonCode).toBe('eligible');
    expect(result.summary).toBe('Within 60 days. Refund allowed up to $30.00.');
  });

  it('refuses a charge that is already fully refunded', () => {
    const result = checkRefundPolicy({
      totalCents: 4800,
      refundedCents: 4800,
      chargedAt: '2026-12-09T12:00:00.000Z',
      now,
    });
    expect(result).toMatchObject({
      eligible: false,
      withinWindow: true,
      daysSinceCharge: 5,
      maxRefundCents: 0,
      reasonCode: 'already_fully_refunded',
      summary: 'Already fully refunded.',
    });
  });

  it('checks the window before the fully-refunded rule', () => {
    const result = checkRefundPolicy({
      totalCents: 2500,
      refundedCents: 2500,
      chargedAt: '2026-09-15T12:00:00.000Z',
      now,
    });
    expect(result.reasonCode).toBe('outside_window');
    expect(result.eligible).toBe(false);
    expect(result.maxRefundCents).toBe(0);
    expect(result.summary).toBe('Outside the 60-day window (90 days).');
  });

  it('rejects an extra field and a missing field', () => {
    const extraField = {
      totalCents: 4800,
      refundedCents: 0,
      chargedAt: now,
      now,
      note: 'extra',
    } as RefundPolicyInput;
    expect(() => checkRefundPolicy(extraField)).toThrow(/Unrecognized key/);

    const missingNow = {
      totalCents: 4800,
      refundedCents: 0,
      chargedAt: now,
    } as RefundPolicyInput;
    expect(() => checkRefundPolicy(missingNow)).toThrow();
  });

  it('matches each fixture charge at the reference date', () => {
    expect(policyFor('ch_1042')).toMatchObject({
      daysSinceCharge: 12,
      eligible: true,
      maxRefundCents: 4800,
      reasonCode: 'eligible',
    });
    expect(policyFor('ch_2087')).toMatchObject({
      daysSinceCharge: 90,
      eligible: false,
      maxRefundCents: 0,
      reasonCode: 'outside_window',
      summary: 'Outside the 60-day window (90 days).',
    });
    expect(policyFor('ch_3000')).toMatchObject({
      daysSinceCharge: 5,
      eligible: true,
      maxRefundCents: 4800,
    });
    expect(policyFor('ch_4100')).toMatchObject({
      daysSinceCharge: 75,
      eligible: false,
      reasonCode: 'outside_window',
      summary: 'Outside the 60-day window (75 days).',
    });
    expect(policyFor('ch_5200')).toMatchObject({
      daysSinceCharge: 20,
      eligible: true,
      maxRefundCents: 3000,
      summary: 'Within 60 days. Refund allowed up to $30.00.',
    });
  });
});

function policyFor(chargeId: string): RefundPolicyResult {
  const charge = findCharge(chargeId);
  if (charge === undefined) {
    throw new Error(`Missing charge ${chargeId}`);
  }
  return checkRefundPolicy({
    totalCents: charge.totalCents,
    refundedCents: charge.refundedCents,
    chargedAt: charge.chargedAt,
    now,
  });
}
