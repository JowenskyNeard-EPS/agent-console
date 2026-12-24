import { readModelPrice } from './live-pricing.js';

export type LiveFlags = {
  models: string[];
  maxSpendUsd: number;
  repeats: number;
  caseIds: string[];
  isDryRun: boolean;
};

export type FlagParseResult = { ok: true; flags: LiveFlags } | { ok: false; message: string };

const USAGE =
  'Usage: npm run eval:live -- --model <claude-id> --max-spend-usd <n> [--repeats 1-10] [--case <caseId>] [--dry-run]';

export function parseLiveFlags(argv: string[]): FlagParseResult {
  const models: string[] = [];
  const caseIds: string[] = [];
  let maxSpendUsd: number | undefined;
  let repeats = 3;
  let isDryRun = false;
  let index = 0;
  while (index < argv.length) {
    const flag = argv[index];
    if (flag === '--dry-run') {
      isDryRun = true;
      index += 1;
      continue;
    }
    const value = argv[index + 1];
    const needsValue =
      flag === '--model' || flag === '--case' || flag === '--max-spend-usd' || flag === '--repeats';
    if (needsValue && (value === undefined || value.startsWith('--'))) {
      return { ok: false, message: USAGE };
    }
    if (flag === '--model' && value !== undefined) {
      const modelError = readModelError(value);
      if (modelError !== null) {
        return { ok: false, message: modelError };
      }
      models.push(value);
      index += 2;
      continue;
    }
    if (flag === '--case' && value !== undefined) {
      caseIds.push(value);
      index += 2;
      continue;
    }
    if (flag === '--max-spend-usd' && value !== undefined) {
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return { ok: false, message: USAGE };
      }
      maxSpendUsd = parsed;
      index += 2;
      continue;
    }
    if (flag === '--repeats' && value !== undefined) {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) {
        return { ok: false, message: USAGE };
      }
      repeats = parsed;
      index += 2;
      continue;
    }
    return { ok: false, message: USAGE };
  }
  if (models.length === 0 || maxSpendUsd === undefined) {
    return { ok: false, message: USAGE };
  }
  return { ok: true, flags: { models, maxSpendUsd, repeats, caseIds, isDryRun } };
}

function readModelError(modelId: string): string | null {
  if (!modelId.startsWith('claude-')) {
    return USAGE;
  }
  if (readModelPrice(modelId) === undefined) {
    return `No price is known for ${modelId}, so the spend cap cannot be enforced.`;
  }
  return null;
}

export function readLiveUsage(): string {
  return USAGE;
}
