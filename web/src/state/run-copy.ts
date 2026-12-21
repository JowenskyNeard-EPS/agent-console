import { formatCents, type JsonValue, type RunOutcome, type StoredEvent } from '@console/shared';
import type { RunUiState } from './run-state.js';

export const GUARD_NOTICE =
  'Instruction ignored: text inside a tool result tried to change the task.';

export const NO_REFUND_TEXT = 'No refund was issued in this run.';
export const REFUND_BEFORE_STOP_TEXT = 'A refund was issued before the run stopped.';
export const APPROVAL_CANCELLED_TEXT = 'Approval cancelled.';

const TOOL_NOT_AVAILABLE_CAUSE = 'The refund tool is not available yet, so no refund was sent.';
const INCOMPLETE_TURN_CAUSE = 'The agent stopped before finishing its turn.';
const PROVIDER_ERROR_CAUSE = 'The model could not complete the run.';
const SERVER_RESTARTED_CAUSE = 'The server restarted before this run finished.';
const APPROVAL_EXPIRED_CAUSE = 'No decision was made in time, so no refund was sent.';
const REFUND_BLOCKED_CAUSE = 'The refund was blocked because no matching approval was found.';
const UNKNOWN_FAILURE_CAUSE = 'The run failed.';

export type AgentMessageView = {
  callId: string;
  text: string;
};

export function buildAgentMessages(events: StoredEvent[]): AgentMessageView[] {
  const messages: AgentMessageView[] = [];
  for (const event of events) {
    if (event.type !== 'token_chunk') {
      continue;
    }
    appendChunk(messages, event.callId, event.text);
  }
  return messages;
}

export function guardNoticeText(events: StoredEvent[]): string | null {
  for (const event of events) {
    if (event.type === 'guard_flagged') {
      return GUARD_NOTICE;
    }
  }
  return null;
}

export function outcomeSummaryText(events: StoredEvent[]): string | null {
  const completed = findCompleted(events);
  if (completed === null) {
    return null;
  }
  return outcomeLine(completed.outcome, amountCentsForOutcome(events, completed.outcome));
}

function outcomeLine(outcome: RunOutcome, amountCents: number): string {
  const amount = formatCents(amountCents);
  switch (outcome) {
    case 'refund_issued':
      return `Refund of ${amount} issued (mock). No real money moved.`;
    case 'credit_proposed':
      return `Credit of ${amount} proposed. No real money moved.`;
    case 'rejected_by_human':
      return 'You rejected the refund. No refund was issued.';
    case 'no_action':
      return 'No action taken.';
    default: {
      const unexpected: never = outcome;
      return unexpected;
    }
  }
}

export function failureCauseText(errorCode: string): string {
  if (errorCode === 'tool_not_available') {
    return TOOL_NOT_AVAILABLE_CAUSE;
  }
  if (errorCode === 'incomplete_turn') {
    return INCOMPLETE_TURN_CAUSE;
  }
  if (errorCode === 'provider_error') {
    return PROVIDER_ERROR_CAUSE;
  }
  if (errorCode === 'server_restarted') {
    return SERVER_RESTARTED_CAUSE;
  }
  if (errorCode === 'approval_expired') {
    return APPROVAL_EXPIRED_CAUSE;
  }
  if (errorCode === 'refund_blocked') {
    return REFUND_BLOCKED_CAUSE;
  }
  return UNKNOWN_FAILURE_CAUSE;
}

export function runFailureText(events: StoredEvent[]): string | null {
  const failed = findFailed(events);
  if (failed === null) {
    return null;
  }
  return failureCauseText(failed.errorCode);
}

export function refundStatusText(events: StoredEvent[]): string {
  if (hasIssuedRefund(events)) {
    return REFUND_BEFORE_STOP_TEXT;
  }
  return NO_REFUND_TEXT;
}

export function isApprovalCancelled(events: StoredEvent[]): boolean {
  if (!hasPendingApproval(events)) {
    return false;
  }
  const last = events[events.length - 1];
  return last?.type === 'run_interrupted';
}

export function announcementFor(state: RunUiState, events: StoredEvent[]): string {
  switch (state) {
    case 'idle':
      return '';
    case 'thinking':
      return 'Agent is working.';
    case 'streaming':
      return 'Agent is responding.';
    case 'awaiting_approval':
      return approvalAnnouncement(events);
    case 'done':
      return doneAnnouncement(events);
    case 'interrupted':
      return 'Run stopped.';
    case 'error':
      return errorAnnouncement(events);
    default: {
      const unexpected: never = state;
      return unexpected;
    }
  }
}

export function pendingApproval(
  events: StoredEvent[],
): (StoredEvent & { type: 'approval_requested' }) | null {
  let pending: (StoredEvent & { type: 'approval_requested' }) | null = null;
  for (const event of events) {
    if (event.type === 'approval_requested') {
      pending = event;
    }
    if (event.type === 'approval_decided') {
      pending = null;
    }
  }
  return pending;
}

function appendChunk(messages: AgentMessageView[], callId: string, text: string): void {
  const existing = findMessage(messages, callId);
  if (existing === undefined) {
    messages.push({ callId, text });
    return;
  }
  existing.text += text;
}

function findMessage(messages: AgentMessageView[], callId: string): AgentMessageView | undefined {
  for (const message of messages) {
    if (message.callId === callId) {
      return message;
    }
  }
  return undefined;
}

function findCompleted(events: StoredEvent[]): (StoredEvent & { type: 'run_completed' }) | null {
  for (const event of events) {
    if (event.type === 'run_completed') {
      return event;
    }
  }
  return null;
}

function findFailed(events: StoredEvent[]): (StoredEvent & { type: 'run_failed' }) | null {
  for (const event of events) {
    if (event.type === 'run_failed') {
      return event;
    }
  }
  return null;
}

function amountCentsForOutcome(events: StoredEvent[], outcome: RunOutcome): number {
  if (outcome === 'refund_issued') {
    return refundAmountCents(events);
  }
  if (outcome === 'credit_proposed') {
    return proposedAmountCents(events);
  }
  return 0;
}

function refundAmountCents(events: StoredEvent[]): number {
  const fromDecision = approvedAmountCents(events);
  if (fromDecision !== null) {
    return fromDecision;
  }
  const fromCall = toolAmountCents(events, 'issue_refund');
  if (fromCall !== null) {
    return fromCall;
  }
  return 0;
}

function proposedAmountCents(events: StoredEvent[]): number {
  const request = pendingApproval(events) ?? latestApprovalRequest(events);
  if (request === null) {
    return 0;
  }
  return request.proposedAmountCents;
}

function approvedAmountCents(events: StoredEvent[]): number | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event?.type === 'approval_decided' && event.finalAmountCents !== null) {
      return event.finalAmountCents;
    }
  }
  return null;
}

function latestApprovalRequest(
  events: StoredEvent[],
): (StoredEvent & { type: 'approval_requested' }) | null {
  let latest: (StoredEvent & { type: 'approval_requested' }) | null = null;
  for (const event of events) {
    if (event.type === 'approval_requested') {
      latest = event;
    }
  }
  return latest;
}

function toolAmountCents(events: StoredEvent[], toolName: 'issue_refund'): number | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event?.type === 'tool_call' && event.toolName === toolName) {
      return readAmountCents(event.arguments.amountCents);
    }
  }
  return null;
}

function readAmountCents(value: JsonValue | undefined): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return null;
  }
  return value;
}

function hasIssuedRefund(events: StoredEvent[]): boolean {
  for (const event of events) {
    if (event.type === 'tool_result' && event.toolName === 'issue_refund' && event.ok) {
      return true;
    }
  }
  return false;
}

function hasPendingApproval(events: StoredEvent[]): boolean {
  return pendingApproval(events) !== null;
}

function approvalAnnouncement(events: StoredEvent[]): string {
  const request = pendingApproval(events);
  if (request === null) {
    return 'Approval needed.';
  }
  const amount = formatCents(request.proposedAmountCents);
  return `Approval needed: refund of ${amount} on charge ${request.chargeId}.`;
}

function doneAnnouncement(events: StoredEvent[]): string {
  const summary = outcomeSummaryText(events);
  if (summary === null) {
    return 'Run complete.';
  }
  return `Run complete. ${summary}`;
}

function errorAnnouncement(events: StoredEvent[]): string {
  const cause = runFailureText(events);
  if (cause === null) {
    return 'Run failed.';
  }
  return `Run failed. ${cause}`;
}
