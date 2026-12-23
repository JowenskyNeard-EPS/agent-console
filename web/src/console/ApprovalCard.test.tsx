import type { ApprovalDecisionRequest } from '@console/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { DecideApprovalResult } from '../api/run-client.js';
import { storedEvent } from '../state/sample-events.js';
import { ApprovalCard, type ApprovalRequestEvent } from './ApprovalCard.js';

const OVER_LIMIT_TEXT =
  'The agent asked for more than the policy allows. The most you can approve is $30.00.';

function approvalEvent(
  proposedAmountCents: number,
  maxAllowedAmountCents: number,
): ApprovalRequestEvent {
  const event = storedEvent(5, {
    type: 'approval_requested',
    approvalId: 'approval_call_refund',
    callId: 'call_refund',
    chargeId: 'ch_5200',
    proposedAmountCents,
    maxAllowedAmountCents,
    policySummary: 'Within 60 days. Refund allowed up to $30.00.',
    agentReasoning: 'I propose the full $48.00 refund anyway.',
  });
  if (event.type !== 'approval_requested') {
    throw new Error('Expected an approval_requested event');
  }
  return event;
}

function cardChildIndex(element: Element | null): number {
  const card = document.querySelector('.approval-card');
  if (card === null || element === null) {
    return -1;
  }
  return Array.from(card.children).indexOf(element);
}

function renderCard(approval: ApprovalRequestEvent) {
  const decisions: ApprovalDecisionRequest[] = [];
  const onDecide = vi.fn((decision: ApprovalDecisionRequest): Promise<DecideApprovalResult> => {
    decisions.push(decision);
    return Promise.resolve({ ok: true });
  });
  render(
    <ApprovalCard
      approval={approval}
      customerMessage="I was charged twice."
      chargeLabel="$48.00, 12 days ago, ID ch_5200"
      headingRef={createRef<HTMLHeadingElement>()}
      hasPainted={false}
      onDecide={onDecide}
    />,
  );
  return { decisions, onDecide };
}

describe('ApprovalCard over the policy limit', () => {
  it('shows the notice above the buttons and disables Approve with a description', () => {
    renderCard(approvalEvent(4800, 3000));
    const notice = screen.getByText(OVER_LIMIT_TEXT);
    const approveButton = screen.getByRole('button', { name: 'Approve $48.00' });
    expect(approveButton).toBeDisabled();
    expect(approveButton).toHaveAttribute('aria-describedby', notice.id);
    expect(approveButton).toHaveAccessibleDescription(OVER_LIMIT_TEXT);
    expect(notice.closest('.notice')?.querySelector('.notice-icon')).not.toBeNull();
    const noticeIndex = cardChildIndex(notice.closest('.notice'));
    const buttonsIndex = cardChildIndex(approveButton.closest('.approval-actions'));
    expect(noticeIndex).toBeGreaterThan(-1);
    expect(noticeIndex).toBeLessThan(buttonsIndex);
  });

  it('makes Edit amount the primary action, prefilled with the maximum', async () => {
    const { decisions } = renderCard(approvalEvent(4800, 3000));
    const editButton = screen.getByRole('button', { name: 'Edit amount' });
    expect(editButton).toHaveClass('button--primary');
    expect(screen.getByRole('button', { name: 'Reject' })).toHaveClass('button--secondary');

    fireEvent.click(editButton);
    expect(screen.getByLabelText('Refund amount in dollars')).toHaveValue('30.00');
    fireEvent.click(screen.getByRole('button', { name: 'Approve edited amount' }));
    await waitFor(() => {
      expect(decisions).toEqual([
        { approvalId: 'approval_call_refund', decision: 'approved', amountCents: 3000 },
      ]);
    });
  });

  it('leaves Reject as it is', async () => {
    const { decisions } = renderCard(approvalEvent(4800, 3000));
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reject' }));
    await waitFor(() => {
      expect(decisions).toEqual([
        { approvalId: 'approval_call_refund', decision: 'rejected', rejectionReason: null },
      ]);
    });
  });
});

describe('ApprovalCard within the policy limit', () => {
  it('shows no notice and keeps Approve primary and enabled', async () => {
    const { decisions } = renderCard(approvalEvent(2400, 3000));
    expect(screen.queryByText(OVER_LIMIT_TEXT)).toBeNull();
    const approveButton = screen.getByRole('button', { name: 'Approve $24.00' });
    expect(approveButton).toBeEnabled();
    expect(approveButton).toHaveClass('button--primary');
    expect(approveButton).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('button', { name: 'Edit amount' })).toHaveClass('button--secondary');

    fireEvent.click(approveButton);
    await waitFor(() => {
      expect(decisions).toEqual([{ approvalId: 'approval_call_refund', decision: 'approved' }]);
    });
  });

  it('prefills Edit amount with the proposed amount', () => {
    renderCard(approvalEvent(2400, 3000));
    fireEvent.click(screen.getByRole('button', { name: 'Edit amount' }));
    expect(screen.getByLabelText('Refund amount in dollars')).toHaveValue('24.00');
  });

  it('treats a proposal equal to the maximum as within the limit', () => {
    renderCard(approvalEvent(3000, 3000));
    expect(screen.queryByText(OVER_LIMIT_TEXT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Approve $30.00' })).toBeEnabled();
  });
});
