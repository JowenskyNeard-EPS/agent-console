import { describe, expect, it } from 'vitest';
import { shouldAnimateArrival } from './row-enter.js';

describe('shouldAnimateArrival', () => {
  it('stays still before the page has painted', () => {
    expect(shouldAnimateArrival(false, new Date().toISOString())).toBe(false);
  });

  it('stays still for a row stored before the page opened', () => {
    expect(shouldAnimateArrival(true, '2026-12-14T12:00:00.000Z')).toBe(false);
  });

  it('animates a row that arrives after the page opened', () => {
    expect(shouldAnimateArrival(true, new Date(Date.now() + 1000).toISOString())).toBe(true);
  });
});
