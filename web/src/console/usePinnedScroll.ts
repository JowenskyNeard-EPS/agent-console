import { useEffect, useRef, useState, type RefObject } from 'react';

const PIN_THRESHOLD_PX = 48;

type PinnedScroll = {
  showJump: boolean;
  onScroll: () => void;
  jumpToLatest: () => void;
};

export function usePinnedScroll(
  scrollKey: string,
  scrollerRef: RefObject<HTMLDivElement | null>,
  endRef: RefObject<HTMLDivElement | null>,
): PinnedScroll {
  const [isPinned, setIsPinned] = useState(true);
  // The log content last scrolled for, starting with the content at first render. Nothing new has
  // arrived at first render, so scrolling then would only move the page under the reader (and
  // under a click that is about to land).
  const scrolledKeyRef = useRef(scrollKey);

  useEffect(() => {
    if (!isPinned || scrolledKeyRef.current === scrollKey) {
      return;
    }
    scrolledKeyRef.current = scrollKey;
    scrollToEnd(endRef.current);
  }, [isPinned, scrollKey, endRef]);

  function onScroll(): void {
    const scroller = scrollerRef.current;
    if (scroller === null) {
      return;
    }
    setIsPinned(distanceFromBottom(scroller) < PIN_THRESHOLD_PX);
  }

  function jumpToLatest(): void {
    scrollToEnd(endRef.current);
    setIsPinned(true);
  }

  return { showJump: !isPinned, onScroll, jumpToLatest };
}

function distanceFromBottom(element: HTMLElement): number {
  return element.scrollHeight - element.scrollTop - element.clientHeight;
}

function scrollToEnd(element: HTMLElement | null): void {
  if (element === null || typeof element.scrollIntoView !== 'function') {
    return;
  }
  element.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
}

function scrollBehavior(): ScrollBehavior {
  if (typeof window.matchMedia !== 'function') {
    return 'auto';
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return 'auto';
  }
  return 'smooth';
}
