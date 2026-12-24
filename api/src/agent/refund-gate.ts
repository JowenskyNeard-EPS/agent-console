import {
  IssueRefundArgumentsSchema,
  checkRefundPolicy,
  findCharge,
  type Charge,
  type RefundPolicyResult,
} from '@console/shared';
import type { ApprovalWait, HumanDecision } from '../runs/approval-desk.js';
import { issueApprovedRefund } from '../tools/issue-refund.js';
import { invalidArguments, type ToolResult } from '../tools/tool.js';
import type { RunContext, ToolCallStep } from './run-agent-types.js';
import {
  appendApprovalDecided,
  appendApprovalExpired,
  appendApprovalRequested,
  appendInterrupted,
  appendRefundBlocked,
  appendRefundIssued,
  appendRejectedByHuman,
  appendToolResult,
  appendToolUnavailable,
  type ApprovalRequestDetails,
} from './run-events.js';
import { NO_LOOKUP_MESSAGE, readSuccessfulChargeLookup } from './refund-evidence.js';
import { isStopRequested } from './stop-signal.js';
import { recordToolResult } from './tool-results.js';

const NO_REASONING_TEXT = 'No reasoning given.';

type RefundProposal =
  { ok: true; details: ApprovalRequestDetails } | { ok: false; failure: ToolResult };

// The model can only propose a refund. Policy code sets the limit and a human decides.
export async function executeRefundProposal(
  context: RunContext,
  toolCall: ToolCallStep,
): Promise<'stop' | 'next_turn'> {
  const proposal = await readRefundProposal(context, toolCall);
  if (!proposal.ok) {
    await recordToolResult(context, toolCall, proposal.failure);
    return 'next_turn';
  }
  const approvalDesk = context.options.approvalDesk;
  if (approvalDesk === undefined) {
    await appendToolUnavailable(context.options);
    return 'stop';
  }
  await appendApprovalRequested(context.options, proposal.details);
  const wait = await approvalDesk.waitForDecision(
    {
      runId: context.options.runId,
      approvalId: proposal.details.approvalId,
      proposedAmountCents: proposal.details.proposedAmountCents,
      maxAllowedAmountCents: proposal.details.maxAllowedAmountCents,
    },
    context.options.signal,
  );
  return finishApproval(context, toolCall, { details: proposal.details, wait });
}

async function readRefundProposal(
  context: RunContext,
  toolCall: ToolCallStep,
): Promise<RefundProposal> {
  const parsed = IssueRefundArgumentsSchema.safeParse(toolCall.arguments);
  if (!parsed.success) {
    return { ok: false, failure: invalidArguments(parsed.error) };
  }
  const charge = findCharge(parsed.data.chargeId);
  if (parsed.data.chargeId !== context.chargeId || charge === undefined) {
    return { ok: false, failure: { ok: false, errorMessage: 'Charge not found' } };
  }
  const options = context.options;
  if (!(await readSuccessfulChargeLookup(options.eventStore, options.runId, context.chargeId))) {
    return { ok: false, failure: { ok: false, errorMessage: NO_LOOKUP_MESSAGE } };
  }
  const policy = readRefundPolicy(charge, context.now);
  if (policy === undefined) {
    return { ok: false, failure: { ok: false, errorMessage: 'Charge data is invalid' } };
  }
  if (!policy.eligible) {
    const errorMessage = `Refund not allowed: ${policy.summary}`;
    return { ok: false, failure: { ok: false, errorMessage } };
  }
  const details: ApprovalRequestDetails = {
    approvalId: `approval_${toolCall.callId}`,
    callId: toolCall.callId,
    chargeId: charge.chargeId,
    proposedAmountCents: parsed.data.amountCents,
    maxAllowedAmountCents: policy.maxRefundCents,
    policySummary: policy.summary,
    agentReasoning: latestAgentText(context),
  };
  return { ok: true, details };
}

function readRefundPolicy(charge: Charge, now: string): RefundPolicyResult | undefined {
  try {
    return checkRefundPolicy({
      totalCents: charge.totalCents,
      refundedCents: charge.refundedCents,
      chargedAt: charge.chargedAt,
      now,
    });
  } catch {
    return undefined;
  }
}

async function finishApproval(
  context: RunContext,
  toolCall: ToolCallStep,
  approval: { details: ApprovalRequestDetails; wait: ApprovalWait },
): Promise<'stop'> {
  const wait = approval.wait;
  if (wait.kind === 'stopped') {
    await appendInterrupted(context.options);
    return 'stop';
  }
  if (wait.kind === 'expired') {
    await appendApprovalExpired(context.options);
    return 'stop';
  }
  await appendApprovalDecided(context.options, approval.details, wait.humanDecision);
  await applyHumanDecision(context, toolCall, wait.humanDecision);
  return 'stop';
}

async function applyHumanDecision(
  context: RunContext,
  toolCall: ToolCallStep,
  humanDecision: HumanDecision,
): Promise<void> {
  if (humanDecision.decision === 'rejected') {
    await appendRejectedByHuman(context.options);
    return;
  }
  if (isStopRequested(context.options.signal)) {
    await appendInterrupted(context.options);
    return;
  }
  const result = await issueApprovedRefund({
    eventStore: context.options.eventStore,
    runId: context.options.runId,
    callId: toolCall.callId,
    chargeId: context.chargeId,
  });
  await appendToolResult(context.options, toolCall, result);
  if (!result.ok) {
    await appendRefundBlocked(context.options);
    return;
  }
  await appendRefundIssued(context.options, humanDecision.finalAmountCents);
}

function latestAgentText(context: RunContext): string {
  for (let index = context.messages.length - 1; index >= 0; index -= 1) {
    const message = context.messages[index];
    if (message?.role === 'assistant') {
      return message.text;
    }
  }
  return NO_REASONING_TEXT;
}
