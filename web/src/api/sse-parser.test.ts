import { describe, expect, it } from 'vitest';
import { createSseParser } from './sse-parser.js';

describe('sse parser', () => {
  it('joins split chunks and skips comments', () => {
    const parser = createSseParser();
    expect(parser.push('id: 2\nevent: unreadable\ndata: {"id":')).toEqual([]);
    const messages = parser.push('2}\n\n: ping\n\n');
    expect(messages).toEqual([{ id: '2', eventName: 'unreadable', data: '{"id":2}' }]);
  });

  it('reads a stream_error message', () => {
    const parser = createSseParser();
    const messages = parser.push(
      'event: stream_error\ndata: {"code":"run_ended_unexpectedly"}\n\n',
    );
    expect(messages).toEqual([
      {
        id: null,
        eventName: 'stream_error',
        data: '{"code":"run_ended_unexpectedly"}',
      },
    ]);
  });

  it('keeps an incomplete block until the blank line arrives', () => {
    const parser = createSseParser();
    expect(parser.push('id: 1\nevent: run_event\n')).toEqual([]);
    const messages = parser.push('data: {"ok":true}\n\n');
    expect(messages).toHaveLength(1);
    expect(messages[0]?.eventName).toBe('run_event');
    expect(messages[0]?.data).toBe('{"ok":true}');
  });
});
