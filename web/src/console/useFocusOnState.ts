import { useEffect, useRef, type RefObject } from 'react';
import type { RunUiState } from '../state/run-state.js';

export type MobileTab = 'run' | 'trace' | 'developer';

type FocusRefs = {
  primaryRef: RefObject<HTMLButtonElement | null>;
  outcomeRef: RefObject<HTMLElement | null>;
  errorRef: RefObject<HTMLElement | null>;
  approvalRef: RefObject<HTMLElement | null>;
  badgeRef: RefObject<HTMLButtonElement | null>;
};

export function useFocusOnState(
  state: RunUiState,
  isNarrow: boolean,
  mobileTab: MobileTab,
  refs: FocusRefs,
): void {
  const previous = useRef<RunUiState | null>(null);

  useEffect(() => {
    const prior = previous.current;
    previous.current = state;
    if (prior === null || prior === state) {
      return;
    }
    const target = focusTarget(state, isNarrow, mobileTab, refs);
    target?.focus();
  }, [state, isNarrow, mobileTab, refs]);
}

function focusTarget(
  state: RunUiState,
  isNarrow: boolean,
  mobileTab: MobileTab,
  refs: FocusRefs,
): HTMLElement | null {
  if (state === 'thinking' || state === 'interrupted') {
    return refs.primaryRef.current;
  }
  if (state === 'error') {
    return refs.errorRef.current;
  }
  if (state === 'done') {
    return refs.outcomeRef.current;
  }
  if (state === 'awaiting_approval') {
    return approvalTarget(isNarrow, mobileTab, refs);
  }
  return null;
}

function approvalTarget(
  isNarrow: boolean,
  mobileTab: MobileTab,
  refs: FocusRefs,
): HTMLElement | null {
  if (isNarrow && mobileTab !== 'run') {
    return refs.badgeRef.current;
  }
  return refs.approvalRef.current;
}
