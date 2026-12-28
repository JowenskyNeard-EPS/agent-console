import { renderHook } from '@testing-library/react';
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
});
