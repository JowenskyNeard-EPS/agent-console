import { describe, expect, it } from 'vitest';
import { SECRET_TEST_KEY } from './test-helpers/fake-anthropic-fetch.js';
import { ProviderConfigError, readProviderConfig } from './provider-config.js';

const completeLiveEnv: NodeJS.ProcessEnv = {
  MODEL_PROVIDER: 'live',
  ANTHROPIC_API_KEY: SECRET_TEST_KEY,
  LIVE_MODEL: 'model-chosen-by-maintainer',
  LIVE_MAX_OUTPUT_TOKENS: '1024',
  LIVE_MAX_STEPS: '8',
  LIVE_DAILY_TOKEN_BUDGET: '200000',
};

describe('provider config', () => {
  it('defaults to scripted when MODEL_PROVIDER is missing or blank', () => {
    expect(readProviderConfig({})).toEqual({ kind: 'scripted' });
    expect(readProviderConfig({ MODEL_PROVIDER: '  ' })).toEqual({ kind: 'scripted' });
  });

  it('stays scripted even when live values are present', () => {
    const liveValuesOnly = { ...completeLiveEnv, MODEL_PROVIDER: undefined };
    expect(readProviderConfig(liveValuesOnly)).toEqual({ kind: 'scripted' });
  });

  it('reads a complete live config', () => {
    expect(readProviderConfig(completeLiveEnv)).toEqual({
      kind: 'live',
      apiKey: SECRET_TEST_KEY,
      model: 'model-chosen-by-maintainer',
      maxOutputTokens: 1024,
      maxSteps: 8,
      dailyTokenBudget: 200000,
    });
  });

  it.each([
    'ANTHROPIC_API_KEY',
    'LIVE_MODEL',
    'LIVE_MAX_OUTPUT_TOKENS',
    'LIVE_MAX_STEPS',
    'LIVE_DAILY_TOKEN_BUDGET',
  ])('fails live startup when %s is missing', (variableName) => {
    const env = { ...completeLiveEnv, [variableName]: undefined };
    const error = readConfigError(env);

    expect(error.message).toContain(variableName);
    expect(error.message).not.toContain(SECRET_TEST_KEY);
  });

  it.each(['0', '-5', '2.5', 'lots', ''])('fails live startup on a limit of "%s"', (badLimit) => {
    const error = readConfigError({ ...completeLiveEnv, LIVE_MAX_STEPS: badLimit });

    expect(error.message).toContain('LIVE_MAX_STEPS');
  });

  it('refuses an unknown provider name instead of guessing', () => {
    const error = readConfigError({ MODEL_PROVIDER: 'Live!' });

    expect(error.message).toBe('MODEL_PROVIDER must be scripted or live.');
  });

  it('never repeats the key, even when it is the only valid value', () => {
    const error = readConfigError({ MODEL_PROVIDER: 'live', ANTHROPIC_API_KEY: SECRET_TEST_KEY });

    expect(error.message).not.toContain(SECRET_TEST_KEY);
    expect(String(error.stack)).not.toContain(SECRET_TEST_KEY);
    expect(JSON.stringify(error)).not.toContain(SECRET_TEST_KEY);
    expect(error.cause).toBeUndefined();
  });
});

function readConfigError(env: NodeJS.ProcessEnv): ProviderConfigError {
  try {
    readProviderConfig(env);
  } catch (error) {
    if (error instanceof ProviderConfigError) {
      return error;
    }
    throw error;
  }
  throw new Error('The config was accepted');
}
