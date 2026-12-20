import type { StoredEvent } from '@console/shared';
import type { EventStore } from '../events/event-store.js';
import { toJsonValue, type ToolResult } from './tool.js';

export const NO_APPROVAL_MESSAGE = 'Refund needs an approved human decision.';

export type ApprovedRefund = {
  approvalId: string;
  chargeId: string;
  amountCents: number;
};

type ApprovalRequestedEvent = StoredEvent & { type: 'approval_requested' };
type ApprovalDecidedEvent = StoredEvent & { type: 'approval_decided' };

export type IssueRefundInput = {
  eventStore: EventStore;
  runId: string;
  callId: string;
  chargeId: string;
};

// The only way to refund. It re-reads the stored events, so nothing in memory can stand in for
// an approval_decided: approved event. Charge and amount come from the approval, not the model.
export async function issueApprovedRefund(input: IssueRefundInput): Promise<ToolResult> {
  const events = await readValidEvents(input.eventStore, input.runId);
  const approvedRefund = findApprovedRefund(events, input.callId);
  if (approvedRefund === null || approvedRefund.chargeId !== input.chargeId) {
    return { ok: false, errorMessage: NO_APPROVAL_MESSAGE };
  }
  const refund = await input.eventStore.recordRefund({
    runId: input.runId,
    callId: input.callId,
    chargeId: approvedRefund.chargeId,
    amountCents: approvedRefund.amountCents,
  });
  const output = {
    refundId: refund.refundId,
    chargeId: refund.chargeId,
    amountCents: refund.amountCents,
    mock: true,
  };
  return { ok: true, output: toJsonValue(output) };
}

export function findApprovedRefund(events: StoredEvent[], callId: string): ApprovedRefund | null {
  const request = findApprovalRequest(events, callId);
  if (request === null) {
    return null;
  }
  const decision = findFirstDecision(events, request.approvalId);
  if (decision === null || decision.decision !== 'approved') {
    return null;
  }
  const amountCents = decision.finalAmountCents;
  if (amountCents === null || amountCents < 1 || amountCents > request.maxAllowedAmountCents) {
    return null;
  }
  return { approvalId: request.approvalId, chargeId: request.chargeId, amountCents };
}

function findApprovalRequest(events: StoredEvent[], callId: string): ApprovalRequestedEvent | null {
  for (const event of events) {
    if (event.type === 'approval_requested' && event.callId === callId) {
      return event;
    }
  }
  return null;
}

function findFirstDecision(events: StoredEvent[], approvalId: string): ApprovalDecidedEvent | null {
  for (const event of events) {
    if (event.type === 'approval_decided' && event.approvalId === approvalId) {
      return event;
    }
  }
  return null;
}

async function readValidEvents(eventStore: EventStore, runId: string): Promise<StoredEvent[]> {
  const results = await eventStore.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const result of results) {
    if (result.kind === 'event') {
      events.push(result.event);
    }
  }
  return events;
}
