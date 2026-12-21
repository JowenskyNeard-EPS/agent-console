import { useEffect, useRef, useState } from 'react';
import type { ApprovalDecisionRequest, StoredEvent } from '@console/shared';
import type { DecideApprovalResult, RunClient, StartFailure } from '../api/run-client.js';
import { isActiveRunState, reduceRun, type RunViewState } from '../state/run-state.js';
import { readScenarioId } from './event-list.js';
import { readRunParam, replaceRunSearch } from './run-url.js';
import { createHandlers, finishStream, type StreamControls } from './session-stream.js';

const DEFAULT_SCENARIO = 'duplicate_charge';

export type SessionNotice =
  | 'not_found'
  | 'demo_busy'
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | 'visitor_busy'
  | 'live_busy'
  | 'busy'
  | 'start_failed'
  | 'stream_failed'
  | 'stream_error'
  | null;

export type RunSession = {
  view: RunViewState;
  events: StoredEvent[];
  unreadableIds: number[];
  selectedScenarioId: string;
  runId: string | null;
  notice: SessionNotice;
  isReconnecting: boolean;
  isScenarioLocked: boolean;
  isPrimaryDisabled: boolean;
  selectScenario: (scenarioId: string) => void;
  beginRun: (retryOf: string | null) => Promise<void>;
  stopActiveRun: () => Promise<void>;
  decideApproval: (decision: ApprovalDecisionRequest) => Promise<DecideApprovalResult>;
  chooseScenario: () => void;
};

type SessionState = {
  events: StoredEvent[];
  setEvents: (update: (events: StoredEvent[]) => StoredEvent[]) => void;
  unreadableIds: number[];
  setUnreadableIds: (update: (ids: number[]) => number[]) => void;
  chosenScenarioId: string;
  setChosenScenarioId: (scenarioId: string) => void;
  useChosenScenario: boolean;
  setUseChosenScenario: (value: boolean) => void;
  runId: string | null;
  setRunId: (runId: string | null) => void;
  notice: SessionNotice;
  setNotice: (notice: SessionNotice) => void;
  isReconnecting: boolean;
  setIsReconnecting: (value: boolean) => void;
  isStarting: boolean;
  setIsStarting: (value: boolean) => void;
  isStartingRef: { current: boolean };
  view: RunViewState;
  selectedScenarioId: string;
};

export function useRunSession(client: RunClient): RunSession {
  const state = useSessionState();
  useRunStream(client, state);
  return bindSession(client, state);
}

function useSessionState(): SessionState {
  const [events, setEvents] = useState<StoredEvent[]>([]);
  const [unreadableIds, setUnreadableIds] = useState<number[]>([]);
  const [chosenScenarioId, setChosenScenarioId] = useState(DEFAULT_SCENARIO);
  const [useChosenScenario, setUseChosenScenario] = useState(false);
  const [runId, setRunId] = useState<string | null>(readRunParam);
  const [notice, setNotice] = useState<SessionNotice>(null);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const isStartingRef = useRef(false);
  const view = reduceRun(events);
  const selectedScenarioId = selectedScenario(events, chosenScenarioId, useChosenScenario);
  return {
    events,
    setEvents,
    unreadableIds,
    setUnreadableIds,
    chosenScenarioId,
    setChosenScenarioId,
    useChosenScenario,
    setUseChosenScenario,
    runId,
    setRunId,
    notice,
    setNotice,
    isReconnecting,
    setIsReconnecting,
    isStarting,
    setIsStarting,
    isStartingRef,
    view,
    selectedScenarioId,
  };
}

function useRunStream(client: RunClient, state: SessionState): void {
  const {
    runId,
    setEvents,
    setUnreadableIds,
    setIsReconnecting,
    setIsStarting,
    setNotice,
    isStartingRef,
  } = state;
  useEffect(() => {
    if (runId === null) {
      return undefined;
    }
    return openStream(client, runId, {
      setEvents,
      setUnreadableIds,
      setIsReconnecting,
      setIsStarting,
      setNotice,
      isStartingRef,
    });
  }, [
    client,
    runId,
    setEvents,
    setUnreadableIds,
    setIsReconnecting,
    setIsStarting,
    setNotice,
    isStartingRef,
  ]);
}

function openStream(client: RunClient, runId: string, state: StreamControls): () => void {
  const controller = new AbortController();
  let isCurrent = true;
  const handlers = createHandlers(() => isCurrent, state);
  void client
    .streamRun({ runId, afterEventId: 0, signal: controller.signal, handlers })
    .then((result) => {
      if (!isCurrent) {
        return;
      }
      finishStream({ result, ...state });
    });
  return () => {
    isCurrent = false;
    controller.abort();
  };
}

function bindSession(client: RunClient, state: SessionState): RunSession {
  return {
    view: state.view,
    events: state.events,
    unreadableIds: state.unreadableIds,
    selectedScenarioId: state.selectedScenarioId,
    runId: state.runId,
    notice: state.notice,
    isReconnecting: state.isReconnecting,
    isScenarioLocked: state.isStarting || isActiveRunState(state.view.state),
    isPrimaryDisabled: state.isStarting && state.view.state === 'idle',
    selectScenario: (scenarioId) => {
      state.setChosenScenarioId(scenarioId);
      state.setUseChosenScenario(true);
    },
    beginRun: (retryOf) => startSelectedRun(client, state, retryOf),
    stopActiveRun: () => stopSelectedRun(client, state),
    decideApproval: (decision) => decideSelectedApproval(client, state.runId, decision),
    chooseScenario: () => {
      resetSession(state);
    },
  };
}

async function startSelectedRun(
  client: RunClient,
  state: SessionState,
  retryOf: string | null,
): Promise<void> {
  if (state.isStartingRef.current || isActiveRunState(state.view.state)) {
    return;
  }
  state.isStartingRef.current = true;
  state.setIsStarting(true);
  state.setNotice(null);
  const result = await client.startRun(state.selectedScenarioId, retryOf);
  if (!result.ok) {
    state.isStartingRef.current = false;
    state.setIsStarting(false);
    state.setNotice(startFailureNotice(result));
    return;
  }
  state.setEvents(() => []);
  state.setUnreadableIds(() => []);
  state.setIsReconnecting(false);
  state.setUseChosenScenario(false);
  replaceRunSearch(result.runId);
  state.setRunId(result.runId);
}

async function stopSelectedRun(client: RunClient, state: SessionState): Promise<void> {
  if (state.runId === null) {
    return;
  }
  const result = await client.stopRun(state.runId);
  if (!result.ok && result.reason === 'not_found') {
    state.setNotice('not_found');
  }
}

function decideSelectedApproval(
  client: RunClient,
  runId: string | null,
  decision: ApprovalDecisionRequest,
): Promise<DecideApprovalResult> {
  if (runId === null) {
    return Promise.resolve({ ok: false, reason: 'not_found' });
  }
  return client.decideApproval(runId, decision);
}

function resetSession(state: SessionState): void {
  state.setRunId(null);
  state.setEvents(() => []);
  state.setUnreadableIds(() => []);
  state.setNotice(null);
  state.setIsReconnecting(false);
  state.setIsStarting(false);
  state.isStartingRef.current = false;
  replaceRunSearch(null);
}

function selectedScenario(
  events: StoredEvent[],
  chosenScenarioId: string,
  useChosenScenario: boolean,
): string {
  if (useChosenScenario) {
    return chosenScenarioId;
  }
  const scenarioId = readScenarioId(events);
  if (scenarioId === null) {
    return chosenScenarioId;
  }
  return scenarioId;
}

function startFailureNotice(failure: StartFailure): SessionNotice {
  if (failure.reason === 'rate_limited') {
    return { kind: 'rate_limited', retryAfterSeconds: failure.retryAfterSeconds };
  }
  if (failure.reason === 'busy') {
    return 'demo_busy';
  }
  if (failure.reason === 'live_busy' || failure.reason === 'visitor_busy') {
    return failure.reason;
  }
  return 'start_failed';
}
