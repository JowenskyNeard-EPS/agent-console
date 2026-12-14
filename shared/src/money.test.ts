import { describe, expect, it } from 'vitest';
import { formatCents } from './money.js';

describe('formatCents', () => {
  it('formats integer cents as USD with two decimals and grouping', () => {
    expect(formatCents(4800)).toBe('$48.00');
    expect(formatCents(12000)).toBe('$120.00');
    expect(formatCents(2500)).toBe('$25.00');
    expect(formatCents(3000)).toBe('$30.00');
    expect(formatCents(1)).toBe('$0.01');
    expect(formatCents(10)).toBe('$0.10');
    expect(formatCents(0)).toBe('$0.00');
    expect(formatCents(123456)).toBe('$1,234.56');
    expect(formatCents(100000)).toBe('$1,000.00');
    expect(formatCents(-4800)).toBe('-$48.00');
  });
});
