import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SECRET_TEST_KEY,
  createFakeAnthropicFetch,
  cutStreamReply,
  messageReply,
  type FakeReply,
} from '../test-helpers/fake-anthropic-fetch.js';
import {
  LIVE_REQUEST_TIMEOUT_MS,
  LiveProviderError,
  createAnthropicProvider,
  type AnthropicProviderSettings,
} from './anthropic-provider.js';
import type { ConversationMessage, ModelProvider, ModelStep } from './model-provider.js';

const MODEL_TOOL_USE_ID = 'toolu_model_owned_id_9';

const firstTurn: ConversationMessage[] = [
  { role: 'user', text: 'I was charged twice for ch_1042.' },
];

describe('anthropic provider', () => {
  it('maps text and a tool call to model steps, usage first, with no model id', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({
        content: [
          { type: 'text', text: 'I will look up the charge.' },
          {
            type: 'tool_use',
            id: MODEL_TOOL_USE_ID,
            name: 'lookup_charge',
            input: { chargeId: 'ch_1042' },
          },
        ],
        stopReason: 'tool_use',
        inputTokens: 300,
        outputTokens: 40,
      }),
    ]);
    const steps = await collectSteps(buildProvider(fake.fetch), firstTurn);

    expect(steps).toEqual([
      { kind: 'usage', inputTokens: 300, outputTokens: 40 },
      { kind: 'text', text: 'I will look up the charge.' },
      { kind: 'tool_call', toolName: 'lookup_charge', arguments: { chargeId: 'ch_1042' } },
    ]);
    expect(JSON.stringify(steps)).not.toContain(MODEL_TOOL_USE_ID);
  });

  it('finishes with no_action when the model ends its turn without a tool call', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({
        content: [{ type: 'text', text: 'No refund: the charge is too old.' }],
        stopReason: 'end_turn',
      }),
    ]);
    const steps = await collectSteps(buildProvider(fake.fetch), firstTurn);

    expect(steps.at(-1)).toEqual({
      kind: 'finish',
      outcome: 'no_action',
      summary: 'No refund: the charge is too old.',
    });
  });

  it('sends no finish when the output cap cut the turn short', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({ content: [{ type: 'text', text: 'I will' }], stopReason: 'max_tokens' }),
    ]);
    const steps = await collectSteps(buildProvider(fake.fetch), firstTurn);

    expect(steps.map((step) => step.kind)).toEqual(['usage', 'text']);
  });

  it('reads no tool call from a reply the output cap cut off in the middle of one', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({
        content: [
          { type: 'text', text: 'I will look up the charge.' },
          { type: 'tool_use', id: MODEL_TOOL_USE_ID, name: 'lookup_charge', input: {} },
        ],
        stopReason: 'max_tokens',
        inputTokens: 300,
        outputTokens: 512,
      }),
    ]);
    const steps = await collectSteps(buildProvider(fake.fetch), firstTurn);

    expect(steps).toEqual([
      { kind: 'usage', inputTokens: 300, outputTokens: 512 },
      { kind: 'text', text: 'I will look up the charge.' },
    ]);
  });

  it('sends the output cap, the model and strict tool schemas on every call', async () => {
    const fake = createFakeAnthropicFetch([endTurnReply(), endTurnReply()]);
    const provider = buildProvider(fake.fetch, { maxOutputTokens: 321, model: 'model-from-env' });
    await collectSteps(provider, firstTurn);
    await collectSteps(provider, firstTurn);

    expect(fake.requests).toHaveLength(2);
    for (const request of fake.requests) {
      expect(request.body.max_tokens).toBe(321);
      expect(request.body.model).toBe('model-from-env');
      expect(request.body.tools).toEqual([
        expect.objectContaining({ name: 'lookup_charge', strict: true }),
        expect.objectContaining({ name: 'check_refund_policy', strict: true }),
        expect.objectContaining({ name: 'issue_refund', strict: true }),
      ]);
    }
  });

  it('rejects unknown tool arguments in its schemas and keeps policy numbers out of the prompt', async () => {
    const fake = createFakeAnthropicFetch([endTurnReply()]);
    await collectSteps(buildProvider(fake.fetch), firstTurn);
    const body = fake.requests[0]?.body;

    expect(JSON.stringify(body?.tools)).toContain('"additionalProperties":false');
    expect(String(body?.system)).not.toMatch(/[0-9]/);
  });

  it('sends the server call ids in the conversation, never a model id', async () => {
    const fake = createFakeAnthropicFetch([endTurnReply()]);
    const messages: ConversationMessage[] = [
      ...firstTurn,
      { role: 'assistant', text: 'I will look up the charge.' },
      {
        role: 'assistant_tool_call',
        callId: 'call_1',
        toolName: 'lookup_charge',
        arguments: { chargeId: 'ch_1042' },
      },
      {
        role: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: true,
        content: '{"chargeId":"ch_1042"}',
      },
    ];
    await collectSteps(buildProvider(fake.fetch), messages);

    expect(fake.requests[0]?.body.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'I was charged twice for ch_1042.' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'I will look up the charge.' },
          { type: 'tool_use', id: 'call_1', name: 'lookup_charge', input: { chargeId: 'ch_1042' } },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'call_1',
            content: '{"chargeId":"ch_1042"}',
            is_error: false,
          },
        ],
      },
    ]);
  });

  it('turns an API error into a short message with no key and no response body', async () => {
    const leakyBody = {
      type: 'error',
      error: { type: 'authentication_error', message: `invalid x-api-key ${SECRET_TEST_KEY}` },
    };
    const error = await failingTurn({ kind: 'error', status: 401, body: leakyBody });

    expect(error).toBeInstanceOf(LiveProviderError);
    expect(error.message).toContain('status 401');
    expectNoSecret(error);
    expect(error.message).not.toContain('invalid x-api-key');
  });

  it('turns a network failure into a short message with no key', async () => {
    const error = await failingTurn({ kind: 'throw', message: `socket closed ${SECRET_TEST_KEY}` });

    expect(error).toBeInstanceOf(LiveProviderError);
    expectNoSecret(error);
    expect(error.message).not.toContain('socket closed');
  });

  it('rejects a tool the run does not offer', async () => {
    const reply = messageReply({
      content: [{ type: 'tool_use', id: MODEL_TOOL_USE_ID, name: 'delete_account', input: {} }],
      stopReason: 'tool_use',
    });
    const error = await failingTurn(reply);

    expect(error).toBeInstanceOf(LiveProviderError);
  });

  it('aborts the in-flight request when the signal is aborted', async () => {
    const fake = createFakeAnthropicFetch([{ kind: 'hang' }]);
    const controller = new AbortController();
    const provider = buildProvider(fake.fetch);
    const pending = collectSteps(provider, firstTurn, controller.signal);
    await waitUntil(() => fake.requests.length === 1);
    controller.abort();

    await expect(pending).rejects.toBeInstanceOf(LiveProviderError);
    expect(fake.requests[0]?.signal?.aborted).toBe(true);
  });

  it('sets a 60-second request timeout', async () => {
    const fake = createFakeAnthropicFetch([endTurnReply()]);
    await collectSteps(buildProvider(fake.fetch), firstTurn);
    const request = fake.requests[0];

    expect(LIVE_REQUEST_TIMEOUT_MS).toBe(60_000);
    expect(request?.headers.get('x-stainless-timeout')).toBe('60');
  });

  it('counts cache writes and cache reads as input tokens', async () => {
    const fake = createFakeAnthropicFetch([
      messageReply({
        content: [{ type: 'text', text: 'Done.' }],
        stopReason: 'end_turn',
        inputTokens: 100,
        outputTokens: 20,
        cacheCreationInputTokens: 1000,
        cacheReadInputTokens: 30000,
      }),
    ]);
    const steps = await collectSteps(buildProvider(fake.fetch), firstTurn);

    expect(steps[0]).toEqual({ kind: 'usage', inputTokens: 31100, outputTokens: 20 });
  });

  // The SDK retries these by default. Each attempt costs money, so the provider makes one.
  it.each<[string, FakeReply]>([
    ['429 rate limit', { kind: 'error', status: 429, body: errorBody('rate_limit_error') }],
    ['500 server error', { kind: 'error', status: 500, body: errorBody('api_error') }],
    ['529 overloaded', { kind: 'error', status: 529, body: errorBody('overloaded_error') }],
    ['network failure', { kind: 'throw', message: 'socket closed' }],
    [
      'connection drop part-way through the reply',
      cutStreamReply({ ending: 'connection_drop', inputTokens: 100 }),
    ],
    [
      'error event part-way through the reply',
      cutStreamReply({ ending: 'error_event', inputTokens: 100 }),
    ],
  ])('sends one request and no retry after a %s', async (_label, failure) => {
    const fake = createFakeAnthropicFetch([failure, endTurnReply()]);
    const turn = collectSteps(buildProvider(fake.fetch), firstTurn);

    await expect(turn).rejects.toBeInstanceOf(LiveProviderError);
    expect(fake.requests).toHaveLength(1);
  });

  describe('usage of a call that does not finish', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('counts the input tokens and the output cap for a reply cut off by a dropped connection', async () => {
      const fake = createFakeAnthropicFetch([
        cutStreamReply({ ending: 'connection_drop', inputTokens: 1200 }),
      ]);
      const turn = await collectUntilFailure(buildProvider(fake.fetch), firstTurn);

      expect(turn.steps).toEqual([{ kind: 'usage', inputTokens: 1200, outputTokens: 512 }]);
      expect(turn.error).toBeInstanceOf(LiveProviderError);
    });

    it('counts input, cached tokens and the output cap when the API sends an error part-way through', async () => {
      const fake = createFakeAnthropicFetch([
        cutStreamReply({ ending: 'error_event', inputTokens: 800, cacheReadInputTokens: 5000 }),
      ]);
      const turn = await collectUntilFailure(buildProvider(fake.fetch), firstTurn);

      expect(turn.steps).toEqual([{ kind: 'usage', inputTokens: 5800, outputTokens: 512 }]);
      expect(turn.error).toBeInstanceOf(LiveProviderError);
      expectNoSecret(turn.error);
    });

    it('counts the output cap, not the smaller output total the API sent before the cut', async () => {
      const fake = createFakeAnthropicFetch([
        cutStreamReply({ ending: 'connection_drop', inputTokens: 600, reportedOutputTokens: 350 }),
      ]);
      const turn = await collectUntilFailure(
        buildProvider(fake.fetch, { maxOutputTokens: 2048 }),
        firstTurn,
      );

      expect(turn.steps).toEqual([{ kind: 'usage', inputTokens: 600, outputTokens: 2048 }]);
    });

    it('counts the input tokens and the output cap for a reply stopped part-way', async () => {
      const fake = createFakeAnthropicFetch([cutStreamReply({ ending: 'hang', inputTokens: 900 })]);
      const controller = new AbortController();
      const pending = collectUntilFailure(buildProvider(fake.fetch), firstTurn, controller.signal);
      await waitUntil(() => fake.requests.length === 1);
      controller.abort();
      const turn = await pending;

      expect(turn.steps).toEqual([{ kind: 'usage', inputTokens: 900, outputTokens: 512 }]);
      expect(turn.error).toBeInstanceOf(LiveProviderError);
      expect(fake.requests[0]?.signal?.aborted).toBe(true);
    });

    it('times out a reply that stops arriving 60 seconds after the call began, and counts its usage', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const fake = createFakeAnthropicFetch([cutStreamReply({ ending: 'hang', inputTokens: 700 })]);
      let isSettled = false;
      const pending = collectUntilFailure(buildProvider(fake.fetch), firstTurn).finally(() => {
        isSettled = true;
      });
      await vi.advanceTimersByTimeAsync(LIVE_REQUEST_TIMEOUT_MS - 1);

      expect(fake.requests).toHaveLength(1);
      expect(isSettled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      const turn = await pending;

      expect(turn.steps).toEqual([{ kind: 'usage', inputTokens: 700, outputTokens: 512 }]);
      expect(turn.error).toBeInstanceOf(LiveProviderError);
      expect(turn.error.message).toContain('timed out after 60 seconds');
    });

    it('says a call was stopped, not timed out, when a stop and the time limit land together', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const fake = createFakeAnthropicFetch([cutStreamReply({ ending: 'hang', inputTokens: 700 })]);
      const controller = new AbortController();
      const pending = collectUntilFailure(buildProvider(fake.fetch), firstTurn, controller.signal);
      await vi.advanceTimersByTimeAsync(LIVE_REQUEST_TIMEOUT_MS - 1);
      controller.abort();
      vi.advanceTimersByTime(1);
      const turn = await pending;

      expect(turn.steps).toEqual([{ kind: 'usage', inputTokens: 700, outputTokens: 512 }]);
      expect(turn.error.message).toBe('Anthropic request aborted.');
    });

    it.each<[string, FakeReply]>([
      ['finished reply', endTurnReply()],
      [
        'reply cut off by a dropped connection',
        cutStreamReply({ ending: 'connection_drop', inputTokens: 100 }),
      ],
    ])('leaves no timer behind after a %s', async (_label, reply) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const fake = createFakeAnthropicFetch([reply]);
      const turn = drainTurn(buildProvider(fake.fetch), firstTurn);
      await vi.advanceTimersByTimeAsync(0);
      await turn;

      expect(fake.requests).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each<[string, FakeReply]>([
      ['401 error', { kind: 'error', status: 401, body: errorBody('authentication_error') }],
      ['500 error', { kind: 'error', status: 500, body: errorBody('api_error') }],
      ['network failure', { kind: 'throw', message: 'socket closed' }],
    ])(
      'reports no usage for a call that fails with a %s before the reply starts',
      async (_label, failure) => {
        const fake = createFakeAnthropicFetch([failure]);
        const turn = await collectUntilFailure(buildProvider(fake.fetch), firstTurn);

        expect(turn.steps).toEqual([]);
        expect(turn.error).toBeInstanceOf(LiveProviderError);
      },
    );

    it('reports no usage for a call stopped before the reply starts', async () => {
      const fake = createFakeAnthropicFetch([{ kind: 'hang' }]);
      const controller = new AbortController();
      const pending = collectUntilFailure(buildProvider(fake.fetch), firstTurn, controller.signal);
      await waitUntil(() => fake.requests.length === 1);
      controller.abort();
      const turn = await pending;

      expect(turn.steps).toEqual([]);
      expect(turn.error).toBeInstanceOf(LiveProviderError);
    });
  });

  it('sends the key only in the auth header', async () => {
    const fake = createFakeAnthropicFetch([endTurnReply()]);
    await collectSteps(buildProvider(fake.fetch), firstTurn);
    const request = fake.requests[0];

    expect(request?.headers.get('authorization')).toBe(`Bearer ${SECRET_TEST_KEY}`);
    expect(JSON.stringify(request?.body)).not.toContain(SECRET_TEST_KEY);
  });
});

function buildProvider(
  fakeFetch: typeof fetch,
  overrides: Partial<AnthropicProviderSettings> = {},
): ModelProvider {
  return createAnthropicProvider({
    apiKey: SECRET_TEST_KEY,
    model: 'fake-model',
    maxOutputTokens: 512,
    fetch: fakeFetch,
    ...overrides,
  });
}

function endTurnReply(): FakeReply {
  return messageReply({ content: [{ type: 'text', text: 'Done.' }], stopReason: 'end_turn' });
}

function errorBody(errorType: string): Record<string, unknown> {
  return { type: 'error', error: { type: errorType, message: 'Fake failure.' } };
}

async function collectSteps(
  provider: ModelProvider,
  messages: ConversationMessage[],
  signal?: AbortSignal,
): Promise<ModelStep[]> {
  const steps: ModelStep[] = [];
  for await (const step of provider.streamTurn({
    scenarioId: 'duplicate_charge',
    messages,
    signal,
  })) {
    steps.push(step);
  }
  return steps;
}

// Reads a turn to its end, whether it finishes or fails.
async function drainTurn(provider: ModelProvider, messages: ConversationMessage[]): Promise<void> {
  try {
    await collectSteps(provider, messages);
  } catch {
    return;
  }
}

type FailedTurn = { steps: ModelStep[]; error: Error };

// Keeps the steps the provider sent before it failed, so a test can see the usage it reported.
async function collectUntilFailure(
  provider: ModelProvider,
  messages: ConversationMessage[],
  signal?: AbortSignal,
): Promise<FailedTurn> {
  const steps: ModelStep[] = [];
  try {
    for await (const step of provider.streamTurn({
      scenarioId: 'duplicate_charge',
      messages,
      signal,
    })) {
      steps.push(step);
    }
  } catch (error) {
    if (error instanceof Error) {
      return { steps, error };
    }
  }
  throw new Error('The turn did not fail');
}

async function failingTurn(reply: FakeReply): Promise<Error> {
  const fake = createFakeAnthropicFetch([reply]);
  try {
    await collectSteps(buildProvider(fake.fetch), firstTurn);
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error('The turn did not fail');
}

function expectNoSecret(error: Error): void {
  expect(error.message).not.toContain(SECRET_TEST_KEY);
  expect(String(error.stack)).not.toContain(SECRET_TEST_KEY);
  expect(JSON.stringify(error)).not.toContain(SECRET_TEST_KEY);
  expect(error.cause).toBeUndefined();
}

async function waitUntil(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Condition never became true');
}
