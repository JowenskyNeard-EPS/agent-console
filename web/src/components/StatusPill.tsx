import type { ReactElement } from 'react';
import type { RunUiState } from '../state/run-state.js';
import { statusLabel } from '../console/labels.js';

type StatusPillProps = {
  state: RunUiState;
};

export function StatusPill({ state }: StatusPillProps): ReactElement {
  return (
    <p className={`status-pill status-pill--${state}`}>
      {state === 'thinking' ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        <StatusMark state={state} />
      )}
      <span>{statusLabel(state)}</span>
    </p>
  );
}

function StatusMark({ state }: { state: RunUiState }): ReactElement {
  return (
    <svg className="status-icon" viewBox="0 0 16 16" aria-hidden="true">
      {state === 'done' ? <polyline points="3,8 6,12 13,4" /> : null}
      {state === 'error' ? <path d="M4 4 L12 12 M12 4 L4 12" /> : null}
      {state === 'interrupted' ? <rect x="4" y="4" width="8" height="8" /> : null}
      {state === 'awaiting_approval' ? <polygon points="8,2 14,8 8,14 2,8" /> : null}
      {state === 'streaming' ? <path d="M3 13 L8 3 L13 13" /> : null}
      {state === 'idle' || state === 'thinking' ? <circle cx="8" cy="8" r="5" /> : null}
    </svg>
  );
}
