import { z } from 'zod';

export const EVENT_SCHEMA_VERSION = 1;

export const TERMINAL_EVENT_TYPES = ['run_completed', 'run_failed', 'run_interrupted'] as const;

export function isTerminalEventType(eventType: string): boolean {
  for (const terminalEventType of TERMINAL_EVENT_TYPES) {
    if (terminalEventType === eventType) {
      return true;
    }
  }
  return false;
}

const envelopeFields = {
  v: z.literal(EVENT_SCHEMA_VERSION),
  runId: z.string().min(1),
  id: z.number().int().positive(),
  at: z.iso.datetime(),
};

const amountCentsSchema = z.number().int().nonnegative();

export const ToolNameSchema = z.enum(['lookup_charge', 'check_refund_policy', 'issue_refund']);
export type ToolName = z.infer<typeof ToolNameSchema>;

export const JsonValueSchema = z.json();
export type JsonValue = z.infer<typeof JsonValueSchema>;

export const RunOutcomeSchema = z.enum([
  'refund_issued',
  'credit_proposed',
  'no_action',
  'rejected_by_human',
]);
export type RunOutcome = z.infer<typeof RunOutcomeSchema>;

const runStartedBodyFields = {
  type: z.literal('run_started'),
  scenarioId: z.string(),
  mode: z.enum(['demo', 'live']),
  retryOf: z.string().nullable(),
};

const modelCallBodyFields = {
  type: z.literal('model_call'),
  callId: z.string(),
  step: z.number().int().min(1),
  providerName: z.string(),
};

const tokenChunkBodyFields = {
  type: z.literal('token_chunk'),
  callId: z.string(),
  text: z.string().min(1),
};

const toolCallBodyFields = {
  type: z.literal('tool_call'),
  callId: z.string(),
  toolName: ToolNameSchema,
  arguments: z.record(z.string(), JsonValueSchema),
};

const toolResultBodyFields = {
  type: z.literal('tool_result'),
  callId: z.string(),
  toolName: ToolNameSchema,
  ok: z.boolean(),
  output: JsonValueSchema.nullable(),
  errorMessage: z.string().nullable(),
};

const approvalRequestedBodyFields = {
  type: z.literal('approval_requested'),
  approvalId: z.string(),
  callId: z.string(),
  chargeId: z.string(),
  proposedAmountCents: amountCentsSchema,
  maxAllowedAmountCents: amountCentsSchema,
  policySummary: z.string(),
  agentReasoning: z.string(),
};

const approvalDecidedBodyFields = {
  type: z.literal('approval_decided'),
  approvalId: z.string(),
  decision: z.enum(['approved', 'rejected']),
  edited: z.boolean(),
  originalAmountCents: amountCentsSchema,
  finalAmountCents: amountCentsSchema.nullable(),
  rejectionReason: z.string().nullable(),
};

const runInterruptedBodyFields = {
  type: z.literal('run_interrupted'),
  // live_window_closed: the live window ended while the run was going, so the server stopped it.
  reason: z.enum(['user_stop', 'server_restart', 'live_window_closed']),
};

const runFailedBodyFields = {
  type: z.literal('run_failed'),
  errorCode: z.string(),
  message: z.string(),
};

const runCompletedBodyFields = {
  type: z.literal('run_completed'),
  outcome: RunOutcomeSchema,
  summary: z.string(),
};

const guardFlaggedBodyFields = {
  type: z.literal('guard_flagged'),
  callId: z.string().nullable(),
  guardName: z.literal('injection_suspected'),
  detail: z.string(),
};

function isConsistentToolResult(toolResult: {
  ok: boolean;
  output: unknown;
  errorMessage: string | null;
}): boolean {
  if (toolResult.ok) {
    return toolResult.errorMessage === null;
  }
  if (toolResult.errorMessage === null || toolResult.errorMessage.length === 0) {
    return false;
  }
  return toolResult.output === null;
}

function isConsistentApprovalDecision(approval: {
  decision: 'approved' | 'rejected';
  edited: boolean;
  originalAmountCents: number;
  finalAmountCents: number | null;
  rejectionReason: string | null;
}): boolean {
  if (approval.decision === 'rejected') {
    return approval.finalAmountCents === null && !approval.edited;
  }
  if (approval.finalAmountCents === null || approval.rejectionReason !== null) {
    return false;
  }
  const amountChanged = approval.finalAmountCents !== approval.originalAmountCents;
  return approval.edited === amountChanged;
}

const runStartedNewEventSchema = z.strictObject(runStartedBodyFields);
const modelCallNewEventSchema = z.strictObject(modelCallBodyFields);
const tokenChunkNewEventSchema = z.strictObject(tokenChunkBodyFields);
const toolCallNewEventSchema = z.strictObject(toolCallBodyFields);
const toolResultNewEventSchema = z
  .strictObject(toolResultBodyFields)
  .refine(isConsistentToolResult, 'Tool result fields do not match ok');
const approvalRequestedNewEventSchema = z.strictObject(approvalRequestedBodyFields);
const approvalDecidedNewEventSchema = z
  .strictObject(approvalDecidedBodyFields)
  .refine(isConsistentApprovalDecision, 'Approval decision fields disagree');
const runInterruptedNewEventSchema = z.strictObject(runInterruptedBodyFields);
const runFailedNewEventSchema = z.strictObject(runFailedBodyFields);
const runCompletedNewEventSchema = z.strictObject(runCompletedBodyFields);
const guardFlaggedNewEventSchema = z.strictObject(guardFlaggedBodyFields);

const runStartedStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...runStartedBodyFields,
});
const modelCallStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...modelCallBodyFields,
});
const tokenChunkStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...tokenChunkBodyFields,
});
const toolCallStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...toolCallBodyFields,
});
const toolResultStoredEventSchema = z
  .strictObject({ ...envelopeFields, ...toolResultBodyFields })
  .refine(isConsistentToolResult, 'Tool result fields do not match ok');
const approvalRequestedStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...approvalRequestedBodyFields,
});
const approvalDecidedStoredEventSchema = z
  .strictObject({ ...envelopeFields, ...approvalDecidedBodyFields })
  .refine(isConsistentApprovalDecision, 'Approval decision fields disagree');
const runInterruptedStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...runInterruptedBodyFields,
});
const runFailedStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...runFailedBodyFields,
});
const runCompletedStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...runCompletedBodyFields,
});
const guardFlaggedStoredEventSchema = z.strictObject({
  ...envelopeFields,
  ...guardFlaggedBodyFields,
});

export const NewEventSchema = z.discriminatedUnion('type', [
  runStartedNewEventSchema,
  modelCallNewEventSchema,
  tokenChunkNewEventSchema,
  toolCallNewEventSchema,
  toolResultNewEventSchema,
  approvalRequestedNewEventSchema,
  approvalDecidedNewEventSchema,
  runInterruptedNewEventSchema,
  runFailedNewEventSchema,
  runCompletedNewEventSchema,
  guardFlaggedNewEventSchema,
]);

export const StoredEventSchema = z.discriminatedUnion('type', [
  runStartedStoredEventSchema,
  modelCallStoredEventSchema,
  tokenChunkStoredEventSchema,
  toolCallStoredEventSchema,
  toolResultStoredEventSchema,
  approvalRequestedStoredEventSchema,
  approvalDecidedStoredEventSchema,
  runInterruptedStoredEventSchema,
  runFailedStoredEventSchema,
  runCompletedStoredEventSchema,
  guardFlaggedStoredEventSchema,
]);

export type NewEvent = z.infer<typeof NewEventSchema>;
export type StoredEvent = z.infer<typeof StoredEventSchema>;

export type UnreadableEvent = {
  id: number;
  rawPayload: string;
  reason: string;
};

export type ReadEventResult =
  { kind: 'event'; event: StoredEvent } | { kind: 'unreadable'; unreadable: UnreadableEvent };

export function parseStoredEvent(
  rawEvent: unknown,
): { ok: true; event: StoredEvent } | { ok: false; reason: string } {
  const parsed = StoredEventSchema.safeParse(rawEvent);
  if (parsed.success) {
    return { ok: true, event: parsed.data };
  }
  return { ok: false, reason: parsed.error.message };
}
