import { randomUUID } from 'node:crypto';
import type { ModelProvider } from '../agent/model-provider.js';
import type { SpendLimits } from '../agent/spend-limits.js';
import { PROVIDER_ERROR_MESSAGE, runAgent } from '../agent/run-agent.js';
import type { ApprovalDesk } from './approval-desk.js';
import type { NotifyingEventStore } from './event-notifier.js';

const START_WAIT_MS = 10000;

export type StartRunResult =
  { ok: true; runId: string } | { ok: false; error: 'demo_busy' | 'live_busy' | 'run_not_started' };

type ActiveRun = {
  abortController: AbortController;
  finished: Promise<void>;
  isActive: boolean;
};

type RunRegistryOptions = {
  eventStore: NotifyingEventStore;
  modelProvider: ModelProvider;
  approvalDesk: ApprovalDesk;
  reportError: (error: unknown) => void;
  maxActiveRuns: number;
  // Set only for the live provider. It also limits the server to one active run.
  spendLimits?: SpendLimits;
};

type RunRegistryContext = {
  options: RunRegistryOptions;
  runs: Map<string, ActiveRun>;
};

type StartRequest = {
  scenarioId: string;
  retryOf: string | null;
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
  startRun(scenarioId: string, retryOf: string | null): Promise<StartRunResult>;
  // The same check startRun makes first, so a route can test it before its own limits.
  busyReason(): RunBusyReason | null;
  stopRun(runId: string): boolean;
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
    startRun(scenarioId: string, retryOf: string | null): Promise<StartRunResult> {
      return startRegisteredRun(context, { scenarioId, retryOf });
    },
    busyReason(): RunBusyReason | null {
      return readBusyReason(context);
    },
    stopRun(runId: string): boolean {
      return stopActiveRun(context.runs, runId);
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
  const busyReason = readBusyReason(context);
  if (busyReason !== null) {
    return Promise.resolve({ ok: false, error: busyReason });
  }
  const runId = randomUUID();
  const abortController = new AbortController();
  const activeRun = reserveRun(context.runs, runId, abortController);
  const startup = beginAgentRun(context, { runId, abortController, request });
  activeRun.finished = startup.finished;
  return confirmRunStarted(context, runId, startup);
}

function readBusyReason(context: RunRegistryContext): RunBusyReason | null {
  if (context.options.spendLimits !== undefined && countActiveRuns(context.runs) >= 1) {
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
  abortController: AbortController,
): ActiveRun {
  const activeRun: ActiveRun = {
    abortController,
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
  const finished = runAgent({
    runId: launch.runId,
    scenarioId: launch.request.scenarioId,
    retryOf: launch.request.retryOf,
    eventStore: context.options.eventStore,
    modelProvider: context.options.modelProvider,
    approvalDesk: context.options.approvalDesk,
    spendLimits: context.options.spendLimits,
    mode: context.options.spendLimits === undefined ? 'demo' : 'live',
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

function stopActiveRun(runs: Map<string, ActiveRun>, runId: string): boolean {
  const activeRun = runs.get(runId);
  if (activeRun === undefined || !activeRun.isActive) {
    return false;
  }
  if (activeRun.abortController.signal.aborted) {
    return false;
  }
  activeRun.abortController.abort();
  return true;
}

function retireRun(runs: Map<string, ActiveRun>, runId: string): void {
  const activeRun = runs.get(runId);
  if (activeRun === undefined) {
    return;
  }
  activeRun.isActive = false;
  runs.delete(runId);
}

function countActiveRuns(runs: Map<string, ActiveRun>): number {
  let count = 0;
  for (const activeRun of runs.values()) {
    if (activeRun.isActive) {
      count += 1;
    }
  }
  return count;
}

function isRunActive(runs: Map<string, ActiveRun>, runId: string): boolean {
  return runs.get(runId)?.isActive === true;
}

function abortAllRuns(runs: Map<string, ActiveRun>): void {
  for (const activeRun of runs.values()) {
    if (!activeRun.isActive || activeRun.abortController.signal.aborted) {
      continue;
    }
    activeRun.abortController.abort();
  }
}

async function waitUntilIdle(runs: Map<string, ActiveRun>): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const activeRun of runs.values()) {
    pending.push(activeRun.finished);
  }
  await Promise.all(pending);
}
