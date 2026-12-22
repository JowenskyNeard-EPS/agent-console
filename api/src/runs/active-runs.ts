import { LIVE_WINDOW_CLOSED } from '../agent/stop-signal.js';

export type RunMode = 'demo' | 'live';

export type ActiveRun = {
  mode: RunMode;
  abortController: AbortController;
  finished: Promise<void>;
  isActive: boolean;
};

export function stopActiveRun(runs: Map<string, ActiveRun>, runId: string): boolean {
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

export function retireRun(runs: Map<string, ActiveRun>, runId: string): void {
  const activeRun = runs.get(runId);
  if (activeRun === undefined) {
    return;
  }
  activeRun.isActive = false;
  runs.delete(runId);
}

// The reason tells the run loop this was the window closing, not a person pressing Stop.
export function stopLiveRuns(runs: Map<string, ActiveRun>): void {
  for (const activeRun of runs.values()) {
    if (activeRun.mode !== 'live' || !activeRun.isActive) {
      continue;
    }
    if (!activeRun.abortController.signal.aborted) {
      activeRun.abortController.abort(LIVE_WINDOW_CLOSED);
    }
  }
}

export function countActiveLiveRuns(runs: Map<string, ActiveRun>): number {
  let count = 0;
  for (const activeRun of runs.values()) {
    if (activeRun.isActive && activeRun.mode === 'live') {
      count += 1;
    }
  }
  return count;
}

export function countActiveRuns(runs: Map<string, ActiveRun>): number {
  let count = 0;
  for (const activeRun of runs.values()) {
    if (activeRun.isActive) {
      count += 1;
    }
  }
  return count;
}

export function isRunActive(runs: Map<string, ActiveRun>, runId: string): boolean {
  return runs.get(runId)?.isActive === true;
}

export function abortAllRuns(runs: Map<string, ActiveRun>): void {
  for (const activeRun of runs.values()) {
    if (!activeRun.isActive || activeRun.abortController.signal.aborted) {
      continue;
    }
    activeRun.abortController.abort();
  }
}

export async function waitUntilIdle(runs: Map<string, ActiveRun>): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const activeRun of runs.values()) {
    pending.push(activeRun.finished);
  }
  await Promise.all(pending);
}
