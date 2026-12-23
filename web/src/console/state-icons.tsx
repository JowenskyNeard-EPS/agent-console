import type { ReactElement } from 'react';
import type { RunUiState } from '../state/run-state.js';

type StateIconProps = {
  state: RunUiState;
};

export function StateIcon({ state }: StateIconProps): ReactElement {
  return (
    <svg
      className="state-icon"
      viewBox="3 3 18 18"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <StateIconMark state={state} />
    </svg>
  );
}

function StateIconMark({ state }: { state: RunUiState }): ReactElement {
  switch (state) {
    case 'idle':
      return <circle cx="12" cy="12" r="7" />;
    case 'thinking':
      return (
        <>
          <circle cx="6" cy="12" r="1.5" />
          <circle cx="12" cy="12" r="1.5" />
          <circle cx="18" cy="12" r="1.5" />
        </>
      );
    case 'streaming':
      return (
        <>
          <path d="M4 8c2.5-2 5.5-2 8 0s5.5 2 8 0" />
          <path d="M4 12c2.5-2 5.5-2 8 0s5.5 2 8 0" />
          <path d="M4 16c2.5-2 5.5-2 8 0s5.5 2 8 0" />
        </>
      );
    case 'awaiting_approval':
      return <path d="M12 3.5 19 6.5v5.2c0 4.2-2.8 7.2-7 8.8-4.2-1.6-7-4.6-7-8.8V6.5L12 3.5z" />;
    case 'done':
      return <path d="M5 12.5 10 17.5 19 7.5" />;
    case 'error':
      return <path d="M7 7 17 17 M17 7 7 17" />;
    case 'interrupted':
      return <rect x="7" y="7" width="10" height="10" />;
    default: {
      const unexpected: never = state;
      throw new Error(`Unexpected state ${String(unexpected)}`);
    }
  }
}
