import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY } from './theme-choice.js';
import { ThemeControl } from './ThemeControl.js';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

function pressed(name: string): string | null {
  return screen.getByRole('button', { name }).getAttribute('aria-pressed');
}

function blockStorage(): void {
  const blocked = (): never => {
    throw new DOMException('Storage is blocked', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
}

describe('ThemeControl', () => {
  it('follows the system by default: System pressed and no data-theme attribute', () => {
    render(<ThemeControl />);
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
    expect(pressed('System')).toBe('true');
    expect(pressed('Light')).toBe('false');
    expect(pressed('Dark')).toBe('false');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('applies and remembers a choice', () => {
    const { unmount } = render(<ThemeControl />);
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(pressed('Dark')).toBe('true');
    expect(pressed('System')).toBe('false');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    unmount();
    document.documentElement.removeAttribute('data-theme');
    render(<ThemeControl />);
    expect(pressed('Dark')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('goes back to the system theme and forgets the choice when System is pressed', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    render(<ThemeControl />);
    expect(pressed('Light')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'System' }));
    expect(pressed('System')).toBe('true');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('ignores an unknown stored value', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    render(<ThemeControl />);
    expect(pressed('System')).toBe('true');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('survives blocked storage: starts on System and still switches the theme', () => {
    blockStorage();
    render(<ThemeControl />);
    expect(pressed('System')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(pressed('Light')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'System' }));
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('gives every option a mark, so the header keeps its width, and announces nothing', () => {
    const { container } = render(<ThemeControl />);
    for (const name of ['System', 'Light', 'Dark']) {
      expect(screen.getByRole('button', { name }).querySelector('svg')).not.toBeNull();
    }
    expect(container.querySelector('[aria-live]')).toBeNull();
  });

  it('hides the mark on unpressed options with visibility, which keeps its room', () => {
    const componentsCss = readFileSync(join(cwd(), 'src', 'styles', 'components.css'), 'utf8');
    const ruleStart = componentsCss.indexOf(".theme-option[aria-pressed='false'] .theme-check {");
    expect(ruleStart).toBeGreaterThanOrEqual(0);
    const rule = componentsCss.slice(ruleStart, componentsCss.indexOf('}', ruleStart));
    expect(rule).toContain('visibility: hidden');
    expect(rule).not.toContain('display');
  });
});
