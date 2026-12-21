import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ModelStep } from './agent/model-provider.js';
import { createModelSetup, type ModelSetup } from './model-setup.js';
import type { LiveProviderConfig } from './provider-config.js';
import {
  SECRET_TEST_KEY,
  createFakeAnthropicFetch,
  messageReply,
} from './test-helpers/fake-anthropic-fetch.js';
import { SECRET_TEST_PASSCODE } from './test-helpers/live-session.js';

// Odd numbers on purpose, so a value that was scaled, swapped or defaulted cannot match by chance.
const liveConfig: LiveProviderConfig = {
  kind: 'live',
  apiKey: SECRET_TEST_KEY,
  model: 'fake-model',
  maxOutputTokens: 257,
  maxSteps: 3,
  dailyTokenBudget: 1009,
  passcode: SECRET_TEST_PASSCODE,
  windowMinutes: 7,
};

describe('model setup', () => {
  let directoryPath: string;
  let modelSetup: ModelSetup | undefined;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-model-setup-'));
  });

  afterEach(async () => {
    await modelSetup?.close();
    modelSetup = undefined;
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('has no spend limits for the scripted provider', () => {
    modelSetup = createModelSetup({
      providerConfig: { kind: 'scripted' },
      databasePath: path.join(directoryPath, 'events.sqlite'),
      stepDelayMs: 0,
    });

    expect(modelSetup.live).toBeUndefined();
    expect(modelSetup.modelProvider.providerName).toBe('scripted');
  });

  it('keeps visitors on the scripted provider and sets the window from LIVE_WINDOW_MINUTES', () => {
    modelSetup = buildLiveSetup(directoryPath);

    expect(modelSetup.modelProvider.providerName).toBe('scripted');
    expect(modelSetup.live?.windowMs).toBe(7 * 60_000);
    expect(modelSetup.live?.passcode).toBe(SECRET_TEST_PASSCODE);
  });

  it('sets the step cap to exactly LIVE_MAX_STEPS', () => {
    modelSetup = buildLiveSetup(directoryPath);

    expect(modelSetup.live?.spendLimits?.maxModelCalls).toBe(liveConfig.maxSteps);
  });

  it('sends exactly LIVE_MAX_OUTPUT_TOKENS as the output cap', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({ content: [{ type: 'text', text: 'Done.' }], stopReason: 'end_turn' }),
    ]);
    modelSetup = buildLiveSetup(directoryPath, fake.fetch);
    await collectSteps(modelSetup);

    expect(fake.requests).toHaveLength(1);
    expect(fake.requests[0]?.body.max_tokens).toBe(liveConfig.maxOutputTokens);
  });

  it('closes the daily budget at exactly LIVE_DAILY_TOKEN_BUDGET tokens', async () => {
    modelSetup = buildLiveSetup(directoryPath);
    const dailyBudget = modelSetup.live?.spendLimits?.dailyBudget;
    if (dailyBudget === undefined) {
      throw new Error('The live setup has no daily budget');
    }
    const oneBelowLimit = liveConfig.dailyTokenBudget - 1;

    await dailyBudget.recordUsage({ inputTokens: oneBelowLimit - 100, outputTokens: 100 });
    expect(await dailyBudget.hasRoomToday()).toBe(true);

    await dailyBudget.recordUsage({ inputTokens: 1, outputTokens: 0 });
    expect(await dailyBudget.hasRoomToday()).toBe(false);
  });
});

function buildLiveSetup(directoryPath: string, fakeFetch?: typeof fetch): ModelSetup {
  return createModelSetup({
    providerConfig: liveConfig,
    databasePath: path.join(directoryPath, 'events.sqlite'),
    stepDelayMs: 0,
    fetch: fakeFetch,
  });
}

async function collectSteps(modelSetup: ModelSetup): Promise<ModelStep[]> {
  const liveProvider = modelSetup.live?.modelProvider;
  if (liveProvider === undefined) {
    throw new Error('The live setup has no live provider');
  }
  const steps: ModelStep[] = [];
  for await (const step of liveProvider.streamTurn({
    scenarioId: 'duplicate_charge',
    messages: [{ role: 'user', text: 'I was charged twice for ch_1042.' }],
  })) {
    steps.push(step);
  }
  return steps;
}
