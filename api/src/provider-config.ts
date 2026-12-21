import { MAX_PASSCODE_LENGTH } from '@console/shared';
import { z } from 'zod';

export type LiveProviderConfig = {
  kind: 'live';
  apiKey: string;
  model: string;
  maxOutputTokens: number;
  maxSteps: number;
  dailyTokenBudget: number;
  // Live stays closed until someone enters this passcode, and then only for their browser.
  passcode: string;
  windowMinutes: number;
};

export type ProviderConfig = { kind: 'scripted' } | LiveProviderConfig;

// The message names variables only. It never repeats a value, so the key cannot leak.
export class ProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigError';
  }
}

const LIVE_VARIABLE_NAMES = [
  'ANTHROPIC_API_KEY',
  'LIVE_MODEL',
  'LIVE_MAX_OUTPUT_TOKENS',
  'LIVE_MAX_STEPS',
  'LIVE_DAILY_TOKEN_BUDGET',
  'LIVE_PASSCODE',
  'LIVE_WINDOW_MINUTES',
] as const;

export const DEFAULT_LIVE_WINDOW_MINUTES = 15;
const MIN_PASSCODE_LENGTH = 12;
const MAX_WINDOW_MINUTES = 60;

const providerChoiceSchema = z.enum(['scripted', 'live']);

const requiredTextSchema = z.string().trim().min(1);

const positiveLimitSchema = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

const liveEnvironmentSchema = z.object({
  ANTHROPIC_API_KEY: requiredTextSchema,
  LIVE_MODEL: requiredTextSchema,
  LIVE_MAX_OUTPUT_TOKENS: positiveLimitSchema,
  LIVE_MAX_STEPS: positiveLimitSchema,
  LIVE_DAILY_TOKEN_BUDGET: positiveLimitSchema,
  // Not trimmed: the passcode is compared exactly as it was set. The upper limit is the same
  // one the passcode route and field accept, so a valid passcode can always be entered.
  LIVE_PASSCODE: z.string().min(MIN_PASSCODE_LENGTH).max(MAX_PASSCODE_LENGTH),
  LIVE_WINDOW_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(MAX_WINDOW_MINUTES)
    .default(DEFAULT_LIVE_WINDOW_MINUTES),
});

export function readProviderConfig(env: NodeJS.ProcessEnv): ProviderConfig {
  const choice = readProviderChoice(env.MODEL_PROVIDER);
  if (choice === 'scripted') {
    return { kind: 'scripted' };
  }
  return readLiveConfig(env);
}

function readProviderChoice(rawValue: string | undefined): 'scripted' | 'live' {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return 'scripted';
  }
  const parsed = providerChoiceSchema.safeParse(rawValue.trim());
  if (!parsed.success) {
    throw new ProviderConfigError('MODEL_PROVIDER must be scripted or live.');
  }
  return parsed.data;
}

function readLiveConfig(env: NodeJS.ProcessEnv): LiveProviderConfig {
  const parsed = liveEnvironmentSchema.safeParse(pickLiveVariables(env));
  if (!parsed.success) {
    const names = invalidVariableNames(parsed.error);
    throw new ProviderConfigError(
      `MODEL_PROVIDER is live, but these values are missing or invalid: ${names.join(', ')}.`,
    );
  }
  return {
    kind: 'live',
    apiKey: parsed.data.ANTHROPIC_API_KEY,
    model: parsed.data.LIVE_MODEL,
    maxOutputTokens: parsed.data.LIVE_MAX_OUTPUT_TOKENS,
    maxSteps: parsed.data.LIVE_MAX_STEPS,
    dailyTokenBudget: parsed.data.LIVE_DAILY_TOKEN_BUDGET,
    passcode: parsed.data.LIVE_PASSCODE,
    windowMinutes: parsed.data.LIVE_WINDOW_MINUTES,
  };
}

// Only the live names are read, and a blank value counts as missing.
function pickLiveVariables(env: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const picked: Record<string, string | undefined> = {};
  for (const name of LIVE_VARIABLE_NAMES) {
    const rawValue = env[name];
    picked[name] = rawValue === undefined || rawValue.trim().length === 0 ? undefined : rawValue;
  }
  return picked;
}

function invalidVariableNames(error: z.ZodError): string[] {
  const names: string[] = [];
  for (const issue of error.issues) {
    const name = String(issue.path[0]);
    if (!names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}
