export type ThemeChoice = 'system' | 'light' | 'dark';

// The inline script in web/index.html reads the same key before the first paint.
export const THEME_STORAGE_KEY = 'agent-console-theme';

// With nothing stored the page is dark, whatever the device prefers.
export const DEFAULT_THEME_CHOICE: ThemeChoice = 'dark';

// Storage can be blocked (private modes, strict settings), so every read and write is guarded.
export function readStoredThemeChoice(): ThemeChoice {
  try {
    const storedValue = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(storedValue) ? storedValue : DEFAULT_THEME_CHOICE;
  } catch {
    return DEFAULT_THEME_CHOICE;
  }
}

// System is stored too, because nothing stored means dark.
export function storeThemeChoice(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Blocked storage: the choice lasts until the page reloads.
  }
}

// No attribute means tokens.css follows prefers-color-scheme.
export function applyThemeChoice(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'system') {
    root.removeAttribute('data-theme');
    return;
  }
  root.setAttribute('data-theme', choice);
}

function isThemeChoice(value: string | null): value is ThemeChoice {
  return value === 'system' || value === 'light' || value === 'dark';
}
