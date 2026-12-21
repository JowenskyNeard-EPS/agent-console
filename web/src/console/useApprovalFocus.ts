import { useEffect, useMemo, useRef } from 'react';
import type { FocusRequest, FocusTarget, FormRefs } from './approval-form-types.js';

export function useFormRefs(): FormRefs {
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const rejectButtonRef = useRef<HTMLButtonElement>(null);
  const amountFieldRef = useRef<HTMLInputElement>(null);
  const reasonFieldRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  // One object for the card's lifetime. A new object each render would re-run the focus effect
  // on every keystroke and pull focus back to the last target.
  return useMemo(
    () => ({ editButtonRef, rejectButtonRef, amountFieldRef, reasonFieldRef, errorRef }),
    [],
  );
}

// Focus moves after the render that shows its target, so the element exists when it is focused.
export function useFocusRequest(focusRequest: FocusRequest, refs: FormRefs): void {
  useEffect(() => {
    if (focusRequest === null) {
      return;
    }
    focusElement(refs, focusRequest.target);
  }, [focusRequest, refs]);
}

function focusElement(refs: FormRefs, target: FocusTarget): void {
  switch (target) {
    case 'error':
      refs.errorRef.current?.focus();
      return;
    case 'amount':
      refs.amountFieldRef.current?.focus();
      return;
    case 'reason':
      refs.reasonFieldRef.current?.focus();
      return;
    case 'edit':
      refs.editButtonRef.current?.focus();
      return;
    case 'reject':
      refs.rejectButtonRef.current?.focus();
      return;
    default: {
      const unexpected: never = target;
      return unexpected;
    }
  }
}
