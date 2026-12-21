import { describe, expect, it } from 'vitest';
import {
  buildClearedSessionCookie,
  buildSessionCookie,
  readSessionToken,
} from './session-cookie.js';

describe('live session cookie', () => {
  it('reads the token among other cookies', () => {
    expect(readSessionToken('theme=light; live_session=abc_123; other=1')).toBe('abc_123');
    expect(readSessionToken('live_session=abc_123')).toBe('abc_123');
  });

  it('reads nothing when the cookie is missing or the header is not one string', () => {
    expect(readSessionToken(undefined)).toBeUndefined();
    expect(readSessionToken('theme=light')).toBeUndefined();
    expect(readSessionToken('not_live_session=abc')).toBeUndefined();
    expect(readSessionToken(['live_session=abc'])).toBeUndefined();
  });

  it('builds a cookie scripts cannot read, sent only over HTTPS and only from this site', () => {
    expect(buildSessionCookie('token123', 900)).toBe(
      'live_session=token123; Max-Age=900; Path=/api; HttpOnly; Secure; SameSite=Strict',
    );
    expect(buildClearedSessionCookie()).toBe(
      'live_session=; Max-Age=0; Path=/api; HttpOnly; Secure; SameSite=Strict',
    );
  });
});
