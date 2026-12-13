import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchHealth } from './health.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchHealth', () => {
  it('parses a valid payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))),
    );

    const result = await fetchHealth();
    expect(result.status).toBe('ok');
  });

  it('throws on an invalid payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(new Response(JSON.stringify({ status: 'down' }), { status: 200 })),
      ),
    );

    await expect(fetchHealth()).rejects.toThrow();
  });
});
