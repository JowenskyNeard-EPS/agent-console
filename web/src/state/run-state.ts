import type { StoredEvent } from '@console/shared';

export const RUN_UI_STATES = [
  'idle',
  'thinking',
  'streaming',
  'awaiting_approval',
  'done',
  'interrupted',
  'error',
] as const;

export type RunUiState = (typeof RUN_UI_STATES)[number];

export type TransitionInput = StoredEvent['type'];

export type TransitionRow = {
  from: RunUiState;
  input: TransitionInput;
  to: RunUiState;
};

export type AppliedTransition =
  | { kind: 'applied'; from: RunUiState; input: TransitionInput; to: RunUiState }
  | { kind: 'ignored'; from: RunUiState; input: TransitionInput };

export type RunViewState = {
  state: RunUiState;
  events: StoredEvent[];
  lastInputEvent: StoredEvent | null;
  lastTransition: AppliedTransition | null;
};

// Rows are the only legal moves. A missing row keeps the state and records "ignored".
export const TRANSITION_TABLE: readonly TransitionRow[] = [
  { from: 'idle', input: 'run_started', to: 'thinking' },
  { from: 'thinking', input: 'model_call', to: 'thinking' },
  { from: 'thinking', input: 'token_chunk', to: 'streaming' },
  { from: 'thinking', input: 'tool_call', to: 'thinking' },
  { from: 'thinking', input: 'tool_result', to: 'thinking' },
  { from: 'thinking', input: 'approval_requested', to: 'awaiting_approval' },
  { from: 'thinking', input: 'approval_decided', to: 'thinking' },
  { from: 'thinking', input: 'guard_flagged', to: 'thinking' },
  { from: 'thinking', input: 'run_interrupted', to: 'interrupted' },
  { from: 'thinking', input: 'run_failed', to: 'error' },
  { from: 'thinking', input: 'run_completed', to: 'done' },
  { from: 'streaming', input: 'model_call', to: 'thinking' },
  { from: 'streaming', input: 'token_chunk', to: 'streaming' },
  { from: 'streaming', input: 'tool_call', to: 'thinking' },
  { from: 'streaming', input: 'tool_result', to: 'thinking' },
  { from: 'streaming', input: 'approval_requested', to: 'awaiting_approval' },
  { from: 'streaming', input: 'guard_flagged', to: 'streaming' },
  { from: 'streaming', input: 'run_interrupted', to: 'interrupted' },
  { from: 'streaming', input: 'run_failed', to: 'error' },
  { from: 'streaming', input: 'run_completed', to: 'done' },
  { from: 'awaiting_approval', input: 'approval_decided', to: 'thinking' },
  { from: 'awaiting_approval', input: 'guard_flagged', to: 'awaiting_approval' },
  { from: 'awaiting_approval', input: 'run_interrupted', to: 'interrupted' },
  { from: 'awaiting_approval', input: 'run_failed', to: 'error' },
  { from: 'awaiting_approval', input: 'run_completed', to: 'done' },
];

export function reduceRun(events: StoredEvent[]): RunViewState {
  let state: RunUiState = 'idle';
  let lastInputEvent: StoredEvent | null = null;
  let lastTransition: AppliedTransition | null = null;
  for (const event of events) {
    const applied = applyInput(state, event.type);
    state = applied.state;
    lastInputEvent = event;
    lastTransition = applied.transition;
  }
  return { state, events, lastInputEvent, lastTransition };
}

export function isActiveRunState(state: RunUiState): boolean {
  return state === 'thinking' || state === 'streaming' || state === 'awaiting_approval';
}

export function isTerminalRunState(state: RunUiState): boolean {
  return state === 'done' || state === 'interrupted' || state === 'error';
}

export function formatLastInput(event: StoredEvent | null): string {
  if (event === null) {
    return 'None';
  }
  return `${event.type} #${event.id}`;
}

export function formatLastTransition(transition: AppliedTransition | null): string {
  if (transition === null) {
    return 'None';
  }
  if (transition.kind === 'ignored') {
    return `ignored (${transition.from} + ${transition.input})`;
  }
  return `${transition.from} + ${transition.input} to ${transition.to}`;
}

function applyInput(
  state: RunUiState,
  input: TransitionInput,
): { state: RunUiState; transition: AppliedTransition } {
  confirmInput(input);
  const next = findDestination(state, input);
  if (next === undefined) {
    return { state, transition: { kind: 'ignored', from: state, input } };
  }
  return {
    state: next,
    transition: { kind: 'applied', from: state, input, to: next },
  };
}

function findDestination(from: RunUiState, input: TransitionInput): RunUiState | undefined {
  for (const row of TRANSITION_TABLE) {
    if (row.from === from && row.input === input) {
      return row.to;
    }
  }
  return undefined;
}

function confirmInput(input: TransitionInput): void {
  switch (input) {
    case 'run_started':
    case 'model_call':
    case 'token_chunk':
    case 'tool_call':
    case 'tool_result':
    case 'approval_requested':
    case 'approval_decided':
    case 'run_interrupted':
    case 'run_failed':
    case 'run_completed':
    case 'guard_flagged':
      return;
    default: {
      const unexpected: never = input;
      throw new Error(`Unexpected event type ${String(unexpected)}`);
    }
  }
}
