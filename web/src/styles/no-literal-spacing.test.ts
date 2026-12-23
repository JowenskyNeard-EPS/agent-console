import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';

const SOURCE_ROOT = join(cwd(), 'src');
const SPACING_PROPERTY = /^(?:padding|margin|gap|row-gap|column-gap|inset)(?:-[a-z-]+)?$/;
const LENGTH_LITERAL = /(-?\d*\.?\d+)(px|rem|em)\b/g;
const DECLARATION = /([a-z-]+)\s*:\s*([^;{}]+);/g;

type Exception = {
  file: string;
  selector: string;
  property: string;
  value: string;
  reason: string;
};

// Each exception needs a literal on purpose. Keep the list short and give every entry a reason.
const EXCEPTIONS: Exception[] = [
  {
    file: 'styles/app.css',
    selector: '.visually-hidden',
    property: 'margin',
    value: '-1px',
    reason:
      'the standard visually-hidden pattern: a 1px box pulled back by 1px, not layout spacing',
  },
];

type Finding = { file: string; selector: string; property: string; value: string };

describe('literal spacing', () => {
  it('keeps padding, margin, gap and inset on the --space-* scale', () => {
    const files = cssFiles(SOURCE_ROOT);
    const offenders = files.flatMap(findLiteralSpacing).filter((finding) => !isException(finding));
    expect(files.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  it('lists only exceptions that still match a rule', () => {
    const findings = cssFiles(SOURCE_ROOT).flatMap(findLiteralSpacing);
    const unused = EXCEPTIONS.filter(
      (exception) => !findings.some((finding) => matchesException(finding, exception)),
    );
    expect(unused).toEqual([]);
  });
});

function findLiteralSpacing(path: string): Finding[] {
  const css = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const file = path
    .slice(SOURCE_ROOT.length + 1)
    .split('\\')
    .join('/');
  const findings: Finding[] = [];
  for (const match of css.matchAll(DECLARATION)) {
    const property = match[1] ?? '';
    const value = (match[2] ?? '').trim();
    if (!SPACING_PROPERTY.test(property) || !hasNonZeroLiteral(stripSpaceCalc(value))) {
      continue;
    }
    findings.push({ file, selector: selectorBefore(css, match.index), property, value });
  }
  return findings;
}

// A literal inside calc() is fine when the same calc() also uses a --space-* token.
function stripSpaceCalc(value: string): string {
  let result = '';
  let index = 0;
  while (index < value.length) {
    const calcStart = value.indexOf('calc(', index);
    if (calcStart === -1) {
      result += value.slice(index);
      break;
    }
    const calcEnd = closingParen(value, calcStart + 'calc'.length);
    const calcText = value.slice(calcStart, calcEnd + 1);
    result += value.slice(index, calcStart);
    if (!calcText.includes('var(--space-')) {
      result += calcText;
    }
    index = calcEnd + 1;
  }
  return result;
}

function closingParen(value: string, openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < value.length; index += 1) {
    if (value[index] === '(') {
      depth += 1;
    } else if (value[index] === ')') {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return value.length - 1;
}

function hasNonZeroLiteral(value: string): boolean {
  for (const match of value.matchAll(LENGTH_LITERAL)) {
    if (Number(match[1]) !== 0) {
      return true;
    }
  }
  return false;
}

function selectorBefore(css: string, declarationIndex: number): string {
  const openBrace = css.lastIndexOf('{', declarationIndex);
  const selectorStart = Math.max(
    css.lastIndexOf('}', openBrace),
    css.lastIndexOf('{', openBrace - 1),
  );
  return css
    .slice(selectorStart + 1, openBrace)
    .trim()
    .replace(/\s+/g, ' ');
}

function isException(finding: Finding): boolean {
  return EXCEPTIONS.some((exception) => matchesException(finding, exception));
}

function matchesException(finding: Finding, exception: Exception): boolean {
  return (
    finding.file === exception.file &&
    finding.selector === exception.selector &&
    finding.property === exception.property &&
    finding.value === exception.value
  );
}

function cssFiles(root: string): string[] {
  const files: string[] = [];
  collect(root, files);
  return files;
}

function collect(directory: string, files: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      collect(path, files);
      continue;
    }
    if (entry.name.endsWith('.css') && entry.name !== 'tokens.css') {
      files.push(path);
    }
  }
}
