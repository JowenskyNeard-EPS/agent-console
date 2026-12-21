import {
  formatCents,
  MAX_REJECTION_REASON_LENGTH,
  type ApprovalDecisionRequest,
  type StoredEvent,
} from '@console/shared';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type SyntheticEvent,
  type ReactElement,
  type RefObject,
} from 'react';
import type { DecideApprovalResult } from '../api/run-client.js';
import { Button } from '../components/Button.js';
import {
  AMOUNT_FIELD_LABEL,
  APPROVE_EDITED_LABEL,
  approveLabel,
  CANCEL_LABEL,
  CONFIRM_REJECT_LABEL,
  decisionErrorText,
  EDIT_AMOUNT_LABEL,
  formatCentsForInput,
  INVALID_AMOUNT_TEXT,
  isAmountDraft,
  MAX_AMOUNT_TEXT_LENGTH,
  maximumAllowedText,
  parseDollarsToCents,
  REASON_FIELD_LABEL,
  REJECT_LABEL,
} from '../state/approval-copy.js';
import { APPROVAL_HEADING } from './labels.js';

export type ApprovalRequestEvent = StoredEvent & { type: 'approval_requested' };

export type DecideApproval = (decision: ApprovalDecisionRequest) => Promise<DecideApprovalResult>;

type ApprovalCardProps = {
  approval: ApprovalRequestEvent;
  customerMessage: string;
  chargeLabel: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDecide: DecideApproval;
};

type CardStep = 'choosing' | 'editing' | 'rejecting';

// "sent" keeps the buttons disabled until the approval_decided event replaces the card.
// "closed" keeps them disabled after the server says the approval is no longer open.
type Submission = 'idle' | 'submitting' | 'sent' | 'closed';

type ApprovalForm = {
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

type FormRefs = {
  editButtonRef: RefObject<HTMLButtonElement | null>;
  rejectButtonRef: RefObject<HTMLButtonElement | null>;
  amountFieldRef: RefObject<HTMLInputElement | null>;
  reasonFieldRef: RefObject<HTMLInputElement | null>;
  errorRef: RefObject<HTMLParagraphElement | null>;
};

const EDIT_PANEL_ID = 'approval-edit-panel';
const REJECT_PANEL_ID = 'approval-reject-panel';
const ERROR_ID = 'approval-error';
const MAXIMUM_HELP_ID = 'approval-maximum-help';
const REASON_HELP_ID = 'approval-reason-help';

export function ApprovalCard({
  approval,
  customerMessage,
  chargeLabel,
  headingRef,
  onDecide,
}: ApprovalCardProps): ReactElement {
  const refs = useFormRefs();
  const form = useApprovalForm(approval, onDecide);
  useFocusRequest(form.focusRequest, refs);
  return (
    <section className="approval-card stack" aria-labelledby="approval-heading">
      <h3 id="approval-heading" tabIndex={-1} ref={headingRef}>
        {APPROVAL_HEADING}
      </h3>
      <ApprovalFacts
        approval={approval}
        customerMessage={customerMessage}
        chargeLabel={chargeLabel}
      />
      <DecisionButtons approval={approval} form={form} refs={refs} />
      <EditPanel approval={approval} form={form} fieldRef={refs.amountFieldRef} />
      <RejectPanel form={form} fieldRef={refs.reasonFieldRef} />
      <DecisionError errorText={form.errorText} errorRef={refs.errorRef} />
    </section>
  );
}

function ApprovalFacts({
  approval,
  customerMessage,
  chargeLabel,
}: {
  approval: ApprovalRequestEvent;
  customerMessage: string;
  chargeLabel: string;
}): ReactElement {
  return (
    <dl>
      <dt>Customer message</dt>
      <dd>{customerMessage}</dd>
      <dt>Charge</dt>
      <dd>{chargeLabel}</dd>
      <dt>Checked by policy</dt>
      <dd>{approval.policySummary}</dd>
      <dt>Proposed by agent</dt>
      <dd>Refund {formatCents(approval.proposedAmountCents)}</dd>
      <dt>Agent&apos;s reasoning (not verified)</dt>
      <dd>{approval.agentReasoning}</dd>
    </dl>
  );
}

function DecisionButtons({
  approval,
  form,
  refs,
}: {
  approval: ApprovalRequestEvent;
  form: ApprovalForm;
  refs: FormRefs;
}): ReactElement {
  const isBusy = form.submission !== 'idle';
  return (
    <div className="approval-actions">
      <Button variant="primary" onClick={form.approveProposed} disabled={isBusy}>
        {approveLabel(approval.proposedAmountCents)}
      </Button>
      <ToggleButton
        label={EDIT_AMOUNT_LABEL}
        isExpanded={form.step === 'editing'}
        controls={EDIT_PANEL_ID}
        disabled={isBusy}
        buttonRef={refs.editButtonRef}
        onClick={() => form.toggleStep('editing')}
      />
      <ToggleButton
        label={REJECT_LABEL}
        isExpanded={form.step === 'rejecting'}
        controls={REJECT_PANEL_ID}
        disabled={isBusy}
        buttonRef={refs.rejectButtonRef}
        onClick={() => form.toggleStep('rejecting')}
      />
    </div>
  );
}

function ToggleButton({
  label,
  isExpanded,
  controls,
  disabled,
  buttonRef,
  onClick,
}: {
  label: string;
  isExpanded: boolean;
  controls: string;
  disabled: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}): ReactElement {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="button button--secondary"
      aria-expanded={isExpanded}
      aria-controls={controls}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function EditPanel({
  approval,
  form,
  fieldRef,
}: {
  approval: ApprovalRequestEvent;
  form: ApprovalForm;
  fieldRef: RefObject<HTMLInputElement | null>;
}): ReactElement | null {
  if (form.step !== 'editing') {
    return null;
  }
  const isBusy = form.submission !== 'idle';
  return (
    <div id={EDIT_PANEL_ID} className="approval-panel stack" onKeyDown={closeOnEscape(form)}>
      <label className="text-field">
        <span>{AMOUNT_FIELD_LABEL}</span>
        <input
          ref={fieldRef}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={MAX_AMOUNT_TEXT_LENGTH}
          value={form.amountText}
          disabled={isBusy}
          aria-describedby={describedBy(MAXIMUM_HELP_ID, form.errorText)}
          aria-invalid={form.errorText !== null}
          onChange={(changeEvent) => form.changeAmountText(changeEvent.target.value)}
          onPaste={blockInsert}
          onDrop={blockInsert}
        />
      </label>
      <p id={MAXIMUM_HELP_ID} className="muted">
        {maximumAllowedText(approval.maxAllowedAmountCents)}
      </p>
      <PanelButtons
        confirmLabel={APPROVE_EDITED_LABEL}
        confirmVariant="primary"
        disabled={isBusy}
        onConfirm={form.approveEdited}
        onCancel={form.closeStep}
      />
    </div>
  );
}

function RejectPanel({
  form,
  fieldRef,
}: {
  form: ApprovalForm;
  fieldRef: RefObject<HTMLInputElement | null>;
}): ReactElement | null {
  if (form.step !== 'rejecting') {
    return null;
  }
  const isBusy = form.submission !== 'idle';
  return (
    <div id={REJECT_PANEL_ID} className="approval-panel stack" onKeyDown={closeOnEscape(form)}>
      <label className="text-field">
        <span>{REASON_FIELD_LABEL}</span>
        <input
          ref={fieldRef}
          type="text"
          maxLength={MAX_REJECTION_REASON_LENGTH}
          value={form.reasonText}
          disabled={isBusy}
          aria-describedby={describedBy(REASON_HELP_ID, form.errorText)}
          onChange={(changeEvent) => form.setReasonText(changeEvent.target.value)}
        />
      </label>
      <p id={REASON_HELP_ID} className="muted">
        Up to {MAX_REJECTION_REASON_LENGTH} characters.
      </p>
      <PanelButtons
        confirmLabel={CONFIRM_REJECT_LABEL}
        confirmVariant="danger"
        disabled={isBusy}
        onConfirm={form.confirmReject}
        onCancel={form.closeStep}
      />
    </div>
  );
}

function PanelButtons(props: {
  confirmLabel: string;
  confirmVariant: 'primary' | 'danger';
  disabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): ReactElement {
  return (
    <div className="approval-actions">
      <Button variant={props.confirmVariant} onClick={props.onConfirm} disabled={props.disabled}>
        {props.confirmLabel}
      </Button>
      <Button variant="secondary" onClick={props.onCancel} disabled={props.disabled}>
        {CANCEL_LABEL}
      </Button>
    </div>
  );
}

function DecisionError({
  errorText,
  errorRef,
}: {
  errorText: string | null;
  errorRef: RefObject<HTMLParagraphElement | null>;
}): ReactElement | null {
  if (errorText === null) {
    return null;
  }
  return (
    <p id={ERROR_ID} className="approval-error" tabIndex={-1} ref={errorRef}>
      {errorText}
    </p>
  );
}

// The amount is typed, never pasted or dropped, so it can't arrive in an unexpected shape.
function blockInsert(insertEvent: SyntheticEvent<HTMLInputElement>): void {
  insertEvent.preventDefault();
}

function describedBy(helpId: string, errorText: string | null): string {
  if (errorText === null) {
    return helpId;
  }
  return `${helpId} ${ERROR_ID}`;
}

function closeOnEscape(form: ApprovalForm): (keyEvent: KeyboardEvent<HTMLDivElement>) => void {
  return (keyEvent) => {
    if (keyEvent.key !== 'Escape' || form.submission !== 'idle') {
      return;
    }
    keyEvent.preventDefault();
    form.closeStep();
  };
}

type FocusTarget = 'error' | 'amount' | 'reason' | 'edit' | 'reject';

// A new object for every request, so asking for the same target twice still moves focus.
type FocusRequest = { target: FocusTarget } | null;

type RequestFocus = (target: FocusTarget) => void;

function useApprovalForm(approval: ApprovalRequestEvent, onDecide: DecideApproval): ApprovalForm {
  const [step, setStep] = useState<CardStep>('choosing');
  const [amountText, setAmountText] = useState(formatCentsForInput(approval.proposedAmountCents));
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

function useFormRefs(): FormRefs {
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const rejectButtonRef = useRef<HTMLButtonElement>(null);
  const amountFieldRef = useRef<HTMLInputElement>(null);
  const reasonFieldRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // One object for the card's lifetime. A new object each render would re-run the focus effect
  // on every keystroke and pull focus back to the last target.
  return useMemo(
    () => ({ editButtonRef, rejectButtonRef, amountFieldRef, reasonFieldRef, errorRef }),
    [],
  );
}

// Focus moves after the render that shows its target, so the element exists when it is focused.
function useFocusRequest(focusRequest: FocusRequest, refs: FormRefs): void {
  useEffect(() => {
    if (focusRequest === null) {
      return;
    }
    focusElement(refs, focusRequest.target);
  }, [focusRequest, refs]);
}

function focusElement(refs: FormRefs, target: FocusTarget): void {
  switch (target) {
    case 'error':
      refs.errorRef.current?.focus();
      return;
    case 'amount':
      refs.amountFieldRef.current?.focus();
      return;
    case 'reason':
      refs.reasonFieldRef.current?.focus();
      return;
    case 'edit':
      refs.editButtonRef.current?.focus();
      return;
    case 'reject':
      refs.rejectButtonRef.current?.focus();
      return;
    default: {
      const unexpected: never = target;
      return unexpected;
    }
  }
}
