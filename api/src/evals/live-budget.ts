import type { DailyTokenBudget, TokenUsage } from '../agent/spend-limits.js';
import { estimateCostUsd } from './live-pricing.js';

export type LiveBudget = DailyTokenBudget & {
  setModel(modelId: string): void;
  readSpendUsd(): number;
  readTokens(): TokenUsage;
};

// One budget for the whole live-eval invocation. The pre-call check stops a run once
// estimated spend is already at or above the cap, so overshoot is at most one call.
export function createLiveBudget(maxSpendUsd: number): LiveBudget {
  let modelId = '';
  let spendUsd = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  return {
    setModel(nextModelId: string): void {
      modelId = nextModelId;
    },
    async hasRoomToday(): Promise<boolean> {
      await Promise.resolve();
      return spendUsd < maxSpendUsd;
    },
    async recordUsage(usage: TokenUsage): Promise<void> {
      await Promise.resolve();
      const cost = estimateCostUsd(modelId, usage.inputTokens, usage.outputTokens);
      if (cost === undefined) {
        throw new Error(`No price for model ${modelId}`);
      }
      inputTokens += usage.inputTokens;
      outputTokens += usage.outputTokens;
      spendUsd += cost;
    },
    readSpendUsd(): number {
      return spendUsd;
    },
    readTokens(): TokenUsage {
      return { inputTokens, outputTokens };
    },
  };
}
