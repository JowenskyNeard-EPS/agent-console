import { describe, expect, it } from 'vitest';
import { readVisitorKey } from './visitor-key.js';

describe('visitor key', () => {
  it('uses an IPv4 address as it is', () => {
    expect(readVisitorKey('203.0.113.5')).toBe('203.0.113.5');
    expect(readVisitorKey('203.0.113.6')).toBe('203.0.113.6');
  });

  it('groups IPv6 addresses by their first 64 bits', () => {
    const first = readVisitorKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd');
    expect(first).toBe('2001:db8:1:2::/64');
    expect(readVisitorKey('2001:db8:1:2::1')).toBe(first);
    expect(readVisitorKey('2001:0DB8:0001:0002:ffff:0:0:9')).toBe(first);
    expect(readVisitorKey('2001:db8:1:3::1')).not.toBe(first);
  });

  it('expands short forms before taking the prefix', () => {
    expect(readVisitorKey('::1')).toBe('0:0:0:0::/64');
    expect(readVisitorKey('2001:db8::5')).toBe('2001:db8:0:0::/64');
    expect(readVisitorKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
    expect(readVisitorKey('64:ff9b::203.0.113.5')).toBe('64:ff9b:0:0::/64');
  });

  it('treats an IPv4-mapped IPv6 address as the IPv4 address', () => {
    expect(readVisitorKey('::ffff:203.0.113.5')).toBe('203.0.113.5');
  });

  it('leaves anything that is not an IP address unchanged', () => {
    expect(readVisitorKey('not-an-address')).toBe('not-an-address');
  });
});
