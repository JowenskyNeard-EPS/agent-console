import { formatCents, type StoredEvent } from '@console/shared';
import type { DecideApprovalResult } from '../api/run-client.js';

export const EDIT_AMOUNT_LABEL = 'Edit amount';
export const APPROVE_EDITED_LABEL = 'Approve edited amount';
export const REJECT_LABEL = 'Reject';
export const CONFIRM_REJECT_LABEL = 'Confirm reject';
export const CANCEL_LABEL = 'Cancel';
export const AMOUNT_FIELD_LABEL = 'Refund amount in dollars';
export const REASON_FIELD_LABEL = 'Reason (optional)';
export const INVALID_AMOUNT_TEXT = 'Not allowed: enter an amount in dollars and cents, like 30.00.';

// Up to $9,999,999.99. Far above any charge, but stops runaway input.
export const MAX_AMOUNT_TEXT_LENGTH = 10;
const MAX_DOLLAR_DIGITS = 7;

type DecisionFailureReason = Extract<DecideApprovalResult, { ok: false }>['reason'];

export function approveLabel(amountCents: number): string {
  return `Approve ${formatCents(amountCents)}`;
}

// The agent can ask for more than policy allows. The server would refuse that amount, so the card
// says so up front and steers to Edit amount.
export function isOverPolicyLimit(approval: {
  proposedAmountCents: number;
  maxAllowedAmountCents: number;
}): boolean {
  return approval.proposedAmountCents > approval.maxAllowedAmountCents;
}

export function overLimitText(maxAllowedAmountCents: number): string {
  return `The agent asked for more than the policy allows. The most you can approve is ${formatCents(maxAllowedAmountCents)}.`;
}

export function maximumAllowedText(maxAllowedAmountCents: number): string {
  return `Maximum allowed: ${formatCents(maxAllowedAmountCents)}`;
}

// A plain text field, not type="number", so the scroll wheel and arrow keys never change the
// amount. Each keystroke must still read as dollars and cents being typed: digits, then at most
// one point and two decimals. Anything else is ignored and the field keeps its last value.
export function isAmountDraft(text: string): boolean {
  if (text.length > MAX_AMOUNT_TEXT_LENGTH) {
    return false;
  }
  const [dollarText = '', centText, ...extraParts] = text.split('.');
  if (extraParts.length > 0) {
    return false;
  }
  if (!isDigitsOnly(dollarText) || dollarText.length > MAX_DOLLAR_DIGITS) {
    return false;
  }
  if (centText === undefined) {
    return true;
  }
  return isDigitsOnly(centText) && centText.length <= 2;
}

function isDigitsOnly(text: string): boolean {
  return /^\d*$/.test(text);
}

// Dollars are typed as text and turned into whole cents without floating point math.
// It takes every finished draft the field allows: "30.", ".5" and "30.50" all count, so the field
// never lets someone type an amount that is then refused. Only "" and "." have no amount.
export function parseDollarsToCents(text: string): number | null {
  const trimmed = text.trim();
  if (!isAmountDraft(trimmed)) {
    return null;
  }
  const [dollarText = '', centText = ''] = trimmed.split('.');
  if (dollarText.length === 0 && centText.length === 0) {
    return null;
  }
  const dollars = Number(dollarText.padStart(1, '0'));
  const cents = Number(centText.padEnd(2, '0'));
  return dollars * 100 + cents;
}

export function formatCentsForInput(amountCents: number): string {
  const dollars = Math.floor(amountCents / 100);
  const cents = String(amountCents % 100).padStart(2, '0');
  return `${dollars}.${cents}`;
}

export function decisionErrorText(
  reason: DecisionFailureReason,
  maxAllowedAmountCents: number,
): string {
  switch (reason) {
    case 'amount_not_allowed':
      return `Not allowed: the amount must be between $0.01 and ${formatCents(maxAllowedAmountCents)}.`;
    case 'not_pending':
      return 'Not allowed: this approval is no longer open.';
    case 'not_found':
      return 'This run was not found.';
    case 'live_session_required':
      return 'Not allowed: only the browser that opened the live model can decide this approval.';
    case 'failed':
      return 'The decision could not be sent. Try again.';
    default: {
      const unexpected: never = reason;
      return unexpected;
    }
  }
}

export function decisionSummaryText(events: StoredEvent[]): string | null {
  const decision = latestDecision(events);
  if (decision === null) {
    return null;
  }
  if (decision.decision === 'rejected') {
    const reasonText = rejectionReasonText(decision.rejectionReason);
    return `You rejected the refund. Reason: ${reasonText}.`;
  }
  const originalAmount = formatCents(decision.originalAmountCents);
  const finalAmount = formatCents(decision.finalAmountCents ?? decision.originalAmountCents);
  if (decision.edited) {
    return `You changed the refund from ${originalAmount} to ${finalAmount} and approved it.`;
  }
  return `You approved a ${finalAmount} refund.`;
}

function rejectionReasonText(rejectionReason: string | null): string {
  if (rejectionReason === null) {
    return 'none given';
  }
  const trimmed = rejectionReason.trim();
  if (trimmed.length === 0) {
    return 'none given';
  }
  return trimmed.replace(/[.\s]+$/, '');
}

function latestDecision(
  events: StoredEvent[],
): (StoredEvent & { type: 'approval_decided' }) | null {
  let latest: (StoredEvent & { type: 'approval_decided' }) | null = null;
  for (const event of events) {
    if (event.type === 'approval_decided') {
      latest = event;
    }
  }
  return latest;
}
