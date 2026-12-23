import { useEffect, useState, type ReactElement } from 'react';
import {
  applyThemeChoice,
  readStoredThemeChoice,
  storeThemeChoice,
  type ThemeChoice,
} from './theme-choice.js';
import { THEME_LABEL } from './labels.js';

const LABEL_ID = 'theme-label';

const THEME_OPTIONS: { choice: ThemeChoice; label: string }[] = [
  { choice: 'system', label: 'System' },
  { choice: 'light', label: 'Light' },
  { choice: 'dark', label: 'Dark' },
];

// Changes are not announced: aria-pressed and the check mark carry the state.
export function ThemeControl(): ReactElement {
  const [choice, setChoice] = useState<ThemeChoice>(readStoredThemeChoice);
  useEffect(() => {
    applyThemeChoice(choice);
  }, [choice]);
  const choose = (nextChoice: ThemeChoice): void => {
    storeThemeChoice(nextChoice);
    setChoice(nextChoice);
  };
  return (
    <div className="theme-control" role="group" aria-labelledby={LABEL_ID}>
      <span id={LABEL_ID} className="theme-control-label">
        {THEME_LABEL}
      </span>
      {THEME_OPTIONS.map((option) => (
        <button
          key={option.choice}
          type="button"
          className="button button--secondary theme-option"
          aria-pressed={choice === option.choice}
          onClick={() => {
            choose(option.choice);
          }}
        >
          <CheckMark />
          {option.label}
        </button>
      ))}
    </div>
  );
}

function CheckMark(): ReactElement {
  return (
    <svg className="theme-check" viewBox="0 0 16 16" aria-hidden="true">
      <polyline points="3,8.5 6.5,12 13,4.5" />
    </svg>
  );
}
