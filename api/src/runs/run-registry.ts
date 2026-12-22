import { randomUUID } from 'node:crypto';
import type { ModelProvider } from '../agent/model-provider.js';
import type { SpendLimits } from '../agent/spend-limits.js';
import { PROVIDER_ERROR_MESSAGE, runAgent } from '../agent/run-agent.js';
import {
  abortAllRuns,
  countActiveLiveRuns,
  countActiveRuns,
  isRunActive,
  retireRun,
  stopActiveRun,
  stopLiveRuns,
  waitUntilIdle,
  type ActiveRun,
  type RunMode,
} from './active-runs.js';
import type { ApprovalDesk } from './approval-desk.js';
import type { NotifyingEventStore } from './event-notifier.js';

const START_WAIT_MS = 10000;

export type StartRunResult =
  { ok: true; runId: string } | { ok: false; error: 'demo_busy' | 'live_busy' | 'run_not_started' };

export type { RunMode } from './active-runs.js';

type RunRegistryOptions = {
  eventStore: NotifyingEventStore;
  // The scripted provider every visitor gets.
  modelProvider: ModelProvider;
  approvalDesk: ApprovalDesk;
  reportError: (error: unknown) => void;
  maxActiveRuns: number;
  // Set only when MODEL_PROVIDER is live. Live runs are capped, and one runs at a time.
  live?: LiveRunSetup;
};

export type LiveRunSetup = {
  modelProvider: ModelProvider;
  spendLimits: SpendLimits;
};

type RunRegistryContext = {
  options: RunRegistryOptions;
  runs: Map<string, ActiveRun>;
};

export type StartRequest = {
  scenarioId: string;
  retryOf: string | null;
  mode: RunMode;
};

type RunLaunch = {
  runId: string;
  abortController: AbortController;
  request: StartRequest;
};

type Startup = {
  finished: Promise<void>;
  startedWait: Promise<void>;
  cancelWait: () => void;
};

export type RunBusyReason = 'demo_busy' | 'live_busy';

export type RunRegistry = {
  startRun(request: StartRequest): Promise<StartRunResult>;
  // The same check startRun makes first, so a route can test it before its own limits.
  busyReason(mode: RunMode): RunBusyReason | null;
  stopRun(runId: string): boolean;
  // Called when the live window ends: every live run stops with run_interrupted.
  stopLiveRuns(): void;
  isLiveRun(runId: string): boolean;
  activeRunCount(): number;
  isRunActive(runId: string): boolean;
  abortAll(): void;
  waitUntilIdle(): Promise<void>;
};

export function createRunRegistry(options: RunRegistryOptions): RunRegistry {
  const context: RunRegistryContext = {
    options,
    runs: new Map(),
  };
  return {
    startRun(request: StartRequest): Promise<StartRunResult> {
      return startRegisteredRun(context, request);
    },
    busyReason(mode: RunMode): RunBusyReason | null {
      return readBusyReason(context, mode);
    },
    stopRun(runId: string): boolean {
      return stopActiveRun(context.runs, runId);
    },
    stopLiveRuns(): void {
      stopLiveRuns(context.runs);
    },
    isLiveRun(runId: string): boolean {
      return context.runs.get(runId)?.mode === 'live';
    },
    activeRunCount(): number {
      return countActiveRuns(context.runs);
    },
    isRunActive(runId: string): boolean {
      return isRunActive(context.runs, runId);
    },
    abortAll(): void {
      abortAllRuns(context.runs);
    },
    waitUntilIdle(): Promise<void> {
      return waitUntilIdle(context.runs);
    },
  };
}

function startRegisteredRun(
  context: RunRegistryContext,
  request: StartRequest,
): Promise<StartRunResult> {
  // Reserve before any await so two starts cannot both pass the cap.
  const busyReason = readBusyReason(context, request.mode);
  if (busyReason !== null) {
    return Promise.resolve({ ok: false, error: busyReason });
  }
  if (request.mode === 'live' && context.options.live === undefined) {
    return Promise.resolve({ ok: false, error: 'run_not_started' });
  }
  const runId = randomUUID();
  const abortController = new AbortController();
  const activeRun = reserveRun(context.runs, runId, { mode: request.mode, abortController });
  const startup = beginAgentRun(context, { runId, abortController, request });
  activeRun.finished = startup.finished;
  return confirmRunStarted(context, runId, startup);
}

function readBusyReason(context: RunRegistryContext, mode: RunMode): RunBusyReason | null {
  if (mode === 'live' && countActiveLiveRuns(context.runs) >= 1) {
    return 'live_busy';
  }
  if (countActiveRuns(context.runs) >= context.options.maxActiveRuns) {
    return 'demo_busy';
  }
  return null;
}

function reserveRun(
  runs: Map<string, ActiveRun>,
  runId: string,
  reservation: { mode: RunMode; abortController: AbortController },
): ActiveRun {
  const activeRun: ActiveRun = {
    mode: reservation.mode,
    abortController: reservation.abortController,
    finished: Promise.resolve(),
    isActive: true,
  };
  runs.set(runId, activeRun);
  return activeRun;
}

function beginAgentRun(context: RunRegistryContext, launch: RunLaunch): Startup {
  const waitAbort = new AbortController();
  const startedWait = context.options.eventStore.waitForEvents(
    launch.runId,
    START_WAIT_MS,
    waitAbort.signal,
  );
  const live = launch.request.mode === 'live' ? context.options.live : undefined;
  const finished = runAgent({
    runId: launch.runId,
    scenarioId: launch.request.scenarioId,
    retryOf: launch.request.retryOf,
    eventStore: context.options.eventStore,
    modelProvider: live?.modelProvider ?? context.options.modelProvider,
    approvalDesk: context.options.approvalDesk,
    spendLimits: live?.spendLimits,
    mode: live === undefined ? 'demo' : 'live',
    signal: launch.abortController.signal,
    reportError: context.options.reportError,
  }).then(
    () => undefined,
    (error: unknown) => recoverFromAgentFailure(context, launch.runId, error),
  );
  void finished.finally(() => {
    waitAbort.abort();
    retireRun(context.runs, launch.runId);
  });
  return {
    finished,
    startedWait,
    cancelWait: () => {
      waitAbort.abort();
    },
  };
}

// A store failure must not escape the background task or reach the client.
async function recoverFromAgentFailure(
  context: RunRegistryContext,
  runId: string,
  error: unknown,
): Promise<void> {
  context.options.reportError(error);
  try {
    await context.options.eventStore.appendEvent(runId, {
      type: 'run_failed',
      errorCode: 'provider_error',
      message: PROVIDER_ERROR_MESSAGE,
    });
  } catch (appendError: unknown) {
    context.options.reportError(appendError);
  }
}

async function confirmRunStarted(
  context: RunRegistryContext,
  runId: string,
  startup: Startup,
): Promise<StartRunResult> {
  await Promise.race([startup.startedWait, startup.finished]);
  startup.cancelWait();
  const didStart = await context.options.eventStore.runExists(runId);
  if (!didStart) {
    return { ok: false, error: 'run_not_started' };
  }
  return { ok: true, runId };
}
