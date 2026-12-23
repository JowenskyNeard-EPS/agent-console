import type { ReactElement } from 'react';
import type { AppliedTransition, RunUiState, TransitionInput } from '../state/run-state.js';
import { buildStateMap, type StateMapModel, type StateMove } from '../state/state-map.js';
import { StateNode } from './StateNode.js';
import { isExitInputHighlighted, isMoveInputHighlighted, stayInputsFor } from './state-map-view.js';

const STATE_MAP = buildStateMap();

const RUNNING_PATH: readonly RunUiState[] = ['idle', 'thinking', 'streaming', 'awaiting_approval'];

const TERMINAL_STATES: readonly RunUiState[] = ['done', 'error', 'interrupted'];

type StateMapProps = {
  current: RunUiState;
  highlight: AppliedTransition | null;
};

export function StateMap({ current, highlight }: StateMapProps): ReactElement {
  return (
    <div className="state-map" role="group" aria-label="State map">
      {RUNNING_PATH.map((state) => (
        <StateStep key={state} state={state} current={current} highlight={highlight} />
      ))}
      <ExitBlock highlight={highlight} />
      {TERMINAL_STATES.map((state) => (
        <StateStep key={state} state={state} current={current} highlight={highlight} />
      ))}
    </div>
  );
}

function StateStep({
  state,
  current,
  highlight,
}: {
  state: RunUiState;
  current: RunUiState;
  highlight: AppliedTransition | null;
}): ReactElement {
  return (
    <div className="state-map-step">
      <StateNode
        state={state}
        current={current}
        stayInputs={stayInputsFor(STATE_MAP, state)}
        highlight={highlight}
      />
      <OutgoingMoves from={state} highlight={highlight} />
    </div>
  );
}

function OutgoingMoves({
  from,
  highlight,
}: {
  from: RunUiState;
  highlight: AppliedTransition | null;
}): ReactElement | null {
  const moves = movesFrom(STATE_MAP, from);
  if (moves.length === 0) {
    return null;
  }
  return (
    <ul className="state-map-moves" aria-label={`Moves from ${from}`}>
      {moveLines(moves, highlight)}
    </ul>
  );
}

function ExitBlock({ highlight }: { highlight: AppliedTransition | null }): ReactElement {
  return (
    <div className="state-map-exits">
      <p className="state-map-exit-label">From any running state</p>
      <ul className="state-map-moves" aria-label="Moves from any running state">
        {STATE_MAP.exitGroups.map((exitGroup) => (
          <li
            key={exitGroup.input}
            className={
              isExitInputHighlighted(exitGroup.input, exitGroup.to, highlight)
                ? 'is-highlighted'
                : undefined
            }
          >
            <MoveLine input={exitGroup.input} to={exitGroup.to} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function MoveLine({ input, to }: { input: TransitionInput; to: RunUiState }): ReactElement {
  return (
    <span className="state-map-move">
      <span>{input}</span>
      <span className="state-map-arrow" aria-hidden="true">
        →
      </span>
      <span className="visually-hidden">to</span>
      <span>{to}</span>
    </span>
  );
}

function movesFrom(model: StateMapModel, from: RunUiState): StateMove[] {
  const moves: StateMove[] = [];
  for (const move of model.moves) {
    if (move.from === from) {
      moves.push(move);
    }
  }
  return moves;
}

function moveLines(
  moves: readonly StateMove[],
  highlight: AppliedTransition | null,
): ReactElement[] {
  const lines: ReactElement[] = [];
  for (const move of moves) {
    for (const input of move.inputs) {
      lines.push(
        <li
          key={`${move.from}-${input}-${move.to}`}
          className={isMoveInputHighlighted(move, input, highlight) ? 'is-highlighted' : undefined}
        >
          <MoveLine input={input} to={move.to} />
        </li>,
      );
    }
  }
  return lines;
}
