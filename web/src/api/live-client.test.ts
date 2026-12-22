import { afterEach, describe, expect, it, vi } from 'vitest';
import { liveClient } from './live-client.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

function answer(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );
}

describe('live client', () => {
  it('reads the status', async () => {
    answer(200, { status: 'open', closesInSeconds: 30 });

    await expect(liveClient.readStatus()).resolves.toEqual({
      ok: true,
      status: { status: 'open', closesInSeconds: 30 },
    });
  });

  it('sends only the passcode and reads each answer', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: 'passcode_incorrect' }), { status: 401 }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(liveClient.open('guess')).resolves.toEqual({
      ok: false,
      reason: 'passcode_incorrect',
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/live/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode: 'guess' }),
    });

    answer(429, { error: 'rate_limited', retryAfterSeconds: 20 });
    await expect(liveClient.open('guess')).resolves.toEqual({
      ok: false,
      reason: 'rate_limited',
      retryAfterSeconds: 20,
    });

    answer(500, { error: 'internal_error' });
    await expect(liveClient.open('guess')).resolves.toEqual({ ok: false, reason: 'failed' });

    answer(200, { status: 'open', closesInSeconds: 900 });
    await expect(liveClient.open('right')).resolves.toEqual({
      ok: true,
      status: { status: 'open', closesInSeconds: 900 },
    });
  });

  it('closes with DELETE and fails softly when the network is down', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ status: 'closed' }), { status: 200 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(liveClient.close()).resolves.toEqual({ ok: true, status: { status: 'closed' } });
    expect(fetchMock).toHaveBeenCalledWith('/api/live/session', {
      method: 'DELETE',
      cache: 'no-store',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    await expect(liveClient.readStatus()).resolves.toEqual({ ok: false });
  });
});
