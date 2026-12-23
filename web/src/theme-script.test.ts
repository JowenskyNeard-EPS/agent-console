import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY } from './console/theme-choice.js';

// The inline script in index.html sets data-theme before the first paint, so the page never
// shows the wrong theme first. Nothing stored means dark.

const INDEX_HTML = readFileSync(join(cwd(), 'index.html'), 'utf8');
const HEAD_HTML = INDEX_HTML.slice(INDEX_HTML.indexOf('<head>'), INDEX_HTML.indexOf('</head>'));
const INLINE_SCRIPT_OPEN = '<script>';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.head.querySelectorAll('script[data-test-theme]').forEach((script) => script.remove());
});

function inlineScriptSource(): string {
  const start = HEAD_HTML.indexOf(INLINE_SCRIPT_OPEN);
  const end = HEAD_HTML.indexOf('</script>', start);
  return HEAD_HTML.slice(start + INLINE_SCRIPT_OPEN.length, end);
}

// Runs the script the way the browser does, and collects any error it throws.
function runInlineScript(): ErrorEvent[] {
  const errors: ErrorEvent[] = [];
  const onError = (errorEvent: ErrorEvent): void => {
    errors.push(errorEvent);
  };
  window.addEventListener('error', onError);
  const script = document.createElement('script');
  script.dataset.testTheme = 'true';
  script.textContent = inlineScriptSource();
  document.head.append(script);
  window.removeEventListener('error', onError);
  return errors;
}

describe('index.html theme script', () => {
  it('is a blocking classic script in the head, before any stylesheet or module', () => {
    const scriptStart = HEAD_HTML.indexOf(INLINE_SCRIPT_OPEN);
    expect(scriptStart).toBeGreaterThan(0);
    expect(HEAD_HTML.slice(0, scriptStart)).not.toMatch(/<link|<style|<script/);
    expect(INDEX_HTML.indexOf('<body>')).toBeGreaterThan(INDEX_HTML.indexOf(INLINE_SCRIPT_OPEN));
  });

  it('uses the same storage key as the theme control', () => {
    expect(inlineScriptSource()).toContain(`'${THEME_STORAGE_KEY}'`);
  });

  it('has no colors in it', () => {
    expect(inlineScriptSource()).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/);
  });

  it('sets data-theme from a stored Dark choice', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    expect(runInlineScript()).toEqual([]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('sets data-theme="dark" when nothing is stored', () => {
    expect(runInlineScript()).toEqual([]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('sets data-theme from a stored Light choice', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(runInlineScript()).toEqual([]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('sets no attribute for a stored System choice, so the page follows the device', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'system');
    expect(runInlineScript()).toEqual([]);
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('treats an unknown stored value as nothing stored, which is dark', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(runInlineScript()).toEqual([]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('leaves no global variable behind', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(runInlineScript()).toEqual([]);
    // Page scripts run in jsdom's own global, so a second script there checks for a leak.
    const probe = document.createElement('script');
    probe.dataset.testTheme = 'true';
    probe.textContent =
      "document.documentElement.dataset.leakCheck = typeof themeChoice + ',' + typeof storedChoice;";
    document.head.append(probe);
    expect(document.documentElement.dataset.leakCheck).toBe('undefined,undefined');
    delete document.documentElement.dataset.leakCheck;
  });

  it('survives blocked storage without throwing, and stays dark', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage is blocked', 'SecurityError');
    });
    expect(runInlineScript()).toEqual([]);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
