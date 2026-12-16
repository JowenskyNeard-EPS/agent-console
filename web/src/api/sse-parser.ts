export type SseMessage = {
  id: string | null;
  eventName: string;
  data: string;
};

export type SseParser = {
  push(chunk: string): SseMessage[];
};

export function createSseParser(): SseParser {
  let buffer = '';
  return {
    push(chunk: string): SseMessage[] {
      buffer += chunk;
      buffer = buffer.replaceAll('\r\n', '\n');
      const split = takeComplete(buffer);
      buffer = split.rest;
      return messagesFrom(split.blocks);
    },
  };
}

function takeComplete(buffer: string): { blocks: string[]; rest: string } {
  const blocks: string[] = [];
  let rest = buffer;
  while (rest.includes('\n\n')) {
    const splitAt = rest.indexOf('\n\n');
    blocks.push(rest.slice(0, splitAt));
    rest = rest.slice(splitAt + 2);
  }
  return { blocks, rest };
}

function messagesFrom(blocks: string[]): SseMessage[] {
  const messages: SseMessage[] = [];
  for (const block of blocks) {
    const message = parseBlock(block);
    if (message !== null) {
      messages.push(message);
    }
  }
  return messages;
}

function parseBlock(block: string): SseMessage | null {
  const lines = block.split('\n');
  let id: string | null = null;
  let eventName = 'message';
  const dataLines: string[] = [];
  let hasField = false;
  for (const line of lines) {
    const field = readField(line);
    if (field === null) {
      continue;
    }
    hasField = true;
    if (field.name === 'id') {
      id = field.value;
    }
    if (field.name === 'event') {
      eventName = field.value;
    }
    if (field.name === 'data') {
      dataLines.push(field.value);
    }
  }
  if (!hasField) {
    return null;
  }
  return { id, eventName, data: dataLines.join('\n') };
}

function readField(line: string): { name: string; value: string } | null {
  if (line.length === 0 || line.startsWith(':')) {
    return null;
  }
  const colonAt = line.indexOf(':');
  if (colonAt === -1) {
    return null;
  }
  const name = line.slice(0, colonAt);
  let value = line.slice(colonAt + 1);
  if (value.startsWith(' ')) {
    value = value.slice(1);
  }
  return { name, value };
}
