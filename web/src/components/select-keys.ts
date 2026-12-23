// Pure key rules for the scenario combobox, kept apart from React so they are easy to test.

// Keys that open a closed popup, and the option each one makes active.
export function getOpeningIndex(
  key: string,
  selectedIndex: number,
  optionCount: number,
): number | null {
  if (key === 'Enter' || key === 'ArrowDown' || key === 'ArrowUp') {
    return selectedIndex;
  }
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return optionCount - 1;
  }
  return null;
}

// Keys that move the active option in an open popup. Moves stop at the ends; they do not wrap.
export function getMovedIndex(
  key: string,
  activeIndex: number,
  optionCount: number,
): number | null {
  if (key === 'ArrowDown') {
    return Math.min(activeIndex + 1, optionCount - 1);
  }
  if (key === 'ArrowUp') {
    return Math.max(activeIndex - 1, 0);
  }
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return optionCount - 1;
  }
  return null;
}

// A single printable character, typed without a modifier, counts toward type-to-jump.
// Space is left out because it chooses the active option.
export function isTypeaheadKey(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  return event.key.length === 1 && event.key !== ' ';
}

// The first label, searching forward from startIndex and wrapping, that starts with the typed text.
export function findTypeaheadIndex(
  labels: string[],
  typedText: string,
  startIndex: number,
): number | null {
  const normalizedText = typedText.toLowerCase();
  for (let offset = 0; offset < labels.length; offset += 1) {
    const index = (startIndex + offset) % labels.length;
    const label = labels[index] ?? '';
    if (label.toLowerCase().startsWith(normalizedText)) {
      return index;
    }
  }
  return null;
}

// Opens upward only when the popup does not fit below the trigger and there is more room above.
export function shouldOpenUpward(box: {
  triggerTopPx: number;
  triggerBottomPx: number;
  popupHeightPx: number;
  viewportHeightPx: number;
}): boolean {
  const roomBelowPx = box.viewportHeightPx - box.triggerBottomPx;
  const roomAbovePx = box.triggerTopPx;
  return roomBelowPx < box.popupHeightPx && roomAbovePx > roomBelowPx;
}

export type PopupPlacement = {
  isOpenUpward: boolean;
  maxHeightPx: number;
};

// Where the popup opens and how tall it may grow. It opens upward by the rule above. Its height is
// the smaller of the cap and the room on the side it opens toward, less the gap between the field
// and the popup, so it never runs past the viewport edge. Taller content scrolls inside the list.
export function getPopupPlacement(box: {
  triggerTopPx: number;
  triggerBottomPx: number;
  popupHeightPx: number;
  viewportHeightPx: number;
  maxHeightCapPx: number;
  gapPx: number;
}): PopupPlacement {
  const isOpenUpward = shouldOpenUpward(box);
  const roomPx = isOpenUpward ? box.triggerTopPx : box.viewportHeightPx - box.triggerBottomPx;
  const fittedHeightPx = Math.floor(Math.min(box.maxHeightCapPx, roomPx - box.gapPx));
  return { isOpenUpward, maxHeightPx: Math.max(0, fittedHeightPx) };
}
