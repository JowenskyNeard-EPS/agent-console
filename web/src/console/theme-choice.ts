export type ThemeChoice = 'system' | 'light' | 'dark';

// The inline script in web/index.html reads the same key before the first paint.
export const THEME_STORAGE_KEY = 'agent-console-theme';

// Storage can be blocked (private modes, strict settings), so every read and write is guarded.
export function readStoredThemeChoice(): ThemeChoice {
  try {
    const storedValue = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(storedValue) ? storedValue : 'system';
  } catch {
    return 'system';
  }
}

export function storeThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'system') {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
      return;
    }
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
