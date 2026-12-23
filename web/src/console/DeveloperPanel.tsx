import type { ReactElement } from 'react';
import { Disclosure } from '../components/Disclosure.js';
import {
  formatLastInput,
  formatLastTransition,
  TRANSITION_TABLE,
  type AppliedTransition,
  type RunViewState,
  type TransitionRow,
} from '../state/run-state.js';
import { StateMap } from './StateMap.js';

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
      <StateMap current={view.state} highlight={view.lastTransition} />
      <Disclosure summary={`Transition table (${TRANSITION_TABLE.length} rows)`}>
        <TransitionTable highlight={view.lastTransition} />
      </Disclosure>
    </div>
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
