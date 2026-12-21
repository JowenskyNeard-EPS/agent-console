import type { TokenUsageStore } from '../events/sqlite-token-usage.js';
import type { DailyTokenBudget, TokenUsage } from './spend-limits.js';

type DailyTokenBudgetOptions = {
  usageStore: TokenUsageStore;
  dailyTokenLimit: number;
  now?: () => Date;
};

// Input and output tokens both count. A day is a UTC calendar day.
export function createDailyTokenBudget(options: DailyTokenBudgetOptions): DailyTokenBudget {
  const now = options.now ?? defaultNow;
  return {
    async hasRoomToday(): Promise<boolean> {
      const usage = await options.usageStore.readUsage(utcDay(now()));
      const usedTokens = usage.inputTokens + usage.outputTokens;
      return usedTokens < options.dailyTokenLimit;
    },
    recordUsage(usage: TokenUsage): Promise<void> {
      return options.usageStore.addUsage(utcDay(now()), usage);
    },
  };
}

function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function defaultNow(): Date {
  return new Date();
}
