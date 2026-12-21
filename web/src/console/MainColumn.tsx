import type { ReactElement, RefObject } from 'react';
import { Card } from '../components/Card.js';
import { Notice } from '../components/Notice.js';
import type { AgentMessageView } from '../state/run-copy.js';
import type { RunUiState } from '../state/run-state.js';
import type { ToolRowView } from '../state/tool-rows.js';
import type { ApprovalRequestEvent, DecideApproval } from './ApprovalCard.js';
import { CaseCard } from './CaseCard.js';
import {
  CHOOSE_SCENARIO,
  LIVE_BUSY_TEXT,
  RATE_LIMIT_TEXT,
  RUN_NOT_FOUND,
  START_FAILED_TEXT,
} from './labels.js';
import { RunArea } from './RunArea.js';
import type { SessionNotice } from './useRunSession.js';
import { Button } from '../components/Button.js';

type MainColumnProps = {
  hidden: boolean;
  notice: SessionNotice;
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
  if (notice === 'rate_limited') {
    return (
      <Notice tone="warning">
        <p>{RATE_LIMIT_TEXT}</p>
      </Notice>
    );
  }
  if (notice === 'live_busy') {
    return (
      <Notice tone="warning">
        <p>{LIVE_BUSY_TEXT}</p>
      </Notice>
    );
  }
  if (notice === 'start_failed') {
    return (
      <Notice tone="error">
        <p>{START_FAILED_TEXT}</p>
      </Notice>
    );
  }
  return null;
}
