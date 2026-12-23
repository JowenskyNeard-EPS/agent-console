import { useEffect, useRef, useState, type ReactElement, type RefObject } from 'react';
import { liveClient as defaultLiveClient, type LiveClient } from '../api/live-client.js';
import { runClient, type RunClient } from '../api/run-client.js';
import { StatusPill } from '../components/StatusPill.js';
import {
  announcementFor,
  buildAgentMessages,
  guardNoticeText,
  isApprovalCancelled,
  outcomeSummaryText,
  pendingApproval,
  refundStatusText,
  runFailureText,
  stoppedText,
  isStoppedByLiveWindow,
} from '../state/run-copy.js';
import { isActiveRunState } from '../state/run-state.js';
import { decisionSummaryText } from '../state/approval-copy.js';
import { buildToolRows } from '../state/tool-rows.js';
import { buildTraceRows } from '../state/trace-rows.js';
import { chargeFacts } from './charge-facts.js';
import { Inspector } from './Inspector.js';
import { DEMO_BANNER } from './labels.js';
import { LIVE_BANNER, LIVE_ENDED_ANNOUNCEMENT } from './live-copy.js';
import { MainColumn } from './MainColumn.js';
import { MobileTabs } from './MobileTabs.js';
import { ThemeControl } from './ThemeControl.js';
import { useFocusOnState, type MobileTab } from './useFocusOnState.js';
import { useNarrowScreen } from './useNarrowScreen.js';
import { useLiveSession, type LiveSession } from './useLiveSession.js';
import { useRunSession, type RunSession } from './useRunSession.js';

type ConsoleProps = {
  client?: RunClient;
  liveClient?: LiveClient;
};

type ConsoleScreen = {
  session: RunSession;
  live: LiveSession;
  isNarrow: boolean;
  mobileTab: MobileTab;
  setMobileTab: (tab: MobileTab) => void;
  inspectorTab: 'trace' | 'developer';
  setInspectorTab: (tab: 'trace' | 'developer') => void;
  primaryRef: RefObject<HTMLButtonElement | null>;
  outcomeRef: RefObject<HTMLParagraphElement | null>;
  errorRef: RefObject<HTMLDivElement | null>;
  approvalRef: RefObject<HTMLHeadingElement | null>;
  decisionRef: RefObject<HTMLParagraphElement | null>;
  badgeRef: RefObject<HTMLButtonElement | null>;
  armApprovalFocus: () => void;
};

export function Console({
  client = runClient,
  liveClient = defaultLiveClient,
}: ConsoleProps): ReactElement {
  const screen = useConsoleScreen(client, liveClient);
  return <ConsoleFrame screen={screen} />;
}

function useConsoleScreen(client: RunClient, liveClient: LiveClient): ConsoleScreen {
  const session = useRunSession(client);
  const live = useLiveSession(liveClient);
  const isNarrow = useNarrowScreen();
  const [mobileTab, setMobileTab] = useState<MobileTab>('run');
  const [inspectorTab, setInspectorTab] = useState<'trace' | 'developer'>('developer');
  const primaryRef = useRef<HTMLButtonElement>(null);
  const outcomeRef = useRef<HTMLParagraphElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const approvalRef = useRef<HTMLHeadingElement>(null);
  const decisionRef = useRef<HTMLParagraphElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  useFocusOnState(session.view.state, isNarrow, mobileTab, {
    primaryRef,
    outcomeRef,
    errorRef,
    approvalRef,
    decisionRef,
    badgeRef,
  });
  const armApprovalFocus = useApprovalReturn(mobileTab, approvalRef);
  return {
    session,
    live,
    isNarrow,
    mobileTab,
    setMobileTab,
    inspectorTab,
    setInspectorTab,
    primaryRef,
    outcomeRef,
    errorRef,
    approvalRef,
    decisionRef,
    badgeRef,
    armApprovalFocus,
  };
}

function ConsoleFrame({ screen }: { screen: ConsoleScreen }): ReactElement {
  return (
    <div className="console-page">
      <a className="skip-link" href="#agent-run">
        Skip to run
      </a>
      <ConsoleHeader state={screen.session.view.state} isLiveOpen={screen.live.isOpen} />
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {liveRegionText(screen.session, screen.live)}
      </div>
      <ConsoleNavigation screen={screen} />
      <ConsoleColumns screen={screen} />
    </div>
  );
}

function ConsoleHeader(props: {
  state: RunSession['view']['state'];
  isLiveOpen: boolean;
}): ReactElement {
  return (
    <header className="header-bar">
      <h1>Agent Console</h1>
      <p className="demo-banner">{props.isLiveOpen ? LIVE_BANNER : DEMO_BANNER}</p>
      <ThemeControl />
      <div className="status-slot">
        <StatusPill state={props.state} />
      </div>
    </header>
  );
}

function ConsoleNavigation({ screen }: { screen: ConsoleScreen }): ReactElement | null {
  if (!screen.isNarrow) {
    return null;
  }
  // A landmark around the tabs, so all page content sits inside one (axe "region" at 360px).
  return (
    <nav aria-label="Sections">
      <MobileTabs
        tab={screen.mobileTab}
        showBadge={screen.session.view.state === 'awaiting_approval' && screen.mobileTab !== 'run'}
        badgeRef={screen.badgeRef}
        onTab={screen.setMobileTab}
        onBadge={() => {
          screen.armApprovalFocus();
          screen.setMobileTab('run');
        }}
      />
    </nav>
  );
}

function ConsoleColumns({ screen }: { screen: ConsoleScreen }): ReactElement {
  return (
    <div className="console-columns">
      <RunMain screen={screen} />
      <RunInspector screen={screen} />
    </div>
  );
}

function RunMain({ screen }: { screen: ConsoleScreen }): ReactElement {
  const session = screen.session;
  const facts = chargeFacts(session.selectedScenarioId);
  return (
    <MainColumn
      hidden={screen.isNarrow && screen.mobileTab !== 'run'}
      notice={session.notice}
      live={screen.live}
      scenarioId={session.selectedScenarioId}
      isLocked={session.isScenarioLocked}
      state={session.view.state}
      isPrimaryDisabled={session.isPrimaryDisabled}
      primaryRef={screen.primaryRef}
      messages={buildAgentMessages(session.events)}
      toolRows={buildToolRows(session.events, session.view.state)}
      guardText={guardNoticeText(session.events)}
      outcomeText={outcomeSummaryText(session.events)}
      failureText={runFailureText(session.events)}
      refundText={refundStatusText(session.events)}
      stoppedText={stoppedText(session.events)}
      approvalCancelled={isApprovalCancelled(session.events)}
      approval={pendingApproval(session.events)}
      decisionText={decisionSummaryText(session.events)}
      customerMessage={facts.customerMessage}
      chargeLabel={facts.chargeLabel}
      isReconnecting={session.isReconnecting}
      outcomeRef={screen.outcomeRef}
      errorRef={screen.errorRef}
      approvalRef={screen.approvalRef}
      decisionRef={screen.decisionRef}
      onDecide={session.decideApproval}
      onSelect={session.selectScenario}
      onPrimary={() => {
        runPrimary(session, screen.live);
      }}
      onChooseScenario={session.chooseScenario}
    />
  );
}

function RunInspector({ screen }: { screen: ConsoleScreen }): ReactElement {
  const session = screen.session;
  return (
    <Inspector
      hidden={screen.isNarrow && screen.mobileTab === 'run'}
      showTabs={!screen.isNarrow}
      tab={inspectorSelection(screen.isNarrow, screen.mobileTab, screen.inspectorTab)}
      traceRows={buildTraceRows(session.events, session.unreadableIds)}
      view={session.view}
      onTab={screen.setInspectorTab}
    />
  );
}

// Starting a run asks the server for the live status again, so the banner never says live
// while the server has closed the window.
function runPrimary(session: RunSession, live: LiveSession): void {
  const state = session.view.state;
  if (state === 'thinking' || state === 'streaming' || state === 'awaiting_approval') {
    void session.stopActiveRun();
    return;
  }
  void live.startRunWithLatestStatus();
  if (state === 'interrupted' || state === 'error') {
    void session.beginRun(session.runId);
    return;
  }
  void session.beginRun(null);
}

// The one live region. When live closes on its own while no run is going, it says so; a run
// the window stopped already says why in its own announcement.
function liveRegionText(session: RunSession, live: LiveSession): string {
  const state = session.view.state;
  const runText = announcementFor(state, session.events);
  if (!live.hasClosedOnItsOwn || isActiveRunState(state) || isStoppedByLiveWindow(session.events)) {
    return runText;
  }
  return LIVE_ENDED_ANNOUNCEMENT;
}

function inspectorSelection(
  isNarrow: boolean,
  mobileTab: MobileTab,
  inspectorTab: 'trace' | 'developer',
): 'trace' | 'developer' {
  if (!isNarrow || mobileTab === 'run') {
    return inspectorTab;
  }
  return mobileTab;
}

function useApprovalReturn(
  mobileTab: MobileTab,
  approvalRef: RefObject<HTMLHeadingElement | null>,
): () => void {
  const pending = useRef(false);
  useEffect(() => {
    if (!pending.current || mobileTab !== 'run') {
      return;
    }
    pending.current = false;
    approvalRef.current?.focus({ preventScroll: true });
  }, [mobileTab, approvalRef]);
  return () => {
    pending.current = true;
  };
}
