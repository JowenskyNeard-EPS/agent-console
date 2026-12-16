import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cwd } from 'node:process';
import { describe, expect, it } from 'vitest';

const SOURCE_ROOT = join(cwd(), 'src');
const COLOR_LITERAL =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z-])|rgba?\(|hsla?\(/i;

describe('literal colors', () => {
  it('keeps hex and rgb colors inside tokens.css', () => {
    const files = sourceFiles(SOURCE_ROOT);
    const offenders = files.filter((file) => COLOR_LITERAL.test(readFileSync(file, 'utf8')));
    expect(files.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });
});

function sourceFiles(root: string): string[] {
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
    if (isScannedFile(entry.name)) {
      files.push(path);
    }
  }
}

function isScannedFile(name: string): boolean {
  if (name === 'tokens.css') {
    return false;
  }
  return name.endsWith('.css') || name.endsWith('.tsx');
}
