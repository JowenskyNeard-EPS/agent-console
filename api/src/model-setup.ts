import { createAnthropicProvider } from './agent/anthropic-provider.js';
import { createDailyTokenBudget } from './agent/daily-token-budget.js';
import type { ModelProvider } from './agent/model-provider.js';
import { createScriptedProvider } from './agent/scripted-provider.js';
import type { SpendLimits } from './agent/spend-limits.js';
import { createSqliteTokenUsageStore } from './events/sqlite-token-usage.js';
import type { LiveProviderConfig, ProviderConfig } from './provider-config.js';

export type ModelSetup = {
  modelProvider: ModelProvider;
  // Present only when the live provider is on.
  spendLimits: SpendLimits | undefined;
  close(): Promise<void>;
};

type ModelSetupInput = {
  providerConfig: ProviderConfig;
  databasePath: string;
  stepDelayMs: number;
  fetch?: typeof fetch;
};

export function createModelSetup(input: ModelSetupInput): ModelSetup {
  if (input.providerConfig.kind === 'scripted') {
    return {
      modelProvider: createScriptedProvider({ stepDelayMs: input.stepDelayMs }),
      spendLimits: undefined,
      close: () => Promise.resolve(),
    };
  }
  return createLiveSetup(input.providerConfig, input);
}

function createLiveSetup(config: LiveProviderConfig, input: ModelSetupInput): ModelSetup {
  const usageStore = createSqliteTokenUsageStore({ databasePath: input.databasePath });
  const dailyBudget = createDailyTokenBudget({
    usageStore,
    dailyTokenLimit: config.dailyTokenBudget,
  });
  const modelProvider = createAnthropicProvider({
    apiKey: config.apiKey,
    model: config.model,
    maxOutputTokens: config.maxOutputTokens,
    fetch: input.fetch,
  });
  return {
    modelProvider,
    spendLimits: { maxModelCalls: config.maxSteps, dailyBudget },
    close: () => usageStore.close(),
  };
}
