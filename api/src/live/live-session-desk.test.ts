import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLiveSessionDesk, type LiveSessionDesk } from './live-session-desk.js';

const WINDOW_MS = 15 * 60_000;

describe('live session desk', () => {
  let nowMs: number;
  let endedCount: number;
  let desk: LiveSessionDesk;

  beforeEach(() => {
    vi.useFakeTimers();
    nowMs = 5_000_000;
    endedCount = 0;
    desk = createLiveSessionDesk({
      windowMs: WINDOW_MS,
      now: () => nowMs,
      onSessionEnd: () => {
        endedCount += 1;
      },
    });
  });

  afterEach(() => {
    desk.shutdown();
    vi.useRealTimers();
  });

  it('is closed until a session opens, and then only for its token', () => {
    expect(desk.hasOpenSession(undefined)).toBe(false);
    const opened = desk.open();

    expect(opened.closesInSeconds).toBe(900);
    expect(desk.hasOpenSession(opened.token)).toBe(true);
    expect(desk.hasOpenSession(`${opened.token}x`)).toBe(false);
    expect(desk.hasOpenSession('')).toBe(false);
    expect(desk.secondsLeft(opened.token)).toBe(900);
    expect(desk.secondsLeft('someone-else')).toBeUndefined();
  });

  it('makes a long random token each time', () => {
    const first = desk.open().token;
    const second = desk.open().token;

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
  });

  it('ends the window on its timer and calls onSessionEnd once', () => {
    const opened = desk.open();
    nowMs += WINDOW_MS - 1000;
    vi.advanceTimersByTime(WINDOW_MS - 1000);
    expect(desk.secondsLeft(opened.token)).toBe(1);
    expect(endedCount).toBe(0);

    nowMs += 1000;
    vi.advanceTimersByTime(1000);

    expect(endedCount).toBe(1);
    expect(desk.hasOpenSession(opened.token)).toBe(false);
    expect(endedCount).toBe(1);
  });

  it('ends the window by the clock even if the timer has not fired yet', () => {
    const opened = desk.open();
    nowMs += WINDOW_MS;

    expect(desk.hasOpenSession(opened.token)).toBe(false);
    expect(endedCount).toBe(1);
    vi.advanceTimersByTime(WINDOW_MS);
    expect(endedCount).toBe(1);
  });

  it('replaces an earlier session without ending it as a close', () => {
    const first = desk.open();
    nowMs += 60_000;
    const second = desk.open();

    expect(desk.hasOpenSession(first.token)).toBe(false);
    expect(desk.hasOpenSession(second.token)).toBe(true);
    expect(desk.secondsLeft(second.token)).toBe(900);
    expect(endedCount).toBe(0);
  });

  it('closes only for the token that holds the window', () => {
    const opened = desk.open();
    desk.close('someone-else');
    desk.close(undefined);
    expect(desk.hasOpenSession(opened.token)).toBe(true);

    desk.close(opened.token);

    expect(desk.hasOpenSession(opened.token)).toBe(false);
    expect(endedCount).toBe(1);
  });
});
