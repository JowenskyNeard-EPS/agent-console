import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';

// WCAG AA checks for every theme path tokens.css supports. A token changed to a failing value
// fails here.

const TOKENS_CSS = readFileSync(join(cwd(), 'src', 'styles', 'tokens.css'), 'utf8');

const LIGHT_SELECTOR = ':root {';
const SYSTEM_DARK_MEDIA = '@media (prefers-color-scheme: dark)';
const SYSTEM_DARK_SELECTOR = ":root:not([data-theme='light']) {";
const CHOSEN_DARK_SELECTOR = ":root[data-theme='dark'] {";

type TokenMap = Map<string, string>;
type ThemePath = { name: string; tokens: TokenMap; colorScheme: string };
type ContrastPair = { foreground: string; background: string; minimumRatio: number };

const SURFACES = ['surface', 'surface-raised'];
// Event-type colors may label trace rows, so they are held to the text ratio too.
const TEXT_TOKENS = [
  'text',
  'text-muted',
  'accent',
  'danger',
  'success',
  'warning',
  'event-run',
  'event-model',
  'event-text',
  'event-tool',
  'event-approval',
  'event-outcome',
  'event-failure',
  'event-guard',
];
const NON_TEXT_TOKENS = ['focus-ring', 'border-control'];

const CONTRAST_PAIRS: ContrastPair[] = [
  ...pairsOn(TEXT_TOKENS, 4.5),
  ...pairsOn(NON_TEXT_TOKENS, 3),
  { foreground: 'text-on-accent', background: 'accent-fill', minimumRatio: 4.5 },
  { foreground: 'text-on-danger', background: 'danger-fill', minimumRatio: 4.5 },
  { foreground: 'text-disabled', background: 'disabled-fill', minimumRatio: 3 },
];

const lightBlock = readBlock(TOKENS_CSS, LIGHT_SELECTOR);
const systemDarkBlock = readBlock(mediaBody(TOKENS_CSS, SYSTEM_DARK_MEDIA), SYSTEM_DARK_SELECTOR);
const chosenDarkBlock = readBlock(TOKENS_CSS, CHOSEN_DARK_SELECTOR);

const THEME_PATHS: ThemePath[] = [
  themePath('no attribute, system light', [lightBlock]),
  themePath('no attribute, system dark', [lightBlock, systemDarkBlock]),
  // The system dark block's selector skips data-theme="light" (checked below).
  themePath('data-theme="light"', [lightBlock]),
  themePath('data-theme="dark"', [lightBlock, chosenDarkBlock]),
];

describe('tokens.css theme paths', () => {
  it('skips the system dark block when Light is chosen', () => {
    expect(SYSTEM_DARK_SELECTOR).toContain(":not([data-theme='light'])");
  });

  it('keeps the system dark and chosen dark blocks identical', () => {
    expect(readTokens(systemDarkBlock)).toEqual(readTokens(chosenDarkBlock));
    expect(readColorScheme(systemDarkBlock)).toBe(readColorScheme(chosenDarkBlock));
  });

  it.each(THEME_PATHS)('sets color-scheme for $name', (path) => {
    const expected = path.name.includes('dark') ? 'dark' : 'light';
    expect(path.colorScheme).toBe(expected);
  });

  it('gives every light token a dark value', () => {
    const lightColorNames = [...readTokens(lightBlock).keys()];
    const darkColorNames = [...readTokens(chosenDarkBlock).keys()];
    expect(darkColorNames.sort()).toEqual(lightColorNames.sort());
  });
});

describe.each(THEME_PATHS)('disabled controls, $name', (path) => {
  it('use a fill and text that differ from enabled controls', () => {
    expect(tokenValue(path, 'disabled-fill')).not.toBe(tokenValue(path, 'surface-raised'));
    expect(tokenValue(path, 'text-disabled')).not.toBe(tokenValue(path, 'text'));
  });
});

describe.each(THEME_PATHS)('AA contrast, $name', (path) => {
  it.each(CONTRAST_PAIRS)(
    '$foreground on $background is at least $minimumRatio:1',
    ({ foreground, background, minimumRatio }) => {
      const ratio = contrastRatio(tokenValue(path, foreground), tokenValue(path, background));
      expect(ratio).toBeGreaterThanOrEqual(minimumRatio);
    },
  );
});

function pairsOn(foregrounds: string[], minimumRatio: number): ContrastPair[] {
  const pairs: ContrastPair[] = [];
  for (const foreground of foregrounds) {
    for (const background of SURFACES) {
      pairs.push({ foreground, background, minimumRatio });
    }
  }
  return pairs;
}

function themePath(name: string, blocks: string[]): ThemePath {
  const tokens: TokenMap = new Map();
  let colorScheme = '';
  for (const block of blocks) {
    for (const [tokenName, value] of readTokens(block)) {
      tokens.set(tokenName, value);
    }
    colorScheme = readColorScheme(block) ?? colorScheme;
  }
  return { name, tokens, colorScheme };
}

function tokenValue(path: ThemePath, tokenName: string): string {
  const value = path.tokens.get(tokenName);
  if (value === undefined) {
    throw new Error(`--${tokenName} is missing for ${path.name}`);
  }
  return value;
}

function mediaBody(css: string, mediaQuery: string): string {
  const start = css.indexOf(mediaQuery);
  expect(start).toBeGreaterThanOrEqual(0);
  return css.slice(start);
}

function readBlock(css: string, selector: string): string {
  const start = css.indexOf(selector);
  expect(start).toBeGreaterThanOrEqual(0);
  const bodyStart = start + selector.length;
  const bodyEnd = css.indexOf('}', bodyStart);
  return css.slice(bodyStart, bodyEnd);
}

function readTokens(block: string): TokenMap {
  const tokens: TokenMap = new Map();
  for (const match of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const [, tokenName, value] = match;
    if (tokenName !== undefined && value !== undefined) {
      tokens.set(tokenName, value.toLowerCase());
    }
  }
  return tokens;
}

function readColorScheme(block: string): string | null {
  const match = /color-scheme:\s*(\w+)\s*;/.exec(block);
  return match?.[1] ?? null;
}

function contrastRatio(firstHex: string, secondHex: string): number {
  const firstLuminance = relativeLuminance(firstHex);
  const secondLuminance = relativeLuminance(secondHex);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

// WCAG 2.x relative luminance.
function relativeLuminance(hex: string): number {
  const red = channelLuminance(hex.slice(1, 3));
  const green = channelLuminance(hex.slice(3, 5));
  const blue = channelLuminance(hex.slice(5, 7));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function channelLuminance(channelHex: string): number {
  const channel = Number.parseInt(channelHex, 16) / 255;
  if (channel <= 0.03928) {
    return channel / 12.92;
  }
  return ((channel + 0.055) / 1.055) ** 2.4;
}
