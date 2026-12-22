import { createAnthropicProvider } from './agent/anthropic-provider.js';
import { createDailyTokenBudget } from './agent/daily-token-budget.js';
import type { ModelProvider } from './agent/model-provider.js';
import { createScriptedProvider } from './agent/scripted-provider.js';
import { createSqliteTokenUsageStore } from './events/sqlite-token-usage.js';
import type { LiveAccess } from './live/live-access.js';
import type { LiveProviderConfig, ProviderConfig } from './provider-config.js';

const MILLISECONDS_PER_MINUTE = 60_000;

export type ModelSetup = {
  // Every visitor gets the scripted provider.
  modelProvider: ModelProvider;
  // Present only when MODEL_PROVIDER is live. It stays closed until the passcode is entered.
  live: LiveAccess | undefined;
  close(): Promise<void>;
};

type ModelSetupInput = {
  providerConfig: ProviderConfig;
  databasePath: string;
  stepDelayMs: number;
  fetch?: typeof fetch;
};

export function createModelSetup(input: ModelSetupInput): ModelSetup {
  const scriptedProvider = createScriptedProvider({ stepDelayMs: input.stepDelayMs });
  if (input.providerConfig.kind === 'scripted') {
    return {
      modelProvider: scriptedProvider,
      live: undefined,
      close: () => Promise.resolve(),
    };
  }
  return createLiveSetup(input.providerConfig, input, scriptedProvider);
}

function createLiveSetup(
  config: LiveProviderConfig,
  input: ModelSetupInput,
  scriptedProvider: ModelProvider,
): ModelSetup {
  const usageStore = createSqliteTokenUsageStore({ databasePath: input.databasePath });
  const dailyBudget = createDailyTokenBudget({
    usageStore,
    dailyTokenLimit: config.dailyTokenBudget,
  });
  const liveProvider = createAnthropicProvider({
    apiKey: config.apiKey,
    model: config.model,
    maxOutputTokens: config.maxOutputTokens,
    fetch: input.fetch,
  });
  return {
    modelProvider: scriptedProvider,
    live: {
      modelProvider: liveProvider,
      spendLimits: { maxModelCalls: config.maxSteps, dailyBudget },
      passcode: config.passcode,
      windowMs: config.windowMinutes * MILLISECONDS_PER_MINUTE,
    },
    close: () => usageStore.close(),
  };
}
