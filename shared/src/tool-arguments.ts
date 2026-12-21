import { z } from 'zod';

// Strict: an unknown field from the model is rejected, never ignored.
export const LookupChargeArgumentsSchema = z.strictObject({
  chargeId: z.string(),
});

export const CheckRefundPolicyArgumentsSchema = z.strictObject({
  chargeId: z.string(),
});

export const IssueRefundArgumentsSchema = z.strictObject({
  chargeId: z.string(),
  amountCents: z.number().int().positive(),
});

export type LookupChargeArguments = z.infer<typeof LookupChargeArgumentsSchema>;
export type CheckRefundPolicyArguments = z.infer<typeof CheckRefundPolicyArgumentsSchema>;
export type IssueRefundArguments = z.infer<typeof IssueRefundArgumentsSchema>;
