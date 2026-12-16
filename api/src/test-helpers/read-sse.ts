export type SseMessage = {
  id: string | null;
  event: string | null;
  data: string | null;
  comment: string | null;
};

export type SseRead = {
  messages: SseMessage[];
  raw: string;
};

type ReadSseOptions = {
  stopAfter?: (message: SseMessage) => boolean;
  timeoutMs?: number;
};

export async function readSseStream(
  response: Response,
  options: ReadSseOptions = {},
): Promise<SseRead> {
  const reader = response.body?.getReader();
  if (reader === undefined) {
    return { messages: [], raw: '' };
  }
  return readUntilDone(reader, options.timeoutMs ?? 4000, options.stopAfter);
}

type ByteReader = {
  read: () => Promise<{ done: boolean; value?: Uint8Array }>;
  cancel: () => void | Promise<void>;
};

async function readUntilDone(
  reader: ByteReader,
  timeoutMs: number,
  stopAfter: ((message: SseMessage) => boolean) | undefined,
): Promise<SseRead> {
  let raw = '';
  let buffer = '';
  const messages: SseMessage[] = [];
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void reader.cancel();
  }, timeoutMs);
  try {
    const stopped = await pullChunks(reader, (chunk) => {
      raw += chunk;
      buffer += chunk;
      const drained = drainSseBuffer(buffer);
      buffer = drained.remainder;
      return appendUntilStop(messages, drained.messages, stopAfter);
    });
    if (timedOut && !stopped) {
      throw new Error('Timed out reading the event stream');
    }
    return { messages, raw };
  } catch (error: unknown) {
    if (timedOut) {
      throw new Error('Timed out reading the event stream', { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function pullChunks(
  reader: ByteReader,
  onChunk: (chunk: string) => boolean,
): Promise<boolean> {
  while (true) {
    const chunk = await reader.read();
    if (chunk.done || chunk.value === undefined) {
      return false;
    }
    if (onChunk(Buffer.from(chunk.value).toString('utf8'))) {
      await reader.cancel();
      return true;
    }
  }
}

function appendUntilStop(
  messages: SseMessage[],
  parsed: SseMessage[],
  stopAfter: ((message: SseMessage) => boolean) | undefined,
): boolean {
  for (const message of parsed) {
    messages.push(message);
    if (stopAfter !== undefined && stopAfter(message)) {
      return true;
    }
  }
  return false;
}

function drainSseBuffer(buffer: string): { messages: SseMessage[]; remainder: string } {
  const parts = buffer.split('\n\n');
  const remainder = parts.pop() ?? '';
  const messages: SseMessage[] = [];
  for (const part of parts) {
    if (part.length > 0) {
      messages.push(parseSseBlock(part));
    }
  }
  return { messages, remainder };
}

function parseSseBlock(block: string): SseMessage {
  let id: string | null = null;
  let eventName: string | null = null;
  let data: string | null = null;
  let comment: string | null = null;
  for (const line of block.split('\n')) {
    const field = readSseField(line);
    if (field.kind === 'comment') {
      comment = field.value;
    } else if (field.kind === 'id') {
      id = field.value;
    } else if (field.kind === 'event') {
      eventName = field.value;
    } else if (field.kind === 'data') {
      data = field.value;
    }
  }
  return { id, event: eventName, data, comment };
}

type SseField = { kind: 'comment' | 'id' | 'event' | 'data' | 'ignore'; value: string };

function readSseField(line: string): SseField {
  if (line.startsWith(':')) {
    return { kind: 'comment', value: line.slice(1).trim() };
  }
  const separator = line.indexOf(':');
  if (separator === -1) {
    return { kind: 'ignore', value: '' };
  }
  const name = line.slice(0, separator);
  const rawValue = line.slice(separator + 1);
  const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;
  if (name === 'id' || name === 'event' || name === 'data') {
    return { kind: name, value };
  }
  return { kind: 'ignore', value };
}
