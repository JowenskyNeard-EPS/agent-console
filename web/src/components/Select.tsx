import { useRef } from 'react';
import type { ReactElement, RefObject } from 'react';
import { useSelectPopup, type SelectOption, type SelectPopup } from './useSelectPopup.js';

type SelectProps = {
  id: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  describedBy?: string;
};

// A select-only combobox (the WAI-ARIA pattern). The popup sits inside the trigger's wrapper with
// left and right at 0, so it is always exactly as wide as the field, with no measuring.
export function Select({
  id,
  label,
  value,
  options,
  onChange,
  disabled = false,
  describedBy,
}: SelectProps): ReactElement {
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLUListElement>(null);
  const popup = useSelectPopup({
    refs: { wrapRef, triggerRef, popupRef },
    options,
    value,
    isDisabled: disabled,
    onChange,
  });
  const labelId = `${id}-label`;
  const listboxId = `${id}-listbox`;
  const selectedOption = options[popup.selectedIndex];
  return (
    <div className="select-field">
      {/* Clicking the label text focuses the field, as a native label would. */}
      <span
        id={labelId}
        className="select-label"
        onClick={() => {
          triggerRef.current?.focus();
        }}
      >
        {label}
      </span>
      <div className="select-wrap" ref={wrapRef}>
        <button
          type="button"
          id={id}
          ref={triggerRef}
          className="select-trigger"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={popup.isOpen}
          aria-controls={listboxId}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-activedescendant={popup.isOpen ? optionId(id, popup.activeIndex) : undefined}
          disabled={disabled}
          // Safari and macOS Firefox blur on mousedown, which would close the list before the
          // click toggles it open again. toggle moves focus itself.
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={popup.toggle}
          onKeyDown={popup.handleKeyDown}
          onKeyUp={popup.handleKeyUp}
          onBlur={popup.close}
        >
          {selectedOption?.label ?? ''}
        </button>
        <SelectListbox
          id={id}
          listboxId={listboxId}
          popupRef={popupRef}
          options={options}
          popup={popup}
        />
      </div>
    </div>
  );
}

function SelectListbox({
  id,
  listboxId,
  popupRef,
  options,
  popup,
}: {
  id: string;
  listboxId: string;
  popupRef: RefObject<HTMLUListElement | null>;
  options: SelectOption[];
  popup: SelectPopup;
}): ReactElement {
  const directionClass = popup.isOpenUpward ? ' select-popup--up' : '';
  return (
    <ul
      id={listboxId}
      ref={popupRef}
      className={`select-popup${directionClass}`}
      style={popup.popupMaxHeightPx === null ? undefined : { maxHeight: popup.popupMaxHeightPx }}
      role="listbox"
      // Not labelled by the field's label, so a lookup by that label finds only the trigger.
      aria-label="Options"
      data-open={popup.isOpen ? 'true' : 'false'}
      // Keeps focus on the trigger when an option is pressed, so aria-activedescendant still applies.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
    >
      {options.map((option, index) => (
        <li
          key={option.value}
          id={optionId(id, index)}
          className="select-option"
          role="option"
          aria-selected={index === popup.selectedIndex}
          data-active={popup.isOpen && index === popup.activeIndex ? 'true' : 'false'}
          onPointerEnter={() => {
            popup.setActiveIndex(index);
          }}
          onClick={() => {
            popup.choose(index);
          }}
        >
          <CheckIcon />
          <span>{option.label}</span>
        </li>
      ))}
    </ul>
  );
}

function CheckIcon(): ReactElement {
  return (
    <svg className="select-check" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M3 8.5l3 3 7-7" />
    </svg>
  );
}

function optionId(selectId: string, index: number): string {
  return `${selectId}-option-${index}`;
}
