import { describe, expect, it } from 'vitest';
import {
  buildTrustProxy,
  serializeRequestForLog,
  withPrivateRequestLog,
} from './client-address.js';

describe('client address', () => {
  it('trusts nothing at 0 hops and never returns true', () => {
    expect(buildTrustProxy(0)).toBe(false);
    const trustOne = buildTrustProxy(1);
    expect(typeof trustOne).toBe('function');
    if (typeof trustOne !== 'function') {
      return;
    }
    expect(trustOne('10.0.0.1', 0)).toBe(true);
    expect(trustOne('10.0.0.2', 1)).toBe(false);
  });

  it('logs only the method and url of a request', () => {
    const request = {
      method: 'POST',
      url: '/api/runs',
      ip: '203.0.113.9',
      socket: { remoteAddress: '203.0.113.9', remotePort: 51234 },
    };
    expect(serializeRequestForLog(request)).toEqual({ method: 'POST', url: '/api/runs' });
  });

  it('adds the request serializer for every logger setting except off', () => {
    expect(withPrivateRequestLog(false)).toBe(false);
    expect(withPrivateRequestLog(undefined)).toBeUndefined();
    expect(withPrivateRequestLog(true)).toEqual({ serializers: { req: serializeRequestForLog } });
    expect(withPrivateRequestLog({ level: 'warn' })).toEqual({
      level: 'warn',
      serializers: { req: serializeRequestForLog },
    });
  });
});
