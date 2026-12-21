import type { ReactElement, RefObject } from 'react';
import { Card } from '../components/Card.js';
import { Notice } from '../components/Notice.js';
import type { AgentMessageView } from '../state/run-copy.js';
import type { RunUiState } from '../state/run-state.js';
import type { ToolRowView } from '../state/tool-rows.js';
import type { ApprovalRequestEvent, DecideApproval } from './ApprovalCard.js';
import { CaseCard } from './CaseCard.js';
import { LiveControl } from './LiveControl.js';
import {
  CHOOSE_SCENARIO,
  DEMO_BUSY_TEXT,
  LIVE_BUSY_TEXT,
  RUN_NOT_FOUND,
  START_FAILED_TEXT,
  VISITOR_BUSY_TEXT,
  rateLimitText,
} from './labels.js';
import { RunArea } from './RunArea.js';
import type { LiveSession } from './useLiveSession.js';
import type { SessionNotice } from './useRunSession.js';
import { Button } from '../components/Button.js';

type MainColumnProps = {
  hidden: boolean;
  notice: SessionNotice;
  live: LiveSession;
  scenarioId: string;
  isLocked: boolean;
  state: RunUiState;
  isPrimaryDisabled: boolean;
  primaryRef: RefObject<HTMLButtonElement | null>;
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
  outcomeRef: RefObject<HTMLParagraphElement | null>;
  errorRef: RefObject<HTMLDivElement | null>;
  approvalRef: RefObject<HTMLHeadingElement | null>;
  decisionRef: RefObject<HTMLParagraphElement | null>;
  onDecide: DecideApproval;
  onSelect: (scenarioId: string) => void;
  onPrimary: () => void;
  onChooseScenario: () => void;
};

export function MainColumn(props: MainColumnProps): ReactElement {
  return (
    <main id="agent-run" hidden={props.hidden}>
      <div className="stack">
        {props.notice === 'not_found' ? (
          <NotFoundNotice onChoose={props.onChooseScenario} />
        ) : (
          <RunColumn {...props} />
        )}
      </div>
    </main>
  );
}

function RunColumn(props: MainColumnProps): ReactElement {
  return (
    <>
      <Card title="Case">
        <CaseCard
          scenarioId={props.scenarioId}
          isLocked={props.isLocked}
          state={props.state}
          isPrimaryDisabled={props.isPrimaryDisabled}
          primaryRef={props.primaryRef}
          onSelect={props.onSelect}
          onPrimary={props.onPrimary}
        />
        <StartNotice notice={props.notice} />
        <LiveControl live={props.live} />
      </Card>
      <Card title="Run">
        <RunArea
          state={props.state}
          messages={props.messages}
          toolRows={props.toolRows}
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
          onDecide={props.onDecide}
        />
      </Card>
    </>
  );
}

function NotFoundNotice({ onChoose }: { onChoose: () => void }): ReactElement {
  return (
    <Notice tone="error">
      <p>{RUN_NOT_FOUND}</p>
      <Button variant="secondary" onClick={onChoose}>
        {CHOOSE_SCENARIO}
      </Button>
    </Notice>
  );
}

function StartNotice({ notice }: { notice: SessionNotice }): ReactElement | null {
  if (notice === 'start_failed') {
    return (
      <Notice tone="error">
        <p>{START_FAILED_TEXT}</p>
      </Notice>
    );
  }
  const warningText = startWarningText(notice);
  if (warningText === null) {
    return null;
  }
  return (
    <Notice tone="warning">
      <p>{warningText}</p>
    </Notice>
  );
}

function startWarningText(notice: SessionNotice): string | null {
  if (typeof notice === 'object' && notice !== null) {
    return rateLimitText(notice.retryAfterSeconds);
  }
  if (notice === 'demo_busy') {
    return DEMO_BUSY_TEXT;
  }
  if (notice === 'visitor_busy') {
    return VISITOR_BUSY_TEXT;
  }
  if (notice === 'live_busy') {
    return LIVE_BUSY_TEXT;
  }
  return null;
}
