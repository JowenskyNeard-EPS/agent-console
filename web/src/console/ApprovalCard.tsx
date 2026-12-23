import { formatCents } from '@console/shared';
import type { ReactElement, RefObject } from 'react';
import { Button } from '../components/Button.js';
import { approveLabel, EDIT_AMOUNT_LABEL, REJECT_LABEL } from '../state/approval-copy.js';
import type {
  ApprovalForm,
  ApprovalRequestEvent,
  DecideApproval,
  FormRefs,
} from './approval-form-types.js';
import {
  DecisionError,
  EDIT_PANEL_ID,
  EditPanel,
  REJECT_PANEL_ID,
  RejectPanel,
} from './ApprovalPanels.js';
import { APPROVAL_HEADING } from './labels.js';
import { useApprovalForm } from './useApprovalForm.js';
import { useFocusRequest, useFormRefs } from './useApprovalFocus.js';
import { useFrozenEnter } from './useFrozenEnter.js';

export type { ApprovalRequestEvent, DecideApproval } from './approval-form-types.js';

type ApprovalCardProps = {
  approval: ApprovalRequestEvent;
  customerMessage: string;
  chargeLabel: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  hasPainted: boolean;
  onDecide: DecideApproval;
};

export function ApprovalCard({
  approval,
  customerMessage,
  chargeLabel,
  headingRef,
  hasPainted,
  onDecide,
}: ApprovalCardProps): ReactElement {
  const refs = useFormRefs();
  const form = useApprovalForm(approval, onDecide);
  const shouldEnter = useFrozenEnter(hasPainted, approval.at);
  useFocusRequest(form.focusRequest, refs);
  return (
    <section
      className={shouldEnter ? 'approval-card stack approval-enter' : 'approval-card stack'}
      aria-labelledby="approval-heading"
    >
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
