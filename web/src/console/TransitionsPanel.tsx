import type { ReactElement } from 'react';
import {
  TRANSITION_TABLE,
  type AppliedTransition,
  type TransitionRow,
} from '../state/run-state.js';

const HEADING_ID = 'transitions-heading';

type TransitionsPanelProps = {
  highlight: AppliedTransition | null;
};

export function TransitionsPanel({ highlight }: TransitionsPanelProps): ReactElement {
  return (
    <div className="stack">
      <h2 className="section-title" id={HEADING_ID}>
        Transition table
      </h2>
      <div
        className="table-scroll"
        tabIndex={0}
        role="region"
        aria-label="Transition table scroll area"
      >
        <table aria-labelledby={HEADING_ID}>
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
    </div>
  );
}

function isHighlighted(row: TransitionRow, highlight: AppliedTransition | null): boolean {
  if (highlight === null || highlight.kind !== 'applied') {
    return false;
  }
  return highlight.from === row.from && highlight.input === row.input && highlight.to === row.to;
}
