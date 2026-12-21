import { MAX_REJECTION_REASON_LENGTH } from '@console/shared';
import type { KeyboardEvent, ReactElement, RefObject, SyntheticEvent } from 'react';
import { Button } from '../components/Button.js';
import {
  AMOUNT_FIELD_LABEL,
  APPROVE_EDITED_LABEL,
  CANCEL_LABEL,
  CONFIRM_REJECT_LABEL,
  MAX_AMOUNT_TEXT_LENGTH,
  maximumAllowedText,
  REASON_FIELD_LABEL,
} from '../state/approval-copy.js';
import type { ApprovalForm, ApprovalRequestEvent } from './approval-form-types.js';

export const EDIT_PANEL_ID = 'approval-edit-panel';
export const REJECT_PANEL_ID = 'approval-reject-panel';
const ERROR_ID = 'approval-error';
const MAXIMUM_HELP_ID = 'approval-maximum-help';
const REASON_HELP_ID = 'approval-reason-help';

export function EditPanel({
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

export function RejectPanel({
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

export function DecisionError({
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
