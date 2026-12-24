import { describe, expect, it } from 'vitest';
import { createLiveBudget } from './live-budget.js';
import { estimateCostUsd } from './live-pricing.js';

describe('live budget', () => {
  it('has room until estimated spend reaches the cap, and none at or after it', async () => {
    const budget = createLiveBudget(0.1);
    budget.setModel('claude-haiku-5-5');
    expect(await budget.hasRoomToday()).toBe(true);
    await budget.recordUsage({ inputTokens: 500_000, outputTokens: 0 });
    expect(budget.readSpendUsd()).toBeCloseTo(0.05);
    expect(await budget.hasRoomToday()).toBe(true);
    await budget.recordUsage({ inputTokens: 500_000, outputTokens: 0 });
    expect(budget.readSpendUsd()).toBeCloseTo(0.1);
    expect(await budget.hasRoomToday()).toBe(false);
    await budget.recordUsage({ inputTokens: 1, outputTokens: 0 });
    expect(await budget.hasRoomToday()).toBe(false);
  });

  it.each([
    ['claude-haiku-5-5', 1_000_000, 1_000_000, 0.6],
    ['claude-sonnet-5-5', 1_000_000, 1_000_000, 12],
    ['claude-opus-5-5', 1_000_000, 1_000_000, 24],
  ] as const)('prices %s from reported tokens', (modelId, inputTokens, outputTokens, expected) => {
    expect(estimateCostUsd(modelId, inputTokens, outputTokens)).toBeCloseTo(expected);
  });
});
