export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
};

// Kept in SQLite so a restart does not reset the day's spend.
export interface DailyTokenBudget {
  hasRoomToday(): Promise<boolean>;
  recordUsage(usage: TokenUsage): Promise<void>;
}

// Set only for the live provider. The scripted provider costs nothing and has no limits.
export type SpendLimits = {
  maxModelCalls: number;
  dailyBudget: DailyTokenBudget;
};

export type SpendLimitFailure = 'step_limit_reached' | 'daily_budget_exhausted';

export type SpendCheck = 'allowed' | SpendLimitFailure;

// Runs before every model call, so a blocked call is never sent.
export async function checkSpendLimits(
  spendLimits: SpendLimits | undefined,
  modelCallNumber: number,
): Promise<SpendCheck> {
  if (spendLimits === undefined) {
    return 'allowed';
  }
  if (modelCallNumber > spendLimits.maxModelCalls) {
    return 'step_limit_reached';
  }
  const hasRoom = await spendLimits.dailyBudget.hasRoomToday();
  if (!hasRoom) {
    return 'daily_budget_exhausted';
  }
  return 'allowed';
}

export async function recordModelUsage(
  spendLimits: SpendLimits | undefined,
  usage: TokenUsage,
): Promise<void> {
  if (spendLimits === undefined) {
    return;
  }
  await spendLimits.dailyBudget.recordUsage(usage);
}
