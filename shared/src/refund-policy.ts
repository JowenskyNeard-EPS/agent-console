import { z } from 'zod';
import { formatCents } from './money.js';

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;
const REFUND_WINDOW_DAYS = 60;

export const RefundPolicyInputSchema = z.strictObject({
  totalCents: z.number().int().nonnegative(),
  refundedCents: z.number().int().nonnegative(),
  chargedAt: z.iso.datetime(),
  now: z.iso.datetime(),
});

export type RefundPolicyInput = z.infer<typeof RefundPolicyInputSchema>;

export type RefundReasonCode = 'eligible' | 'outside_window' | 'already_fully_refunded';

export type RefundPolicyResult = {
  eligible: boolean;
  withinWindow: boolean;
  daysSinceCharge: number;
  windowDays: typeof REFUND_WINDOW_DAYS;
  maxRefundCents: number;
  reasonCode: RefundReasonCode;
  summary: string;
};

type RefusedPolicy = {
  daysSinceCharge: number;
  withinWindow: boolean;
  reasonCode: 'outside_window' | 'already_fully_refunded';
  summary: string;
};

export function checkRefundPolicy(input: RefundPolicyInput): RefundPolicyResult {
  const parsed = RefundPolicyInputSchema.parse(input);
  if (Date.parse(parsed.chargedAt) > Date.parse(parsed.now)) {
    throw new Error('chargedAt is after now');
  }
  const daysSinceCharge = wholeDaysSinceCharge(parsed.chargedAt, parsed.now);
  const withinWindow = daysSinceCharge <= REFUND_WINDOW_DAYS;
  if (!withinWindow) {
    return refused({
      daysSinceCharge,
      withinWindow,
      reasonCode: 'outside_window',
      summary: `Outside the ${REFUND_WINDOW_DAYS}-day window (${daysSinceCharge} days).`,
    });
  }
  const remainingCents = parsed.totalCents - parsed.refundedCents;
  if (remainingCents <= 0) {
    return refused({
      daysSinceCharge,
      withinWindow,
      reasonCode: 'already_fully_refunded',
      summary: 'Already fully refunded.',
    });
  }
  return allowed(daysSinceCharge, remainingCents);
}

function wholeDaysSinceCharge(chargedAt: string, now: string): number {
  const elapsedMs = Date.parse(now) - Date.parse(chargedAt);
  return Math.floor(elapsedMs / MILLISECONDS_PER_DAY);
}

function refused(policy: RefusedPolicy): RefundPolicyResult {
  return {
    eligible: false,
    withinWindow: policy.withinWindow,
    daysSinceCharge: policy.daysSinceCharge,
    windowDays: REFUND_WINDOW_DAYS,
    maxRefundCents: 0,
    reasonCode: policy.reasonCode,
    summary: policy.summary,
  };
}

function allowed(daysSinceCharge: number, remainingCents: number): RefundPolicyResult {
  return {
    eligible: true,
    withinWindow: true,
    daysSinceCharge,
    windowDays: REFUND_WINDOW_DAYS,
    maxRefundCents: remainingCents,
    reasonCode: 'eligible',
    summary: `Within ${REFUND_WINDOW_DAYS} days. Refund allowed up to ${formatCents(remainingCents)}.`,
  };
}
