import type { AppliedTransition, RunUiState, TransitionInput } from '../state/run-state.js';
import type { StateMapModel, StateMove } from '../state/state-map.js';

export function stayInputsFor(model: StateMapModel, state: RunUiState): TransitionInput[] {
  for (const stay of model.stays) {
    if (stay.state === state) {
      return stay.inputs;
    }
  }
  return [];
}

export function isMoveInputHighlighted(
  move: StateMove,
  input: TransitionInput,
  highlight: AppliedTransition | null,
): boolean {
  if (highlight === null || highlight.kind !== 'applied') {
    return false;
  }
  return highlight.from === move.from && highlight.to === move.to && highlight.input === input;
}

export function isExitInputHighlighted(
  input: TransitionInput,
  to: RunUiState,
  highlight: AppliedTransition | null,
): boolean {
  if (highlight === null || highlight.kind !== 'applied') {
    return false;
  }
  return highlight.input === input && highlight.to === to && highlight.from !== highlight.to;
}
