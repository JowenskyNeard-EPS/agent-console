import type { ReactElement, RefObject } from 'react';
import { Notice } from '../components/Notice.js';
import { APPROVAL_CANCELLED_TEXT } from '../state/run-copy.js';
import { ApprovalCard, type ApprovalRequestEvent, type DecideApproval } from './ApprovalCard.js';
import type { RunUiState } from '../state/run-state.js';
import type { SessionNotice } from './useRunSession.js';
import { BUSY_TEXT, RECONNECTING_TEXT, STREAM_ERROR_TEXT, STREAM_FAILED_TEXT } from './labels.js';

type RunStatusProps = {
  state: RunUiState;
  guardText: string | null;
  outcomeText: string | null;
  failureText: string | null;
  refundText: string;
  stoppedText: string;
  approvalCancelled: boolean;
  approval: ApprovalRequestEvent | null;
  decisionText: string | null;
  customerMessage: string;
  chargeLabel: string;
  isReconnecting: boolean;
  notice: SessionNotice;
  outcomeRef: RefObject<HTMLParagraphElement | null>;
  errorRef: RefObject<HTMLDivElement | null>;
  approvalRef: RefObject<HTMLHeadingElement | null>;
  decisionRef: RefObject<HTMLParagraphElement | null>;
  hasPainted: boolean;
  onDecide: DecideApproval;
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
        hasPainted={status.hasPainted}
        onDecide={status.onDecide}
      />
      <DecisionSummary text={status.decisionText} summaryRef={status.decisionRef} />
      <OutcomeLine state={status.state} text={status.outcomeText} lineRef={status.outcomeRef} />
      <StoppedNotice
        state={status.state}
        stoppedText={status.stoppedText}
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
  stoppedText,
  approvalCancelled,
  refundText,
}: {
  state: RunUiState;
  stoppedText: string;
  approvalCancelled: boolean;
  refundText: string;
}): ReactElement | null {
  if (state !== 'interrupted') {
    return null;
  }
  return (
    <Notice tone="warning">
      <p>{stoppedText}</p>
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
  hasPainted,
  onDecide,
}: {
  state: RunUiState;
  approval: ApprovalRequestEvent | null;
  customerMessage: string;
  chargeLabel: string;
  approvalRef: RefObject<HTMLHeadingElement | null>;
  hasPainted: boolean;
  onDecide: DecideApproval;
}): ReactElement | null {
  if (state !== 'awaiting_approval' || approval === null) {
    return null;
  }
  return (
    <ApprovalCard
      key={approval.approvalId}
      approval={approval}
      customerMessage={customerMessage}
      chargeLabel={chargeLabel}
      headingRef={approvalRef}
      hasPainted={hasPainted}
      onDecide={onDecide}
    />
  );
}

function DecisionSummary({
  text,
  summaryRef,
}: {
  text: string | null;
  summaryRef: RefObject<HTMLParagraphElement | null>;
}): ReactElement | null {
  if (text === null) {
    return null;
  }
  return (
    <p className="decision-summary" tabIndex={-1} ref={summaryRef}>
      {text}
    </p>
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
