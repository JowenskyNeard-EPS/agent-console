// A stand-in for fetch, so the real SDK runs while no request leaves the process.

// Looks like a real key on purpose: tests check it never shows up anywhere.
export const SECRET_TEST_KEY = 'sk-ant-api03-SECRET-TEST-KEY-never-print-this-0123456789';

export type FakeReply =
  | { kind: 'message'; body: Record<string, unknown> }
  | { kind: 'error'; status: number; body: unknown }
  | { kind: 'throw'; message: string }
  | { kind: 'hang' }
  | { kind: 'cut_stream'; events: StreamEvent[]; ending: CutStreamEnding };

// How a reply that started streaming ends early: the connection drops, the API sends an error
// event, or the stream waits until the request is aborted (a stop or the call's time limit).
export type CutStreamEnding = 'connection_drop' | 'error_event' | 'hang';

type StreamEvent = Record<string, unknown> & { type: string };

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

// A reply that starts like a real one and is cut off after its text, before message_stop.
export function cutStreamReply(input: {
  ending: CutStreamEnding;
  inputTokens: number;
  cacheReadInputTokens?: number;
  // Set to send a message_delta with this output total before the cut.
  reportedOutputTokens?: number;
}): FakeReply {
  const events: StreamEvent[] = [
    messageStartEvent({
      input_tokens: input.inputTokens,
      output_tokens: 1,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: input.cacheReadInputTokens ?? null,
    }),
    ...contentBlockEvents(0, { type: 'text', text: 'I will look up the charge and' }),
  ];
  if (input.reportedOutputTokens !== undefined) {
    events.push({
      type: 'message_delta',
      delta: { stop_reason: null, stop_sequence: null },
      usage: { output_tokens: input.reportedOutputTokens },
    });
  }
  return { kind: 'cut_stream', events, ending: input.ending };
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
    const isStreamRequest = requests.at(-1)?.body.stream === true;
    return answer(reply, signal, isStreamRequest);
  };
  return { fetch: fakeFetch, requests };
}

async function answer(
  reply: FakeReply,
  signal: AbortSignal | undefined,
  isStreamRequest: boolean,
): Promise<Response> {
  if (reply.kind === 'message' && isStreamRequest) {
    return streamResponse(messageEvents(reply.body), 'complete', signal);
  }
  if (reply.kind === 'message') {
    return jsonResponse(200, reply.body);
  }
  if (reply.kind === 'cut_stream') {
    return streamResponse(reply.events, reply.ending, signal);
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

// Turns a whole message into the events the streaming API sends for it, in order.
function messageEvents(body: Record<string, unknown>): StreamEvent[] {
  const usage = readRecord(body.usage);
  const content = Array.isArray(body.content) ? body.content : [];
  const events: StreamEvent[] = [
    messageStartEvent({
      input_tokens: usage.input_tokens,
      output_tokens: 1,
      cache_creation_input_tokens: usage.cache_creation_input_tokens ?? null,
      cache_read_input_tokens: usage.cache_read_input_tokens ?? null,
    }),
  ];
  content.forEach((block: unknown, index: number) => {
    events.push(...contentBlockEvents(index, readRecord(block)));
  });
  events.push({
    type: 'message_delta',
    delta: { stop_reason: body.stop_reason, stop_sequence: null },
    usage: { output_tokens: usage.output_tokens },
  });
  events.push({ type: 'message_stop' });
  return events;
}

function messageStartEvent(usage: Record<string, unknown>): StreamEvent {
  return {
    type: 'message_start',
    message: {
      id: 'msg_fake',
      type: 'message',
      role: 'assistant',
      model: 'fake-model',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage,
    },
  };
}

function contentBlockEvents(index: number, block: Record<string, unknown>): StreamEvent[] {
  if (block.type === 'tool_use') {
    return [
      {
        type: 'content_block_start',
        index,
        content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
      },
      {
        type: 'content_block_delta',
        index,
        delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
      },
      { type: 'content_block_stop', index },
    ];
  }
  return [
    { type: 'content_block_start', index, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } },
    { type: 'content_block_stop', index },
  ];
}

type StreamEnding = CutStreamEnding | 'complete';

const OVERLOADED_EVENT = {
  type: 'error',
  error: { type: 'overloaded_error', message: 'Overloaded' },
};

function streamResponse(
  events: StreamEvent[],
  ending: StreamEnding,
  signal: AbortSignal | undefined,
): Response {
  const encoder = new TextEncoder();
  let hasSentEvents = false;
  // pull() runs again only after the reader has taken every queued event, so a cut comes after
  // the events, as it would on a real connection. Erroring in the first call would drop them.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!hasSentEvents) {
        hasSentEvents = true;
        for (const event of events) {
          controller.enqueue(encoder.encode(formatServerSentEvent(event)));
        }
        if (ending === 'complete') {
          controller.close();
        }
        if (ending === 'error_event') {
          controller.enqueue(encoder.encode(formatServerSentEvent(OVERLOADED_EVENT)));
          controller.close();
        }
        return;
      }
      if (ending === 'connection_drop') {
        controller.error(new TypeError('terminated'));
        return;
      }
      await waitForAbort(signal);
      controller.error(new DOMException('The operation was aborted.', 'AbortError'));
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'text/event-stream', 'request-id': 'req_fake_1' },
  });
}

function formatServerSentEvent(event: Record<string, unknown>): string {
  return `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`;
}

function readRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }
  return { ...value };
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
