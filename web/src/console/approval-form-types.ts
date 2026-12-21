import type { ApprovalDecisionRequest, StoredEvent } from '@console/shared';
import type { RefObject } from 'react';
import type { DecideApprovalResult } from '../api/run-client.js';

export type ApprovalRequestEvent = StoredEvent & { type: 'approval_requested' };

export type DecideApproval = (decision: ApprovalDecisionRequest) => Promise<DecideApprovalResult>;

export type CardStep = 'choosing' | 'editing' | 'rejecting';

// "sent" keeps the buttons disabled until the approval_decided event replaces the card.
// "closed" keeps them disabled after the server says the approval is no longer open.
export type Submission = 'idle' | 'submitting' | 'sent' | 'closed';

export type ApprovalForm = {
  step: CardStep;
  submission: Submission;
  errorText: string | null;
  amountText: string;
  reasonText: string;
  changeAmountText: (text: string) => void;
  setReasonText: (text: string) => void;
  toggleStep: (step: 'editing' | 'rejecting') => void;
  closeStep: () => void;
  approveProposed: () => void;
  approveEdited: () => void;
  confirmReject: () => void;
  focusRequest: FocusRequest;
};

export type FormRefs = {
  editButtonRef: RefObject<HTMLButtonElement | null>;
  rejectButtonRef: RefObject<HTMLButtonElement | null>;
  amountFieldRef: RefObject<HTMLInputElement | null>;
  reasonFieldRef: RefObject<HTMLInputElement | null>;
  errorRef: RefObject<HTMLParagraphElement | null>;
};

export type FocusTarget = 'error' | 'amount' | 'reason' | 'edit' | 'reject';

// A new object for every request, so asking for the same target twice still moves focus.
export type FocusRequest = { target: FocusTarget } | null;

export type RequestFocus = (target: FocusTarget) => void;
