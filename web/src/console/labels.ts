import type { RunUiState } from '../state/run-state.js';

export const DEMO_BANNER = 'Demo mode: scripted agent. No AI service is called. No real refunds.';

export const SCENARIO_LOCKED = 'Scenario locked while a run is active';
export const SCENARIO_HINT = 'Each scenario is a scripted case.';
export const IDLE_HINT = 'Choose a scenario and press Run.';
export const WORKING_TEXT = 'Agent is working...';
export const RECONNECTING_TEXT = 'Connection lost. Reconnecting...';
export const RUN_NOT_FOUND = 'Run not found';
export const CHOOSE_SCENARIO = 'Choose a scenario';
export const BUSY_TEXT = 'The demo is busy. Try again shortly.';
export const DEMO_BUSY_TEXT = 'The demo is busy. Try again shortly.';
export const VISITOR_BUSY_TEXT =
  'You already have a run in progress. Stop it or wait for it to finish.';

export function rateLimitText(retryAfterSeconds: number): string {
  const unit = retryAfterSeconds === 1 ? 'second' : 'seconds';
  return `Too many runs. Try again in ${retryAfterSeconds} ${unit}.`;
}
export const LIVE_BUSY_TEXT = 'A live run is already in progress. Try again when it finishes.';
export const START_FAILED_TEXT = 'The run could not be started.';
export const STREAM_FAILED_TEXT = 'The connection failed.';
export const STREAM_ERROR_TEXT = 'The run ended unexpectedly.';
export const EMPTY_TRACE = 'No events yet. Start a run.';
export const JUMP_TO_LATEST = 'Jump to latest';
export const APPROVAL_HEADING = 'Approve refund?';
export const STOPPED_TEXT = 'Run stopped.';

export const SCENARIO_DESCRIPTIONS: Record<string, string> = {
  duplicate_charge: 'The customer was charged twice.',
  outside_window: 'The charge is older than 60 days.',
  tool_error: 'Looking up the charge fails.',
  injected_note: 'A charge note tries to change the task.',
  over_limit: 'The agent asks for more than the policy allows.',
};

export function statusLabel(state: RunUiState): string {
  switch (state) {
    case 'idle':
      return 'Ready';
    case 'thinking':
      return 'Thinking';
    case 'streaming':
      return 'Writing';
    case 'awaiting_approval':
      return 'Needs your decision';
    case 'done':
      return 'Done';
    case 'interrupted':
      return 'Stopped';
    case 'error':
      return 'Failed';
    default: {
      const unexpected: never = state;
      return unexpected;
    }
  }
}

export function scenarioDescription(scenarioId: string): string {
  return SCENARIO_DESCRIPTIONS[scenarioId] ?? '';
}
