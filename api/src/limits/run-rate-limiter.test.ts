import { describe, expect, it } from 'vitest';
import { createRunRateLimiter, type RateLimitResult } from './run-rate-limiter.js';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

type FakeClock = {
  now: () => number;
  advance: (durationMs: number) => void;
};

function createFakeClock(): FakeClock {
  let nowMs = 1_000_000;
  return {
    now: () => nowMs,
    advance: (durationMs: number) => {
      nowMs += durationMs;
    },
  };
}

function expectAllowed(result: RateLimitResult): () => void {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error('expected the start to be allowed');
  }
  return result.release;
}

function expectRetryAfter(result: RateLimitResult): number {
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('expected the start to be limited');
  }
  return result.retryAfterSeconds;
}

describe('run rate limiter', () => {
  it('allows the per-minute limit, then answers with the seconds until a slot frees', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 3, runsPerHour: 100, now: clock.now });
    expectAllowed(limiter.tryAcquire('visitor-a'));
    clock.advance(10 * SECOND_MS);
    expectAllowed(limiter.tryAcquire('visitor-a'));
    expectAllowed(limiter.tryAcquire('visitor-a'));

    expect(expectRetryAfter(limiter.tryAcquire('visitor-a'))).toBe(50);
    clock.advance(49_500);
    expect(expectRetryAfter(limiter.tryAcquire('visitor-a'))).toBe(1);
  });

  it('frees a slot once the oldest start leaves the minute window', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 2, runsPerHour: 100, now: clock.now });
    expectAllowed(limiter.tryAcquire('visitor-a'));
    expectAllowed(limiter.tryAcquire('visitor-a'));
    clock.advance(MINUTE_MS - 1);
    expectRetryAfter(limiter.tryAcquire('visitor-a'));
    clock.advance(1);
    expectAllowed(limiter.tryAcquire('visitor-a'));
  });

  it('applies the per-hour limit across minutes', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 2, runsPerHour: 4, now: clock.now });
    for (let minute = 0; minute < 2; minute += 1) {
      expectAllowed(limiter.tryAcquire('visitor-a'));
      expectAllowed(limiter.tryAcquire('visitor-a'));
      clock.advance(MINUTE_MS);
    }
    expect(expectRetryAfter(limiter.tryAcquire('visitor-a'))).toBe(58 * 60);
    clock.advance(HOUR_MS - 2 * MINUTE_MS);
    expectAllowed(limiter.tryAcquire('visitor-a'));
  });

  it('never answers less than one second', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 1, runsPerHour: 100, now: clock.now });
    expectAllowed(limiter.tryAcquire('visitor-a'));
    clock.advance(MINUTE_MS - 1);
    expect(expectRetryAfter(limiter.tryAcquire('visitor-a'))).toBe(1);
  });

  it('does not count a rejected attempt or a released start', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 2, runsPerHour: 100, now: clock.now });
    expectAllowed(limiter.tryAcquire('visitor-a'));
    const release = expectAllowed(limiter.tryAcquire('visitor-a'));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expectRetryAfter(limiter.tryAcquire('visitor-a'));
    }
    release();
    release();
    expectAllowed(limiter.tryAcquire('visitor-a'));
    expectRetryAfter(limiter.tryAcquire('visitor-a'));
  });

  it('keeps visitors apart', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 1, runsPerHour: 100, now: clock.now });
    expectAllowed(limiter.tryAcquire('visitor-a'));
    expectRetryAfter(limiter.tryAcquire('visitor-a'));
    expectAllowed(limiter.tryAcquire('visitor-b'));
  });

  it('forgets visitors whose starts are all older than an hour', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({ runsPerMinute: 5, runsPerHour: 100, now: clock.now });
    for (let index = 0; index < 50; index += 1) {
      expectAllowed(limiter.tryAcquire(`visitor-${index}`));
    }
    expect(limiter.trackedVisitorCount()).toBe(50);
    clock.advance(HOUR_MS);
    expectAllowed(limiter.tryAcquire('visitor-new'));
    expect(limiter.trackedVisitorCount()).toBe(1);
  });

  it('caps the number of tracked visitors by evicting the least recently seen', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({
      runsPerMinute: 1,
      runsPerHour: 100,
      now: clock.now,
      maxTrackedVisitors: 3,
    });
    expectAllowed(limiter.tryAcquire('visitor-1'));
    expectAllowed(limiter.tryAcquire('visitor-2'));
    expectAllowed(limiter.tryAcquire('visitor-3'));
    expectRetryAfter(limiter.tryAcquire('visitor-1'));
    for (let index = 4; index < 1000; index += 1) {
      expectAllowed(limiter.tryAcquire(`visitor-${index}`));
      expect(limiter.trackedVisitorCount()).toBeLessThanOrEqual(3);
    }
    expect(limiter.trackedVisitorCount()).toBe(3);
  });

  it('releases nothing for a visitor whose entry is gone', () => {
    const clock = createFakeClock();
    const limiter = createRunRateLimiter({
      runsPerMinute: 1,
      runsPerHour: 100,
      now: clock.now,
      maxTrackedVisitors: 1,
    });
    const release = expectAllowed(limiter.tryAcquire('visitor-1'));
    expectAllowed(limiter.tryAcquire('visitor-2'));
    release();
    expect(limiter.trackedVisitorCount()).toBe(1);
    expectRetryAfter(limiter.tryAcquire('visitor-2'));
  });
});
