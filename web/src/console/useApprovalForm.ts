import type { ApprovalDecisionRequest } from '@console/shared';
import { useRef, useState } from 'react';
import {
  decisionErrorText,
  formatCentsForInput,
  INVALID_AMOUNT_TEXT,
  isAmountDraft,
  isOverPolicyLimit,
  parseDollarsToCents,
} from '../state/approval-copy.js';
import type {
  ApprovalForm,
  ApprovalRequestEvent,
  CardStep,
  DecideApproval,
  FocusRequest,
  FocusTarget,
  RequestFocus,
  Submission,
} from './approval-form-types.js';

export function useApprovalForm(
  approval: ApprovalRequestEvent,
  onDecide: DecideApproval,
): ApprovalForm {
  const [step, setStep] = useState<CardStep>('choosing');
  const [amountText, setAmountText] = useState(formatCentsForInput(startingAmountCents(approval)));
  const [reasonText, setReasonText] = useState('');
  const [focusRequest, setFocusRequest] = useState<FocusRequest>(null);
  const requestFocus: RequestFocus = (target) => setFocusRequest({ target });
  const decision = useDecisionSubmit(approval, onDecide, requestFocus);

  function moveToStep(nextStep: CardStep, target: FocusTarget): void {
    setStep(nextStep);
    decision.setErrorText(null);
    requestFocus(target);
  }

  function closeStep(): void {
    moveToStep('choosing', step === 'editing' ? 'edit' : 'reject');
  }

  return {
    step,
    submission: decision.submission,
    errorText: decision.errorText,
    amountText,
    reasonText,
    changeAmountText: (text) => {
      if (isAmountDraft(text)) {
        setAmountText(text);
      }
    },
    setReasonText,
    toggleStep: (pressedStep) => {
      if (step === pressedStep) {
        closeStep();
        return;
      }
      moveToStep(pressedStep, pressedStep === 'editing' ? 'amount' : 'reason');
    },
    closeStep,
    approveProposed: () =>
      decision.submit({ approvalId: approval.approvalId, decision: 'approved' }),
    approveEdited: () => decision.submitEditedAmount(amountText),
    confirmReject: () => decision.submitRejection(reasonText),
    focusRequest,
  };
}

// Over the limit, the field starts at the maximum, so Edit amount then Confirm approves it.
function startingAmountCents(approval: ApprovalRequestEvent): number {
  if (isOverPolicyLimit(approval)) {
    return approval.maxAllowedAmountCents;
  }
  return approval.proposedAmountCents;
}

type DecisionSubmit = {
  submission: Submission;
  errorText: string | null;
  setErrorText: (text: string | null) => void;
  submit: (request: ApprovalDecisionRequest) => void;
  submitEditedAmount: (amountText: string) => void;
  submitRejection: (reasonText: string) => void;
};

function useDecisionSubmit(
  approval: ApprovalRequestEvent,
  onDecide: DecideApproval,
  requestFocus: RequestFocus,
): DecisionSubmit {
  const [submission, setSubmission] = useState<Submission>('idle');
  const [errorText, setErrorText] = useState<string | null>(null);
  // A ref, not state, so a second press before the next render is ignored.
  const isSubmittingRef = useRef(false);

  function showError(text: string): void {
    setErrorText(text);
    requestFocus('error');
  }

  async function send(request: ApprovalDecisionRequest): Promise<void> {
    if (isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setSubmission('submitting');
    setErrorText(null);
    const result = await onDecide(request);
    if (result.ok) {
      setSubmission('sent');
      return;
    }
    showError(decisionErrorText(result.reason, approval.maxAllowedAmountCents));
    if (result.reason === 'not_pending') {
      setSubmission('closed');
      return;
    }
    isSubmittingRef.current = false;
    setSubmission('idle');
  }

  return {
    submission,
    errorText,
    setErrorText,
    submit: (request) => {
      void send(request);
    },
    submitEditedAmount: (amountText) => {
      const checked = checkEditedAmount(amountText, approval.maxAllowedAmountCents);
      if (!checked.ok) {
        showError(checked.errorText);
        return;
      }
      void send({
        approvalId: approval.approvalId,
        decision: 'approved',
        amountCents: checked.amountCents,
      });
    },
    submitRejection: (reasonText) => {
      void send({
        approvalId: approval.approvalId,
        decision: 'rejected',
        rejectionReason: optionalReason(reasonText),
      });
    },
  };
}

// The client only checks the format. The server decides whether the amount is allowed.
function checkEditedAmount(
  amountText: string,
  maxAllowedAmountCents: number,
): { ok: true; amountCents: number } | { ok: false; errorText: string } {
  const amountCents = parseDollarsToCents(amountText);
  if (amountCents === null) {
    return { ok: false, errorText: INVALID_AMOUNT_TEXT };
  }
  if (amountCents < 1) {
    return { ok: false, errorText: decisionErrorText('amount_not_allowed', maxAllowedAmountCents) };
  }
  return { ok: true, amountCents };
}

function optionalReason(reasonText: string): string | null {
  const trimmedReason = reasonText.trim();
  if (trimmedReason.length === 0) {
    return null;
  }
  return trimmedReason;
}
