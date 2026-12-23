import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import {
  findTypeaheadIndex,
  getMovedIndex,
  getOpeningIndex,
  isTypeaheadKey,
  shouldOpenUpward,
} from './select-keys.js';

const TYPEAHEAD_RESET_MS = 500;

export type SelectOption = {
  value: string;
  label: string;
};

export type SelectRefs = {
  wrapRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  popupRef: RefObject<HTMLUListElement | null>;
};

type SelectPopupInput = {
  refs: SelectRefs;
  options: SelectOption[];
  value: string;
  isDisabled: boolean;
  onChange: (value: string) => void;
};

export type SelectPopup = {
  isOpen: boolean;
  isOpenUpward: boolean;
  activeIndex: number;
  selectedIndex: number;
  toggle: () => void;
  close: () => void;
  choose: (index: number) => void;
  setActiveIndex: (index: number) => void;
  handleKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  handleKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

type Typeahead = { typedText: string; resetTimeoutId: number | undefined };

export function useSelectPopup(input: SelectPopupInput): SelectPopup {
  const [isOpenChosen, setIsOpenChosen] = useState(false);
  const [isOpenUpward, setIsOpenUpward] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const { wrapRef, triggerRef, popupRef } = input.refs;
  const typeaheadRef = useRef<Typeahead>({ typedText: '', resetTimeoutId: undefined });
  const [wasDisabled, setWasDisabled] = useState(input.isDisabled);
  // Becoming disabled closes the list for good, so it does not reappear when the run ends.
  if (wasDisabled !== input.isDisabled) {
    setWasDisabled(input.isDisabled);
    if (input.isDisabled) {
      setIsOpenChosen(false);
    }
  }
  const isOpen = isOpenChosen && !input.isDisabled;
  const selectedIndex = Math.max(
    0,
    input.options.findIndex((option) => option.value === input.value),
  );

  useCloseOnOutsidePointer(isOpen, wrapRef, setIsOpenChosen);
  useKeepActiveOptionInView(isOpen, activeIndex, popupRef);
  useClearTypeaheadOnUnmount(typeaheadRef);

  function open(nextActiveIndex: number): void {
    if (input.isDisabled) {
      return;
    }
    setIsOpenUpward(measureOpenUpward(triggerRef.current, popupRef.current));
    setActiveIndex(nextActiveIndex);
    setIsOpenChosen(true);
  }

  function close(): void {
    setIsOpenChosen(false);
  }

  function choose(index: number): void {
    const option = input.options[index];
    if (option !== undefined && option.value !== input.value) {
      input.onChange(option.value);
    }
    close();
    triggerRef.current?.focus();
  }

  function toggle(): void {
    if (isOpen) {
      close();
      return;
    }
    triggerRef.current?.focus();
    open(selectedIndex);
  }

  function findTypedIndex(key: string, fromIndex: number): number | null {
    const typeahead = typeaheadRef.current;
    window.clearTimeout(typeahead.resetTimeoutId);
    typeahead.typedText += key;
    typeahead.resetTimeoutId = window.setTimeout(() => {
      typeahead.typedText = '';
    }, TYPEAHEAD_RESET_MS);
    // A first letter looks past the current option, so pressing it again cycles through matches.
    const startIndex = typeahead.typedText.length === 1 ? fromIndex + 1 : fromIndex;
    const labels = input.options.map((option) => option.label);
    return findTypeaheadIndex(labels, typeahead.typedText, startIndex);
  }

  function handleClosedKey(event: KeyboardEvent<HTMLButtonElement>): void {
    const openingIndex = getOpeningIndex(event.key, selectedIndex, input.options.length);
    if (openingIndex !== null) {
      event.preventDefault();
      open(openingIndex);
      return;
    }
    if (isTypeaheadKey(event)) {
      event.preventDefault();
      open(findTypedIndex(event.key, selectedIndex) ?? selectedIndex);
    }
  }

  function handleOpenKey(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(activeIndex);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const movedIndex = getMovedIndex(event.key, activeIndex, input.options.length);
    if (movedIndex !== null) {
      event.preventDefault();
      setActiveIndex(movedIndex);
      return;
    }
    if (isTypeaheadKey(event)) {
      event.preventDefault();
      setActiveIndex(findTypedIndex(event.key, activeIndex) ?? activeIndex);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'Tab') {
      close();
      return;
    }
    // Space acts on key up, like a native button. Stopping it here keeps the page from scrolling.
    if (event.key === ' ') {
      event.preventDefault();
      return;
    }
    if (isOpen) {
      handleOpenKey(event);
      return;
    }
    handleClosedKey(event);
  }

  // Cancelling key up also cancels the click a button fires for Space, so it does not toggle twice.
  function handleKeyUp(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key !== ' ') {
      return;
    }
    event.preventDefault();
    if (isOpen) {
      choose(activeIndex);
      return;
    }
    open(selectedIndex);
  }

  return {
    isOpen,
    isOpenUpward,
    activeIndex,
    selectedIndex,
    toggle,
    close,
    choose,
    setActiveIndex,
    handleKeyDown,
    handleKeyUp,
  };
}

function measureOpenUpward(trigger: HTMLElement | null, popup: HTMLElement | null): boolean {
  if (trigger === null || popup === null) {
    return false;
  }
  const triggerBox = trigger.getBoundingClientRect();
  return shouldOpenUpward({
    triggerTopPx: triggerBox.top,
    triggerBottomPx: triggerBox.bottom,
    popupHeightPx: popup.offsetHeight,
    viewportHeightPx: window.innerHeight,
  });
}

function useCloseOnOutsidePointer(
  isOpen: boolean,
  wrapRef: RefObject<HTMLDivElement | null>,
  setIsOpenChosen: (isOpen: boolean) => void,
): void {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function handlePointerDown(event: PointerEvent): void {
      const wrap = wrapRef.current;
      if (wrap !== null && event.target instanceof Node && wrap.contains(event.target)) {
        return;
      }
      setIsOpenChosen(false);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, wrapRef, setIsOpenChosen]);
}

// Scrolls the popup, not the page, so the active option stays visible in a long list.
function useKeepActiveOptionInView(
  isOpen: boolean,
  activeIndex: number,
  popupRef: RefObject<HTMLUListElement | null>,
): void {
  useEffect(() => {
    const popup = popupRef.current;
    const option = popup?.children[activeIndex];
    if (!isOpen || popup === null || !(option instanceof HTMLElement)) {
      return;
    }
    const optionBottomPx = option.offsetTop + option.offsetHeight;
    if (option.offsetTop < popup.scrollTop) {
      popup.scrollTop = option.offsetTop;
    } else if (optionBottomPx > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = optionBottomPx - popup.clientHeight;
    }
  }, [isOpen, activeIndex, popupRef]);
}

function useClearTypeaheadOnUnmount(typeaheadRef: RefObject<Typeahead>): void {
  useEffect(() => {
    const typeahead = typeaheadRef.current;
    return () => {
      window.clearTimeout(typeahead.resetTimeoutId);
    };
  }, [typeaheadRef]);
}
