import { describe, expect, it } from 'vitest';
import { SECRET_TEST_KEY } from './test-helpers/fake-anthropic-fetch.js';
import { SECRET_TEST_PASSCODE } from './test-helpers/live-session.js';
import { ProviderConfigError, readProviderConfig } from './provider-config.js';

const completeLiveEnv: NodeJS.ProcessEnv = {
  MODEL_PROVIDER: 'live',
  ANTHROPIC_API_KEY: SECRET_TEST_KEY,
  LIVE_MODEL: 'model-chosen-by-maintainer',
  LIVE_MAX_OUTPUT_TOKENS: '1024',
  LIVE_MAX_STEPS: '8',
  LIVE_DAILY_TOKEN_BUDGET: '200000',
  LIVE_PASSCODE: SECRET_TEST_PASSCODE,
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
      passcode: SECRET_TEST_PASSCODE,
      windowMinutes: 15,
    });
  });

  it('reads LIVE_WINDOW_MINUTES and defaults it to 15 when blank', () => {
    expect(readProviderConfig({ ...completeLiveEnv, LIVE_WINDOW_MINUTES: '30' })).toMatchObject({
      windowMinutes: 30,
    });
    expect(readProviderConfig({ ...completeLiveEnv, LIVE_WINDOW_MINUTES: ' ' })).toMatchObject({
      windowMinutes: 15,
    });
  });

  it.each(['0', '61', '2.5', 'soon'])('fails live startup on a window of "%s"', (badWindow) => {
    const error = readConfigError({ ...completeLiveEnv, LIVE_WINDOW_MINUTES: badWindow });

    expect(error.message).toContain('LIVE_WINDOW_MINUTES');
  });

  it('fails live startup on a passcode shorter than 12 characters and never repeats it', () => {
    const error = readConfigError({ ...completeLiveEnv, LIVE_PASSCODE: 'short-pass1' });

    expect(error.message).toContain('LIVE_PASSCODE');
    expect(error.message).not.toContain('short-pass1');
  });

  it('fails live startup on a passcode longer than the field accepts', () => {
    const tooLong = 'p'.repeat(201);
    const error = readConfigError({ ...completeLiveEnv, LIVE_PASSCODE: tooLong });

    expect(error.message).toContain('LIVE_PASSCODE');
    expect(error.message).not.toContain(tooLong);
    expect(
      readProviderConfig({ ...completeLiveEnv, LIVE_PASSCODE: 'p'.repeat(200) }),
    ).toMatchObject({ passcode: 'p'.repeat(200) });
  });

  it('never repeats the passcode when another live value is missing', () => {
    const error = readConfigError({ ...completeLiveEnv, LIVE_MODEL: undefined });

    expect(error.message).not.toContain(SECRET_TEST_PASSCODE);
    expect(String(error.stack)).not.toContain(SECRET_TEST_PASSCODE);
    expect(JSON.stringify(error)).not.toContain(SECRET_TEST_PASSCODE);
  });

  it.each([
    'ANTHROPIC_API_KEY',
    'LIVE_MODEL',
    'LIVE_MAX_OUTPUT_TOKENS',
    'LIVE_MAX_STEPS',
    'LIVE_DAILY_TOKEN_BUDGET',
    'LIVE_PASSCODE',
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
