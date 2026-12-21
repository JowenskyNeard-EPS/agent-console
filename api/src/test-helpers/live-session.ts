import type { FastifyInstance, LightMyRequestResponse } from 'fastify';

// Looks like a real passcode on purpose: tests check it never shows up anywhere.
export const SECRET_TEST_PASSCODE = 'PASSCODE-never-print-this-7f3a9c';

// Opens the live window and returns the Cookie header value for later requests.
export async function openLiveSession(
  app: FastifyInstance,
  passcode = SECRET_TEST_PASSCODE,
): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/live/session',
    payload: { passcode },
  });
  if (response.statusCode !== 200) {
    throw new Error(`Opening the live session answered ${response.statusCode}`);
  }
  return readSessionCookie(response);
}

export function readSessionCookie(response: LightMyRequestResponse): string {
  const setCookie = response.headers['set-cookie'];
  const header = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (header === undefined) {
    throw new Error('No Set-Cookie header');
  }
  const pair = header.split(';')[0];
  if (pair === undefined) {
    throw new Error('Empty Set-Cookie header');
  }
  return pair;
}
