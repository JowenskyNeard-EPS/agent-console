import { formatCents, type StoredEvent } from '@console/shared';
import type { ReactElement, RefObject } from 'react';
import { Notice } from '../components/Notice.js';
import { APPROVAL_CANCELLED_TEXT } from '../state/run-copy.js';
import type { RunUiState } from '../state/run-state.js';
import type { SessionNotice } from './useRunSession.js';
import {
  APPROVAL_HEADING,
  BUSY_TEXT,
  RECONNECTING_TEXT,
  STOPPED_TEXT,
  STREAM_ERROR_TEXT,
  STREAM_FAILED_TEXT,
} from './labels.js';

type RunStatusProps = {
  state: RunUiState;
  guardText: string | null;
  outcomeText: string | null;
  failureText: string | null;
  refundText: string;
  approvalCancelled: boolean;
  approval: (StoredEvent & { type: 'approval_requested' }) | null;
  customerMessage: string;
  chargeLabel: string;
  isReconnecting: boolean;
  notice: SessionNotice;
  outcomeRef: RefObject<HTMLParagraphElement | null>;
  errorRef: RefObject<HTMLDivElement | null>;
  approvalRef: RefObject<HTMLHeadingElement | null>;
};

export function RunStatus(status: RunStatusProps): ReactElement {
  return (
    <>
      <GuardNotice text={status.guardText} />
      <ApprovalBlock
        state={status.state}
        approval={status.approval}
        customerMessage={status.customerMessage}
        chargeLabel={status.chargeLabel}
        approvalRef={status.approvalRef}
      />
      <OutcomeLine state={status.state} text={status.outcomeText} lineRef={status.outcomeRef} />
      <StoppedNotice
        state={status.state}
        approvalCancelled={status.approvalCancelled}
        refundText={status.refundText}
      />
      <FailedNotice
        state={status.state}
        failureText={status.failureText}
        refundText={status.refundText}
        errorRef={status.errorRef}
      />
      {status.isReconnecting ? <p>{RECONNECTING_TEXT}</p> : null}
      <StreamNotice notice={status.notice} />
    </>
  );
}

function GuardNotice({ text }: { text: string | null }): ReactElement | null {
  if (text === null) {
    return null;
  }
  return (
    <Notice tone="warning">
      <p>{text}</p>
    </Notice>
  );
}

function StoppedNotice({
  state,
  approvalCancelled,
  refundText,
}: {
  state: RunUiState;
  approvalCancelled: boolean;
  refundText: string;
}): ReactElement | null {
  if (state !== 'interrupted') {
    return null;
  }
  return (
    <Notice tone="warning">
      <p>{STOPPED_TEXT}</p>
      {approvalCancelled ? <p>{APPROVAL_CANCELLED_TEXT}</p> : null}
      <p>{refundText}</p>
    </Notice>
  );
}

function FailedNotice({
  state,
  failureText,
  refundText,
  errorRef,
}: {
  state: RunUiState;
  failureText: string | null;
  refundText: string;
  errorRef: RefObject<HTMLDivElement | null>;
}): ReactElement | null {
  if (state !== 'error') {
    return null;
  }
  return (
    <div tabIndex={-1} ref={errorRef}>
      <Notice tone="error">
        <p>{failureText}</p>
        <p>{refundText}</p>
      </Notice>
    </div>
  );
}

function ApprovalBlock({
  state,
  approval,
  customerMessage,
  chargeLabel,
  approvalRef,
}: {
  state: RunUiState;
  approval: (StoredEvent & { type: 'approval_requested' }) | null;
  customerMessage: string;
  chargeLabel: string;
  approvalRef: RefObject<HTMLHeadingElement | null>;
}): ReactElement | null {
  if (state !== 'awaiting_approval' || approval === null) {
    return null;
  }
  return (
    <div className="stack">
      <h3 tabIndex={-1} ref={approvalRef}>
        {APPROVAL_HEADING}
      </h3>
      <ApprovalFacts
        approval={approval}
        customerMessage={customerMessage}
        chargeLabel={chargeLabel}
      />
    </div>
  );
}

function OutcomeLine({
  state,
  text,
  lineRef,
}: {
  state: RunUiState;
  text: string | null;
  lineRef: RefObject<HTMLParagraphElement | null>;
}): ReactElement | null {
  if (state !== 'done' || text === null) {
    return null;
  }
  return (
    <p tabIndex={-1} ref={lineRef}>
      {text}
    </p>
  );
}

function ApprovalFacts({
  approval,
  customerMessage,
  chargeLabel,
}: {
  approval: StoredEvent & { type: 'approval_requested' };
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

function StreamNotice({ notice }: { notice: SessionNotice }): ReactElement | null {
  if (notice === 'busy') {
    return (
      <Notice tone="warning">
        <p>{BUSY_TEXT}</p>
      </Notice>
    );
  }
  if (notice === 'stream_failed') {
    return (
      <Notice tone="error">
        <p>{STREAM_FAILED_TEXT}</p>
      </Notice>
    );
  }
  if (notice === 'stream_error') {
    return (
      <Notice tone="error">
        <p>{STREAM_ERROR_TEXT}</p>
      </Notice>
    );
  }
  return null;
}
