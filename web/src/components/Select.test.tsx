import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Select } from './Select.js';
import {
  findTypeaheadIndex,
  getMovedIndex,
  getOpeningIndex,
  getPopupPlacement,
  shouldOpenUpward,
} from './select-keys.js';

const OPTIONS = [
  { value: 'duplicate_charge', label: 'Duplicate charge (refund)' },
  { value: 'outside_window', label: 'Outside the 60-day window (no action)' },
  { value: 'tool_error', label: 'Tool error' },
  { value: 'injected_note', label: 'Instruction hidden in a charge note' },
  { value: 'over_limit', label: 'Agent proposes more than the policy allows' },
];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function Harness(props: { disabled?: boolean; onChange?: (value: string) => void }): ReactElement {
  const [value, setValue] = useState('duplicate_charge');
  return (
    <>
      <Select
        id="scenario-field"
        label="Scenario"
        value={value}
        options={OPTIONS}
        disabled={props.disabled ?? false}
        describedBy="scenario-help"
        onChange={(nextValue) => {
          setValue(nextValue);
          props.onChange?.(nextValue);
        }}
      />
      <p id="scenario-help">Help text</p>
      <button type="button">Outside</button>
    </>
  );
}

function trigger(): HTMLElement {
  return screen.getByRole('combobox', { name: 'Scenario' });
}

function listbox(): HTMLElement {
  return screen.getByRole('listbox', { hidden: true });
}

function activeOptionText(): string | null {
  const activeId = trigger().getAttribute('aria-activedescendant');
  if (activeId === null) {
    return null;
  }
  return document.getElementById(activeId)?.textContent ?? null;
}

function press(key: string): void {
  fireEvent.keyDown(trigger(), { key });
  fireEvent.keyUp(trigger(), { key });
}

describe('Select', () => {
  it('is a labelled select-only combobox that shows the selected option', () => {
    render(<Harness />);
    const field = trigger();
    expect(screen.getByLabelText('Scenario')).toBe(field);
    expect(field).toHaveTextContent('Duplicate charge (refund)');
    expect(field).toHaveAttribute('aria-haspopup', 'listbox');
    expect(field).toHaveAttribute('aria-expanded', 'false');
    expect(field).toHaveAttribute('aria-controls', listbox().id);
    expect(field).toHaveAttribute('aria-describedby', 'scenario-help');
    expect(field).not.toHaveAttribute('aria-activedescendant');
    expect(listbox()).toHaveAttribute('data-open', 'false');
  });

  it('opens on click with the selected option active, and a click on an option chooses it', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(listbox()).toHaveAttribute('data-open', 'true');
    expect(activeOptionText()).toBe('Duplicate charge (refund)');
    expect(trigger()).toHaveFocus();

    fireEvent.click(screen.getByRole('option', { name: 'Tool error' }));
    expect(onChange).toHaveBeenCalledWith('tool_error');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveTextContent('Tool error');
    expect(trigger()).toHaveFocus();
  });

  it('a second click on the trigger closes it', () => {
    render(<Harness />);
    fireEvent.click(trigger());
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('marks the selected option with aria-selected and a check mark', () => {
    render(<Harness />);
    fireEvent.click(trigger());
    const selected = screen.getByRole('option', { name: 'Duplicate charge (refund)' });
    const other = screen.getByRole('option', { name: 'Tool error' });
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(other).toHaveAttribute('aria-selected', 'false');
    expect(selected.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each(['Enter', ' ', 'ArrowDown', 'ArrowUp'])(
    '%j opens with the selected option active',
    (key) => {
      render(<Harness />);
      trigger().focus();
      press(key);
      expect(trigger()).toHaveAttribute('aria-expanded', 'true');
      expect(activeOptionText()).toBe('Duplicate charge (refund)');
    },
  );

  it('Home and End open on the first and last option', () => {
    render(<Harness />);
    trigger().focus();
    press('End');
    expect(activeOptionText()).toBe('Agent proposes more than the policy allows');
    press('Escape');
    press('Home');
    expect(activeOptionText()).toBe('Duplicate charge (refund)');
  });

  it('ArrowDown and ArrowUp move and stop at the ends; Home and End jump', () => {
    render(<Harness />);
    trigger().focus();
    press('ArrowDown');
    press('ArrowUp');
    expect(activeOptionText()).toBe('Duplicate charge (refund)');
    press('ArrowDown');
    press('ArrowDown');
    expect(activeOptionText()).toBe('Tool error');
    press('End');
    press('ArrowDown');
    expect(activeOptionText()).toBe('Agent proposes more than the policy allows');
    press('Home');
    expect(activeOptionText()).toBe('Duplicate charge (refund)');
  });

  it('Enter chooses the active option, closes and keeps focus on the trigger', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    trigger().focus();
    press('ArrowDown');
    press('ArrowDown');
    press('Enter');
    expect(onChange).toHaveBeenCalledWith('outside_window');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).toHaveTextContent('Outside the 60-day window (no action)');
    expect(trigger()).toHaveFocus();
  });

  it('Space chooses the active option and closes', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    trigger().focus();
    press(' ');
    press('End');
    press(' ');
    expect(onChange).toHaveBeenCalledWith('over_limit');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('choosing the option that is already selected does not call onChange', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    trigger().focus();
    press('Enter');
    press('Enter');
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('Escape closes without choosing and keeps focus on the trigger', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    trigger().focus();
    press('ArrowDown');
    press('ArrowDown');
    press('Escape');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(trigger()).not.toHaveAttribute('aria-activedescendant');
    expect(trigger()).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('Tab closes without choosing', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    trigger().focus();
    press('ArrowDown');
    press('ArrowDown');
    fireEvent.keyDown(trigger(), { key: 'Tab' });
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('typing letters jumps to a matching option, open or closed', () => {
    vi.useFakeTimers();
    render(<Harness />);
    trigger().focus();
    press('t');
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    expect(activeOptionText()).toBe('Tool error');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    press('i');
    press('n');
    expect(activeOptionText()).toBe('Instruction hidden in a charge note');
    act(() => {
      vi.advanceTimersByTime(600);
    });
    press('a');
    expect(activeOptionText()).toBe('Agent proposes more than the policy allows');
  });

  it('a pointer press outside closes it', () => {
    render(<Harness />);
    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('a pointer press inside the popup does not close it', () => {
    render(<Harness />);
    fireEvent.click(trigger());
    fireEvent.pointerDown(screen.getByRole('option', { name: 'Tool error' }));
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
  });

  it('hovering an option makes it active', () => {
    render(<Harness />);
    fireEvent.click(trigger());
    fireEvent.pointerEnter(screen.getByRole('option', { name: 'Tool error' }));
    expect(activeOptionText()).toBe('Tool error');
  });

  it('when disabled it cannot open by click or key', () => {
    render(<Harness disabled />);
    expect(trigger()).toBeDisabled();
    fireEvent.click(trigger());
    press('ArrowDown');
    press('Enter');
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(listbox()).toHaveAttribute('data-open', 'false');
  });

  it('closes when it becomes disabled while open', () => {
    const { rerender } = render(<Harness />);
    fireEvent.click(trigger());
    expect(trigger()).toHaveAttribute('aria-expanded', 'true');
    rerender(<Harness disabled />);
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    rerender(<Harness />);
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
    expect(listbox()).toHaveAttribute('data-open', 'false');
  });

  it('clicking the label text focuses the field without opening it', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('Scenario'));
    expect(trigger()).toHaveFocus();
    expect(trigger()).toHaveAttribute('aria-expanded', 'false');
  });

  it('a mouse press on the trigger is cancelled so the click alone toggles it', () => {
    render(<Harness />);
    expect(fireEvent.mouseDown(trigger())).toBe(false);
  });

  it('fits the popup height to the room left below the field when it opens', () => {
    render(<Harness />);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(420);
    vi.spyOn(trigger(), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 300, 320, 44));
    expect(listbox().style.maxHeight).toBe('');
    trigger().focus();
    press('ArrowDown');
    // 420 - 344 leaves 76px below the field, less the 4px gap (0.25rem at 16px).
    expect(listbox().style.maxHeight).toBe('72px');
  });
});

describe('select key rules', () => {
  it('maps opening keys to an option', () => {
    expect(getOpeningIndex('ArrowDown', 2, 5)).toBe(2);
    expect(getOpeningIndex('Home', 2, 5)).toBe(0);
    expect(getOpeningIndex('End', 2, 5)).toBe(4);
    expect(getOpeningIndex('Escape', 2, 5)).toBeNull();
  });

  it('moves without wrapping', () => {
    expect(getMovedIndex('ArrowDown', 4, 5)).toBe(4);
    expect(getMovedIndex('ArrowUp', 0, 5)).toBe(0);
    expect(getMovedIndex('Enter', 1, 5)).toBeNull();
  });

  it('finds a typed prefix, searching forward and wrapping', () => {
    const labels = OPTIONS.map((option) => option.label);
    expect(findTypeaheadIndex(labels, 'D', 1)).toBe(0);
    expect(findTypeaheadIndex(labels, 'to', 0)).toBe(2);
    expect(findTypeaheadIndex(labels, 'zz', 0)).toBeNull();
  });

  it('opens upward only when there is no room below and more room above', () => {
    const roomy = { triggerTopPx: 100, triggerBottomPx: 144, popupHeightPx: 256 };
    expect(shouldOpenUpward({ ...roomy, viewportHeightPx: 900 })).toBe(false);
    const cramped = { triggerTopPx: 600, triggerBottomPx: 644, popupHeightPx: 256 };
    expect(shouldOpenUpward({ ...cramped, viewportHeightPx: 740 })).toBe(true);
    const tiny = { triggerTopPx: 20, triggerBottomPx: 64, popupHeightPx: 256 };
    expect(shouldOpenUpward({ ...tiny, viewportHeightPx: 200 })).toBe(false);
  });
});

describe('popup placement', () => {
  const sizes = { popupHeightPx: 240, maxHeightCapPx: 256, gapPx: 4 };

  it('keeps the cap below the field when there is plenty of room', () => {
    const placement = getPopupPlacement({
      ...sizes,
      triggerTopPx: 100,
      triggerBottomPx: 144,
      viewportHeightPx: 900,
    });
    expect(placement).toEqual({ isOpenUpward: false, maxHeightPx: 256 });
  });

  it('keeps the cap above the field when there is plenty of room', () => {
    const placement = getPopupPlacement({
      ...sizes,
      triggerTopPx: 600,
      triggerBottomPx: 644,
      viewportHeightPx: 740,
    });
    expect(placement).toEqual({ isOpenUpward: true, maxHeightPx: 256 });
  });

  it('fits the room below, less the gap, when below is tight', () => {
    const placement = getPopupPlacement({
      ...sizes,
      triggerTopPx: 188,
      triggerBottomPx: 232,
      viewportHeightPx: 420,
    });
    expect(placement).toEqual({ isOpenUpward: false, maxHeightPx: 184 });
  });

  it('fits the room above, less the gap, when above is tight', () => {
    const placement = getPopupPlacement({
      ...sizes,
      triggerTopPx: 200,
      triggerBottomPx: 244,
      viewportHeightPx: 420,
    });
    expect(placement).toEqual({ isOpenUpward: true, maxHeightPx: 196 });
  });

  it('rounds down so a fractional box never crosses the viewport edge', () => {
    const placement = getPopupPlacement({
      ...sizes,
      triggerTopPx: 100.4,
      triggerBottomPx: 144.6,
      viewportHeightPx: 300,
    });
    expect(placement).toEqual({ isOpenUpward: false, maxHeightPx: 151 });
  });

  it('never goes below zero when there is no room at all', () => {
    const placement = getPopupPlacement({
      ...sizes,
      triggerTopPx: 0,
      triggerBottomPx: 44,
      viewportHeightPx: 46,
    });
    expect(placement).toEqual({ isOpenUpward: false, maxHeightPx: 0 });
  });
});
