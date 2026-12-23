import { useRef, type ReactElement, type RefObject } from 'react';
import { Button } from '../components/Button.js';
import { Disclosure } from '../components/Disclosure.js';
import type { AgentMessageView } from '../state/run-copy.js';
import type { RunUiState } from '../state/run-state.js';
import type { ToolRowView } from '../state/tool-rows.js';
import { IDLE_HINT, JUMP_TO_LATEST, WORKING_TEXT } from './labels.js';
import type { ApprovalRequestEvent, DecideApproval } from './ApprovalCard.js';
import { RunStatus } from './run-status.js';
import type { SessionNotice } from './useRunSession.js';
import { useFrozenEnter } from './useFrozenEnter.js';
import { useHasPainted } from './useHasPainted.js';
import { usePinnedScroll } from './usePinnedScroll.js';

type RunAreaProps = {
  state: RunUiState;
  messages: AgentMessageView[];
  toolRows: ToolRowView[];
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
  onDecide: DecideApproval;
};

export function RunArea(props: RunAreaProps): ReactElement {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const hasPainted = useHasPainted();
  const scroll = usePinnedScroll(scrollKeyFor(props), scrollerRef, endRef);
  return (
    <div
      className="run-area"
      ref={scrollerRef}
      onScroll={scroll.onScroll}
      tabIndex={0}
      aria-label="Run log"
    >
      <RunLog
        state={props.state}
        messages={props.messages}
        toolRows={props.toolRows}
        hasPainted={hasPainted}
      />
      <RunStatus
        state={props.state}
        guardText={props.guardText}
        outcomeText={props.outcomeText}
        failureText={props.failureText}
        refundText={props.refundText}
        stoppedText={props.stoppedText}
        approvalCancelled={props.approvalCancelled}
        approval={props.approval}
        decisionText={props.decisionText}
        customerMessage={props.customerMessage}
        chargeLabel={props.chargeLabel}
        isReconnecting={props.isReconnecting}
        notice={props.notice}
        outcomeRef={props.outcomeRef}
        errorRef={props.errorRef}
        approvalRef={props.approvalRef}
        decisionRef={props.decisionRef}
        hasPainted={hasPainted}
        onDecide={props.onDecide}
      />
      {scroll.showJump ? (
        <Button variant="secondary" onClick={scroll.jumpToLatest}>
          {JUMP_TO_LATEST}
        </Button>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}

function scrollKeyFor(props: RunAreaProps): string {
  const text = props.messages.map((message) => message.text).join('');
  return `${text}|${props.toolRows.length}|${props.state}`;
}

function RunLog(props: {
  state: RunUiState;
  messages: AgentMessageView[];
  toolRows: ToolRowView[];
  hasPainted: boolean;
}): ReactElement {
  return (
    <>
      <WorkingRow state={props.state} hasMessages={props.messages.length > 0} />
      <AgentLines messages={props.messages} hasPainted={props.hasPainted} />
      <ToolList rows={props.toolRows} hasPainted={props.hasPainted} />
    </>
  );
}

function WorkingRow({
  state,
  hasMessages,
}: {
  state: RunUiState;
  hasMessages: boolean;
}): ReactElement | null {
  if (state === 'idle' && !hasMessages) {
    return <p>{IDLE_HINT}</p>;
  }
  if (state !== 'thinking') {
    return null;
  }
  return (
    <p className="working-row">
      <span className="spinner" aria-hidden="true" />
      {WORKING_TEXT}
    </p>
  );
}

function AgentLines({
  messages,
  hasPainted,
}: {
  messages: AgentMessageView[];
  hasPainted: boolean;
}): ReactElement {
  return (
    <>
      {messages.map((message) => (
        <AgentLine key={message.callId} message={message} hasPainted={hasPainted} />
      ))}
    </>
  );
}

function AgentLine({
  message,
  hasPainted,
}: {
  message: AgentMessageView;
  hasPainted: boolean;
}): ReactElement {
  const shouldEnter = useFrozenEnter(hasPainted, message.arrivedAt);
  return (
    <p className={shouldEnter ? 'agent-line row-enter' : 'agent-line'}>
      <span className="agent-label">Agent</span>
      <span>{message.text}</span>
    </p>
  );
}

function ToolList({
  rows,
  hasPainted,
}: {
  rows: ToolRowView[];
  hasPainted: boolean;
}): ReactElement {
  return (
    <>
      {rows.map((row) => (
        <ToolRow key={row.callId} row={row} hasPainted={hasPainted} />
      ))}
    </>
  );
}

function ToolRow({ row, hasPainted }: { row: ToolRowView; hasPainted: boolean }): ReactElement {
  const shouldEnter = useFrozenEnter(hasPainted, row.arrivedAt);
  return (
    <div className={shouldEnter ? 'tool-row row-enter' : 'tool-row'}>
      <Disclosure summary={<ToolSummary row={row} />}>
        <ToolJson row={row} />
      </Disclosure>
    </div>
  );
}

function ToolJson({ row }: { row: ToolRowView }): ReactElement {
  return (
    <div className="stack">
      <p className="muted">Arguments</p>
      <pre tabIndex={0} role="region" aria-label={`${row.label} arguments`}>
        {row.argumentsJson}
      </pre>
      {row.resultJson === null ? null : (
        <>
          <p className="muted">Result</p>
          <pre tabIndex={0} role="region" aria-label={`${row.label} result`}>
            {row.resultJson}
          </pre>
        </>
      )}
    </div>
  );
}

function ToolSummary({ row }: { row: ToolRowView }): ReactElement {
  return (
    <span className="tool-summary">
      <span>{row.label}</span>
      <span>{row.statusText}</span>
      {row.durationText === null ? null : <span>{row.durationText}</span>}
      {row.failureText === null ? null : <span>{row.failureText}</span>}
    </span>
  );
}
