import { ApiErrorSchema, LiveStatusResponseSchema, type LiveStatusResponse } from '@console/shared';

export type LiveStatus = LiveStatusResponse;

export type LiveStatusResult = { ok: true; status: LiveStatus } | { ok: false };

export type OpenLiveResult =
  | { ok: true; status: LiveStatus }
  | { ok: false; reason: 'passcode_incorrect' | 'failed' }
  | { ok: false; reason: 'rate_limited'; retryAfterSeconds: number };

export type LiveClient = {
  readStatus: () => Promise<LiveStatusResult>;
  open: (passcode: string) => Promise<OpenLiveResult>;
  close: () => Promise<LiveStatusResult>;
};

// The session cookie is HttpOnly: the page never sees the token, the browser just sends it.
export const liveClient: LiveClient = {
  readStatus: () => requestStatus('/api/live', 'GET'),
  open: openLive,
  close: () => requestStatus('/api/live/session', 'DELETE'),
};

async function requestStatus(url: string, method: 'GET' | 'DELETE'): Promise<LiveStatusResult> {
  try {
    const response = await fetch(url, { method, cache: 'no-store' });
    const result = await readStatusResponse(response);
    return result.ok ? result : { ok: false };
  } catch {
    return { ok: false };
  }
}

async function openLive(passcode: string): Promise<OpenLiveResult> {
  try {
    const response = await fetch('/api/live/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    if (response.status === 200) {
      return await readStatusResponse(response);
    }
    return await readOpenFailure(response);
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

async function readOpenFailure(response: Response): Promise<OpenLiveResult> {
  const payload: unknown = await response.json();
  const parsed = ApiErrorSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'failed' };
  }
  if (parsed.data.error === 'rate_limited') {
    return { ok: false, reason: 'rate_limited', retryAfterSeconds: parsed.data.retryAfterSeconds };
  }
  if (parsed.data.error === 'passcode_incorrect') {
    return { ok: false, reason: 'passcode_incorrect' };
  }
  return { ok: false, reason: 'failed' };
}

async function readStatusResponse(
  response: Response,
): Promise<{ ok: true; status: LiveStatus } | { ok: false; reason: 'failed' }> {
  if (response.status !== 200) {
    return { ok: false, reason: 'failed' };
  }
  const payload: unknown = await response.json();
  const parsed = LiveStatusResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'failed' };
  }
  return { ok: true, status: parsed.data };
}
