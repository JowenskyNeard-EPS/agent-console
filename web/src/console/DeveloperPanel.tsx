import type { ReactElement } from 'react';
import {
  formatLastInput,
  formatLastTransition,
  RUN_UI_STATES,
  TRANSITION_TABLE,
  type AppliedTransition,
  type RunUiState,
  type RunViewState,
  type TransitionRow,
} from '../state/run-state.js';

type DeveloperPanelProps = {
  view: RunViewState;
};

export function DeveloperPanel({ view }: DeveloperPanelProps): ReactElement {
  return (
    <div className="stack">
      <dl>
        <dt>Current state</dt>
        <dd>{view.state}</dd>
        <dt>Last input event</dt>
        <dd>{formatLastInput(view.lastInputEvent)}</dd>
        <dt>Last transition</dt>
        <dd>{formatLastTransition(view.lastTransition)}</dd>
      </dl>
      <StateDiagram current={view.state} highlight={view.lastTransition} />
      <TransitionTable highlight={view.lastTransition} />
    </div>
  );
}

function StateDiagram({
  current,
  highlight,
}: {
  current: RunUiState;
  highlight: AppliedTransition | null;
}): ReactElement {
  return (
    <div className="state-diagram" aria-label="State diagram">
      {RUN_UI_STATES.map((state) => (
        <div
          key={state}
          className={state === current ? 'state-node is-current' : 'state-node'}
          aria-current={state === current ? 'true' : undefined}
        >
          <p className="state-name">{state}</p>
          <EdgeList from={state} highlight={highlight} />
        </div>
      ))}
    </div>
  );
}

function EdgeList({
  from,
  highlight,
}: {
  from: RunUiState;
  highlight: AppliedTransition | null;
}): ReactElement {
  const edges = TRANSITION_TABLE.filter((row) => row.from === from);
  if (edges.length === 0) {
    return <p className="muted">No outgoing moves</p>;
  }
  return (
    <ul className="edge-list">
      {edges.map((row) => (
        <li
          key={row.input}
          className={isHighlighted(row, highlight) ? 'is-highlighted' : undefined}
        >
          {row.input} to {row.to}
        </li>
      ))}
    </ul>
  );
}

function TransitionTable({ highlight }: { highlight: AppliedTransition | null }): ReactElement {
  return (
    <div
      className="table-scroll"
      tabIndex={0}
      role="region"
      aria-label="Transition table scroll area"
    >
      <table>
        <caption>Transition table</caption>
        <thead>
          <tr>
            <th scope="col">From</th>
            <th scope="col">Input</th>
            <th scope="col">To</th>
          </tr>
        </thead>
        <tbody>
          {TRANSITION_TABLE.map((row) => (
            <tr
              key={`${row.from}-${row.input}`}
              className={isHighlighted(row, highlight) ? 'is-highlighted' : undefined}
            >
              <td>{row.from}</td>
              <td>{row.input}</td>
              <td>{row.to}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function isHighlighted(row: TransitionRow, highlight: AppliedTransition | null): boolean {
  if (highlight === null || highlight.kind !== 'applied') {
    return false;
  }
  return highlight.from === row.from && highlight.input === row.input && highlight.to === row.to;
}
