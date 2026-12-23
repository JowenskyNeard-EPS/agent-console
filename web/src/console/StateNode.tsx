import type { ReactElement } from 'react';
import type { AppliedTransition, RunUiState, TransitionInput } from '../state/run-state.js';
import { StateIcon } from './state-icons.js';

type StateNodeProps = {
  state: RunUiState;
  current: RunUiState;
  stayInputs: readonly TransitionInput[];
  highlight: AppliedTransition | null;
};

export function StateNode({ state, current, stayInputs, highlight }: StateNodeProps): ReactElement {
  const isCurrent = state === current;
  return (
    <div
      className={isCurrent ? 'state-map-node is-current' : 'state-map-node'}
      aria-current={isCurrent ? 'true' : undefined}
    >
      <p className="state-map-name">
        <StateIcon state={state} />
        <span className="state-map-label">{state}</span>
        <span className={isCurrent ? 'state-map-current' : 'state-map-current is-reserved'}>
          Current
        </span>
      </p>
      <StayChips state={state} stayInputs={stayInputs} highlight={highlight} />
    </div>
  );
}

function StayChips({
  state,
  stayInputs,
  highlight,
}: {
  state: RunUiState;
  stayInputs: readonly TransitionInput[];
  highlight: AppliedTransition | null;
}): ReactElement | null {
  if (stayInputs.length === 0) {
    return null;
  }
  return (
    <ul className="state-map-stays">
      {stayInputs.map((input) => (
        <li
          key={input}
          className={isStayHighlighted(state, input, highlight) ? 'is-highlighted' : undefined}
        >
          {input}
        </li>
      ))}
    </ul>
  );
}

function isStayHighlighted(
  state: RunUiState,
  input: TransitionInput,
  highlight: AppliedTransition | null,
): boolean {
  if (highlight === null || highlight.kind !== 'applied') {
    return false;
  }
  return highlight.from === state && highlight.to === state && highlight.input === input;
}
