import type { ModelProvider } from '../agent/model-provider.js';
import type { SpendLimits } from '../agent/spend-limits.js';

// Present only when MODEL_PROVIDER is live. Without it the live model can never open.
export type LiveAccess = {
  modelProvider: ModelProvider;
  spendLimits: SpendLimits;
  passcode: string;
  windowMs: number;
};
