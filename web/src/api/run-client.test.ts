import type { NewEvent } from '@console/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRunClient, decideApproval, startRun } from './run-client.js';
import { storedEvent } from '../state/sample-events.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('run client', () => {
  it('parses a start response and rejects an invalid body', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ runId: 'run_9' }), { status: 201 })),
      ),
    );
    await expect(startRun('duplicate_charge', null)).resolves.toEqual({
      ok: true,
      runId: 'run_9',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ id: 'nope' }), { status: 201 }))),
    );
    await expect(startRun('duplicate_charge', 'run_1')).resolves.toEqual({
      ok: false,
      reason: 'failed',
    });
  });

  it('tells live_busy apart from other 429 answers on start', async () => {
    const expectations: [string, string][] = [
      ['live_busy', 'live_busy'],
      ['visitor_busy', 'visitor_busy'],
      ['demo_busy', 'busy'],
    ];
    for (const [error, reason] of expectations) {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error }), { status: 429 }))),
      );
      await expect(startRun('duplicate_charge', null)).resolves.toEqual({ ok: false, reason });
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('not json', { status: 429 }))),
    );
    await expect(startRun('duplicate_charge', null)).resolves.toEqual({
      ok: false,
      reason: 'busy',
    });
  });

  it('reads the wait from a rate_limited answer and does not retry', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'rate_limited', retryAfterSeconds: 42 }), {
          status: 429,
          headers: { 'Retry-After': '42' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(startRun('duplicate_charge', null)).resolves.toEqual({
      ok: false,
      reason: 'rate_limited',
      retryAfterSeconds: 42,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 })),
      ),
    );
    await expect(startRun('duplicate_charge', null)).resolves.toEqual({
      ok: false,
      reason: 'busy',
    });
  });

  it('posts a decision and maps the approval route statuses', async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(
        new Response(JSON.stringify({ runId: 'run_1', approvalId: 'approval_1' }), {
          status: 202,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const decision = { approvalId: 'approval_1', decision: 'approved' as const, amountCents: 3000 };
    await expect(decideApproval('run_1', decision)).resolves.toEqual({ ok: true });
    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall?.[0]).toBe('/api/runs/run_1/approval');
    expect(firstCall?.[1]).toMatchObject({ method: 'POST', body: JSON.stringify(decision) });

    const expectations: [number, string][] = [
      [422, 'amount_not_allowed'],
      [409, 'not_pending'],
      [404, 'not_found'],
      [403, 'live_session_required'],
      [500, 'failed'],
    ];
    for (const [status, reason] of expectations) {
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.resolve(new Response(JSON.stringify({ error: 'x' }), { status }))),
      );
      await expect(decideApproval('run_1', decision)).resolves.toEqual({ ok: false, reason });
    }
  });

  it('treats 204 as a finished stream', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 204 }))),
    );
    const result = await streamOnce();
    expect(result.status).toBe('finished');
  });

  it('treats 404 as run not found', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ error: 'run_not_found' }), { status: 404 })),
      ),
    );
    const result = await streamOnce();
    expect(result.status).toBe('not_found');
  });

  it('reconnects with the last event id', async () => {
    const event = storedEvent(4, modelCall());
    const body = `id: 4\nevent: run_event\ndata: ${JSON.stringify(event)}\n\n: ping\n\n`;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(body, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const onReconnecting = vi.fn();
    const client = createRunClient({ pause: () => Promise.resolve() });
    const result = await client.streamRun({
      runId: 'run_1',
      afterEventId: 0,
      signal: new AbortController().signal,
      handlers: {
        onEvent: () => undefined,
        onUnreadable: () => undefined,
        onReconnecting,
      },
    });
    expect(result.status).toBe('finished');
    expect(onReconnecting).toHaveBeenCalledTimes(1);
    const secondCall: unknown = fetchMock.mock.calls[1]?.[0];
    expect(secondCall).toBe('/api/runs/run_1/events?after=4');
  });

  it('closes on stream_error without reconnecting', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response('event: stream_error\ndata: {"code":"run_ended_unexpectedly"}\n\n', {
          status: 200,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const result = await streamOnce();
    expect(result.status).toBe('stream_error');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports an unreadable payload and keeps streaming', async () => {
    const event = storedEvent(3, modelCall());
    const body = [
      'id: 2\nevent: unreadable\ndata: {"id":2}\n\n',
      `id: 3\nevent: run_event\ndata: ${JSON.stringify(event)}\n\n`,
      'id: 4\nevent: run_event\ndata: {"type":"not_an_event"}\n\n',
    ].join('');
    const seen: string[] = [];
    const unreadable: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(body, { status: 200 }))
        .mockResolvedValueOnce(new Response(null, { status: 204 })),
    );
    const client = createRunClient({ pause: () => Promise.resolve() });
    await client.streamRun({
      runId: 'run_1',
      afterEventId: 0,
      signal: new AbortController().signal,
      handlers: {
        onEvent: (item) => {
          seen.push(item.type);
        },
        onUnreadable: (eventId) => {
          unreadable.push(eventId);
        },
        onReconnecting: () => undefined,
      },
    });
    expect(seen).toEqual(['model_call']);
    expect(unreadable).toEqual([2, 4]);
  });
});

async function streamOnce() {
  const client = createRunClient({ pause: () => Promise.resolve() });
  return client.streamRun({
    runId: 'run_1',
    afterEventId: 0,
    signal: new AbortController().signal,
    handlers: {
      onEvent: () => undefined,
      onUnreadable: () => undefined,
      onReconnecting: () => undefined,
    },
  });
}

function modelCall(): NewEvent {
  return { type: 'model_call', callId: 'call_1', step: 1, providerName: 'scripted' };
}
