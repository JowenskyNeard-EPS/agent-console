const COOKIE_NAME = 'live_session';
// Sent only to the API, never readable by page scripts, only over HTTPS, never from other sites.
const COOKIE_ATTRIBUTES = 'Path=/api; HttpOnly; Secure; SameSite=Strict';

export function readSessionToken(cookieHeader: string | string[] | undefined): string | undefined {
  if (typeof cookieHeader !== 'string') {
    return undefined;
  }
  const prefix = `${COOKIE_NAME}=`;
  for (const part of cookieHeader.split(';')) {
    const cookie = part.trim();
    if (cookie.startsWith(prefix)) {
      return cookie.slice(prefix.length);
    }
  }
  return undefined;
}

export function buildSessionCookie(token: string, maxAgeSeconds: number): string {
  return `${COOKIE_NAME}=${token}; Max-Age=${maxAgeSeconds}; ${COOKIE_ATTRIBUTES}`;
}

export function buildClearedSessionCookie(): string {
  return `${COOKIE_NAME}=; Max-Age=0; ${COOKIE_ATTRIBUTES}`;
}
