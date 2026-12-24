import { describe, expect, it } from 'vitest';
import { parseLiveFlags, readLiveUsage } from './live-flags.js';

describe('parseLiveFlags', () => {
  it('requires --model and --max-spend-usd and defaults repeats to 3', () => {
    const parsed = parseLiveFlags(['--model', 'claude-haiku-5-5', '--max-spend-usd', '1.5']);
    expect(parsed).toEqual({
      ok: true,
      flags: {
        models: ['claude-haiku-5-5'],
        maxSpendUsd: 1.5,
        repeats: 3,
        caseIds: [],
        isDryRun: false,
      },
    });
  });

  it('accepts repeated --model and --case flags and --dry-run', () => {
    const parsed = parseLiveFlags([
      '--model',
      'claude-haiku-5-5',
      '--model',
      'claude-sonnet-5-5',
      '--max-spend-usd',
      '2',
      '--repeats',
      '1',
      '--case',
      'duplicate_charge',
      '--case',
      'eval_day_60',
      '--dry-run',
    ]);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.flags.models).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5']);
    expect(parsed.flags.caseIds).toEqual(['duplicate_charge', 'eval_day_60']);
    expect(parsed.flags.repeats).toBe(1);
    expect(parsed.flags.isDryRun).toBe(true);
  });

  it.each([
    [[]],
    [['--model', 'claude-haiku-5-5']],
    [['--max-spend-usd', '1']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', '0']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', '-1']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', 'nope']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', 'Infinity']],
    [['--model', 'gpt-test', '--max-spend-usd', '1']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', '1', '--repeats', '0']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', '1', '--repeats', '11']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', '1', '--repeats', '1.5']],
    [['--model', 'claude-haiku-5-5', '--max-spend-usd', '1', '--unknown']],
  ])('refuses bad flags: %j', (argv) => {
    const parsed = parseLiveFlags(argv);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) {
      return;
    }
    expect(parsed.message).toBe(readLiveUsage());
  });

  it('refuses a claude model that has no price', () => {
    const parsed = parseLiveFlags(['--model', 'claude-unknown-9', '--max-spend-usd', '1']);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) {
      return;
    }
    expect(parsed.message).toContain('claude-unknown-9');
    expect(parsed.message).toContain('spend cap');
  });
});
