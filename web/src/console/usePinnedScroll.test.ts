import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePinnedScroll } from './usePinnedScroll.js';

function makeRefs() {
  const endElement = document.createElement('div');
  const scrollIntoView = vi.fn();
  endElement.scrollIntoView = scrollIntoView;
  const scrollerRef = { current: document.createElement('div') };
  const endRef = { current: endElement };
  return { scrollerRef, endRef, scrollIntoView };
}

describe('usePinnedScroll', () => {
  it('does not scroll when the page loads, so the page stays where the reader is', () => {
    const { scrollerRef, endRef, scrollIntoView } = makeRefs();
    renderHook(() => usePinnedScroll('idle-key', scrollerRef, endRef));
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('scrolls to the end once new log content arrives', () => {
    const { scrollerRef, endRef, scrollIntoView } = makeRefs();
    const { rerender } = renderHook(
      ({ scrollKey }: { scrollKey: string }) => usePinnedScroll(scrollKey, scrollerRef, endRef),
      { initialProps: { scrollKey: 'idle-key' } },
    );
    rerender({ scrollKey: 'idle-key' });
    expect(scrollIntoView).not.toHaveBeenCalled();

    rerender({ scrollKey: 'thinking-key' });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('waits while the reader is scrolled up, then scrolls once when they come back down', () => {
    const { scrollerRef, endRef, scrollIntoView } = makeRefs();
    const scroller = scrollerRef.current;
    Object.defineProperty(scroller, 'scrollHeight', { value: 1000 });
    Object.defineProperty(scroller, 'clientHeight', { value: 400 });
    const { result, rerender } = renderHook(
      ({ scrollKey }: { scrollKey: string }) => usePinnedScroll(scrollKey, scrollerRef, endRef),
      { initialProps: { scrollKey: 'idle-key' } },
    );

    scroller.scrollTop = 0;
    act(() => result.current.onScroll());
    expect(result.current.showJump).toBe(true);
    rerender({ scrollKey: 'thinking-key' });
    expect(scrollIntoView).not.toHaveBeenCalled();

    scroller.scrollTop = 600;
    act(() => result.current.onScroll());
    expect(result.current.showJump).toBe(false);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });
});
