// A stand-in for fetch, so the real SDK runs while no request leaves the process.

// Looks like a real key on purpose: tests check it never shows up anywhere.
export const SECRET_TEST_KEY = 'sk-ant-api03-SECRET-TEST-KEY-never-print-this-0123456789';

export type FakeReply =
  | { kind: 'message'; body: Record<string, unknown> }
  | { kind: 'error'; status: number; body: unknown }
  | { kind: 'throw'; message: string }
  | { kind: 'hang' };

export type RecordedRequest = {
  url: string;
  body: Record<string, unknown>;
  headers: Headers;
  signal: AbortSignal | undefined;
};

export type FakeAnthropic = {
  fetch: typeof fetch;
  requests: RecordedRequest[];
};

type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };

export function messageReply(input: {
  content: ContentBlock[];
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens';
  inputTokens?: number;
  outputTokens?: number;
  cacheCreationInputTokens?: number;
  cacheReadInputTokens?: number;
}): FakeReply {
  return {
    kind: 'message',
    body: {
      id: 'msg_fake',
      type: 'message',
      role: 'assistant',
      model: 'fake-model',
      content: input.content,
      stop_reason: input.stopReason,
      stop_sequence: null,
      usage: {
        input_tokens: input.inputTokens ?? 100,
        output_tokens: input.outputTokens ?? 20,
        cache_creation_input_tokens: input.cacheCreationInputTokens ?? null,
        cache_read_input_tokens: input.cacheReadInputTokens ?? null,
      },
    },
  };
}

export function createFakeAnthropicFetch(replies: FakeReply[]): FakeAnthropic {
  const requests: RecordedRequest[] = [];
  let replyIndex = 0;
  const fakeFetch = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const signal = init?.signal ?? undefined;
    requests.push({
      url: readUrl(url),
      body: readJsonBody(init?.body),
      headers: new Headers(init?.headers),
      signal,
    });
    const reply = replies[replyIndex];
    replyIndex += 1;
    if (reply === undefined) {
      throw new Error('The fake model has no reply left');
    }
    return answer(reply, signal);
  };
  return { fetch: fakeFetch, requests };
}

async function answer(reply: FakeReply, signal: AbortSignal | undefined): Promise<Response> {
  if (reply.kind === 'message') {
    return jsonResponse(200, reply.body);
  }
  if (reply.kind === 'error') {
    return jsonResponse(reply.status, reply.body);
  }
  if (reply.kind === 'throw') {
    throw new Error(reply.message);
  }
  await waitForAbort(signal);
  throw new DOMException('The operation was aborted.', 'AbortError');
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'request-id': 'req_fake_1' },
  });
}

function waitForAbort(signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (signal === undefined) {
      return;
    }
    if (signal.aborted) {
      resolve();
      return;
    }
    signal.addEventListener('abort', () => {
      resolve();
    });
  });
}

function readUrl(url: string | URL | Request): string {
  if (url instanceof Request) {
    return url.url;
  }
  return url.toString();
}

function readJsonBody(body: RequestInit['body']): Record<string, unknown> {
  if (typeof body !== 'string') {
    return {};
  }
  const parsed: unknown = JSON.parse(body);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return { ...parsed };
}
