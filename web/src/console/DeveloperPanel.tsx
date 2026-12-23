import type { ReactElement } from 'react';
import { formatLastInput, formatLastTransition, type RunViewState } from '../state/run-state.js';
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
    </div>
  );
}
