import { formatCents, type NewEvent, type RunOutcome, type StoredEvent } from '@console/shared';
import type { HumanDecision } from '../runs/approval-desk.js';
import type { ToolResult } from '../tools/tool.js';
import { findInjectionSignals } from './injection-guard.js';
import type { RunAgentOptions, RunContext, ToolCallStep } from './run-agent-types.js';
import type { SpendLimitFailure } from './spend-limits.js';
import { readStopReason } from './stop-signal.js';

const TOOL_NOT_AVAILABLE_MESSAGE = 'issue_refund cannot run without the approval gate.';
const REFUND_BLOCKED_MESSAGE = 'The refund was blocked: no matching approval was found.';
const APPROVAL_EXPIRED_MESSAGE = 'No decision was made in time. No refund was issued.';
const INCOMPLETE_TURN_MESSAGE = 'The model turn ended without a tool call or a finish step.';
const STEP_LIMIT_MESSAGE = 'The run reached its limit of model calls.';
const DAILY_BUDGET_MESSAGE = "Today's model budget is used up.";
export const PROVIDER_ERROR_MESSAGE = 'The model provider failed.';

export async function appendGuardFlags(
  options: RunAgentOptions,
  callId: string,
  content: string,
): Promise<void> {
  const phrases = findInjectionSignals(content);
  if (phrases.length === 0) {
    return;
  }
  await appendEvent(options, {
    type: 'guard_flagged',
    callId,
    guardName: 'injection_suspected',
    detail: `Matched: ${phrases.join(', ')}`,
  });
}

export async function appendTextStep(
  context: RunContext,
  modelCallId: string,
  text: string,
): Promise<void> {
  await appendEvent(context.options, {
    type: 'token_chunk',
    callId: modelCallId,
    text,
  });
  context.messages.push({ role: 'assistant', text });
}

export async function appendRunStarted(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_started',
    scenarioId: options.scenarioId,
    mode: options.mode ?? 'demo',
    retryOf: options.retryOf,
  });
}

export async function appendModelCall(
  options: RunAgentOptions,
  callId: string,
  step: number,
): Promise<void> {
  await appendEvent(options, {
    type: 'model_call',
    callId,
    step,
    providerName: options.modelProvider.providerName,
  });
}

export async function appendToolCall(
  options: RunAgentOptions,
  toolCall: ToolCallStep,
): Promise<void> {
  await appendEvent(options, {
    type: 'tool_call',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    arguments: toolCall.arguments,
  });
}

export async function appendToolResult(
  options: RunAgentOptions,
  toolCall: ToolCallStep,
  result: ToolResult,
): Promise<void> {
  if (result.ok) {
    await appendEvent(options, {
      type: 'tool_result',
      callId: toolCall.callId,
      toolName: toolCall.toolName,
      ok: true,
      output: result.output,
      errorMessage: null,
    });
    return;
  }
  await appendEvent(options, {
    type: 'tool_result',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    ok: false,
    output: null,
    errorMessage: result.errorMessage,
  });
}

export async function appendCompleted(
  options: RunAgentOptions,
  outcome: RunOutcome,
  summary: string,
): Promise<void> {
  await appendEvent(options, {
    type: 'run_completed',
    outcome,
    summary,
  });
}

export async function appendInterrupted(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_interrupted',
    reason: readStopReason(options.signal),
  });
}

export async function appendToolUnavailable(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'tool_not_available',
    message: TOOL_NOT_AVAILABLE_MESSAGE,
  });
}

export async function appendIncompleteTurn(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'incomplete_turn',
    message: INCOMPLETE_TURN_MESSAGE,
  });
}

export type ApprovalRequestDetails = {
  approvalId: string;
  callId: string;
  chargeId: string;
  proposedAmountCents: number;
  maxAllowedAmountCents: number;
  policySummary: string;
  agentReasoning: string;
};

export async function appendApprovalRequested(
  options: RunAgentOptions,
  details: ApprovalRequestDetails,
): Promise<void> {
  await appendEvent(options, { type: 'approval_requested', ...details });
}

export async function appendApprovalDecided(
  options: RunAgentOptions,
  request: { approvalId: string; proposedAmountCents: number },
  humanDecision: HumanDecision,
): Promise<void> {
  if (humanDecision.decision === 'rejected') {
    await appendEvent(options, {
      type: 'approval_decided',
      approvalId: request.approvalId,
      decision: 'rejected',
      edited: false,
      originalAmountCents: request.proposedAmountCents,
      finalAmountCents: null,
      rejectionReason: humanDecision.rejectionReason,
    });
    return;
  }
  await appendEvent(options, {
    type: 'approval_decided',
    approvalId: request.approvalId,
    decision: 'approved',
    edited: humanDecision.finalAmountCents !== request.proposedAmountCents,
    originalAmountCents: request.proposedAmountCents,
    finalAmountCents: humanDecision.finalAmountCents,
    rejectionReason: null,
  });
}

export async function appendRefundIssued(
  options: RunAgentOptions,
  amountCents: number,
): Promise<void> {
  await appendCompleted(
    options,
    'refund_issued',
    `Refund of ${formatCents(amountCents)} issued (mock). No real money moved.`,
  );
}

export async function appendRejectedByHuman(options: RunAgentOptions): Promise<void> {
  await appendCompleted(
    options,
    'rejected_by_human',
    'The refund was rejected. No refund was issued.',
  );
}

export async function appendApprovalExpired(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'approval_expired',
    message: APPROVAL_EXPIRED_MESSAGE,
  });
}

export async function appendRefundBlocked(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'refund_blocked',
    message: REFUND_BLOCKED_MESSAGE,
  });
}

export async function appendSpendLimitFailure(
  options: RunAgentOptions,
  spendLimitFailure: SpendLimitFailure,
): Promise<void> {
  if (spendLimitFailure === 'step_limit_reached') {
    await appendEvent(options, {
      type: 'run_failed',
      errorCode: 'step_limit_reached',
      message: STEP_LIMIT_MESSAGE,
    });
    return;
  }
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'daily_budget_exhausted',
    message: DAILY_BUDGET_MESSAGE,
  });
}

export async function appendProviderError(options: RunAgentOptions, error: unknown): Promise<void> {
  options.reportError?.(error);
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'provider_error',
    message: PROVIDER_ERROR_MESSAGE,
  });
}

function appendEvent(options: RunAgentOptions, event: NewEvent): Promise<StoredEvent> {
  return options.eventStore.appendEvent(options.runId, event);
}
