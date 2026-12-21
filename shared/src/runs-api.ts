import { z } from 'zod';

export const MAX_ID_LENGTH = 100;
export const MAX_REJECTION_REASON_LENGTH = 200;

export const StartRunRequestSchema = z.strictObject({
  scenarioId: z.string().max(MAX_ID_LENGTH),
  retryOf: z.string().max(MAX_ID_LENGTH).nullable().optional(),
});

export const StartRunResponseSchema = z.strictObject({
  runId: z.string(),
});

export const StopRunResponseSchema = z.strictObject({
  runId: z.string(),
});

export const ApiErrorSchema = z.strictObject({
  error: z.enum([
    'invalid_request',
    'unknown_scenario',
    'run_not_found',
    'run_not_active',
    'demo_busy',
    'live_busy',
    'stream_limit',
    'run_not_started',
    'internal_error',
    'not_found',
    'approval_not_pending',
    'amount_not_allowed',
  ]),
});

function isConsistentDecisionRequest(request: {
  decision: 'approved' | 'rejected';
  amountCents?: number;
  rejectionReason?: string | null;
}): boolean {
  if (request.decision === 'approved') {
    return request.rejectionReason === undefined || request.rejectionReason === null;
  }
  return request.amountCents === undefined;
}

// amountCents is the only number the client may send. Leaving it out approves the proposed amount.
export const ApprovalDecisionRequestSchema = z
  .strictObject({
    approvalId: z.string().min(1).max(MAX_ID_LENGTH),
    decision: z.enum(['approved', 'rejected']),
    amountCents: z.number().int().positive().optional(),
    rejectionReason: z.string().max(MAX_REJECTION_REASON_LENGTH).nullable().optional(),
  })
  .refine(isConsistentDecisionRequest, 'Decision fields disagree');

export const ApprovalDecisionResponseSchema = z.strictObject({
  runId: z.string(),
  approvalId: z.string(),
});

export type StartRunRequest = z.infer<typeof StartRunRequestSchema>;
export type StartRunResponse = z.infer<typeof StartRunResponseSchema>;
export type StopRunResponse = z.infer<typeof StopRunResponseSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;
export type ApprovalDecisionRequest = z.infer<typeof ApprovalDecisionRequestSchema>;
export type ApprovalDecisionResponse = z.infer<typeof ApprovalDecisionResponseSchema>;
