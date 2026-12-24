// Estimates as of 2026-12-23; check the provider's pricing page.
export type ModelPrice = {
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
};

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'claude-haiku-5-5': { inputUsdPerMillion: 0.1, outputUsdPerMillion: 0.5 },
  'claude-sonnet-5-5': { inputUsdPerMillion: 2, outputUsdPerMillion: 10 },
  'claude-opus-5-5': { inputUsdPerMillion: 4, outputUsdPerMillion: 20 },
};

export function readModelPrice(modelId: string): ModelPrice | undefined {
  return MODEL_PRICES[modelId];
}

export function estimateCostUsd(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
): number | undefined {
  const price = readModelPrice(modelId);
  if (price === undefined) {
    return undefined;
  }
  const inputCost = (inputTokens / 1_000_000) * price.inputUsdPerMillion;
  const outputCost = (outputTokens / 1_000_000) * price.outputUsdPerMillion;
  return inputCost + outputCost;
}
