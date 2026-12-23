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
  it('is dark by default: Dark pressed, data-theme="dark" and nothing stored', () => {
    render(<ThemeControl />);
    expect(screen.getByRole('group', { name: 'Theme' })).toBeInTheDocument();
    expect(pressed('Dark')).toBe('true');
    expect(pressed('System')).toBe('false');
    expect(pressed('Light')).toBe('false');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('applies and remembers a choice', () => {
    const { unmount } = render(<ThemeControl />);
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(pressed('Light')).toBe('true');
    expect(pressed('Dark')).toBe('false');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');

    unmount();
    document.documentElement.removeAttribute('data-theme');
    render(<ThemeControl />);
    expect(pressed('Light')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('follows the system and stores System when System is pressed', () => {
    const { unmount } = render(<ThemeControl />);
    fireEvent.click(screen.getByRole('button', { name: 'System' }));
    expect(pressed('System')).toBe('true');
    expect(pressed('Dark')).toBe('false');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');

    unmount();
    render(<ThemeControl />);
    expect(pressed('System')).toBe('true');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('starts on a stored System choice with no data-theme attribute', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    render(<ThemeControl />);
    expect(pressed('System')).toBe('true');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('treats an unknown stored value as nothing stored, which is dark', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    render(<ThemeControl />);
    expect(pressed('Dark')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('survives blocked storage: starts on Dark and still switches the theme', () => {
    blockStorage();
    render(<ThemeControl />);
    expect(pressed('Dark')).toBe('true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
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
    const panelsCss = readFileSync(join(cwd(), 'src', 'styles', 'panels.css'), 'utf8');
    const ruleStart = panelsCss.indexOf(".theme-option[aria-pressed='false'] .theme-check {");
    expect(ruleStart).toBeGreaterThanOrEqual(0);
    const rule = panelsCss.slice(ruleStart, panelsCss.indexOf('}', ruleStart));
    expect(rule).toContain('visibility: hidden');
    expect(rule).not.toContain('display');
  });
});
