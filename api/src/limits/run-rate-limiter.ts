const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
export const DEFAULT_MAX_TRACKED_VISITORS = 10_000;

export type RunRateLimiterOptions = {
  runsPerMinute: number;
  runsPerHour: number;
  now: () => number;
  maxTrackedVisitors?: number;
};

export type RateLimitResult =
  { ok: true; release: () => void } | { ok: false; retryAfterSeconds: number };

export type RunRateLimiter = {
  // A start is counted as soon as it is allowed. Call release if the start is then rejected.
  tryAcquire(visitor: string): RateLimitResult;
  trackedVisitorCount(): number;
};

type LimiterContext = {
  options: RunRateLimiterOptions;
  maxTrackedVisitors: number;
  // Start times per visitor, oldest first. The map's order is least recently seen first.
  startsByVisitor: Map<string, number[]>;
};

// A sliding window over the last minute and the last hour. Addresses stay in memory only.
export function createRunRateLimiter(options: RunRateLimiterOptions): RunRateLimiter {
  const context: LimiterContext = {
    options,
    maxTrackedVisitors: options.maxTrackedVisitors ?? DEFAULT_MAX_TRACKED_VISITORS,
    startsByVisitor: new Map(),
  };
  return {
    tryAcquire(visitor: string): RateLimitResult {
      return tryAcquireStart(context, visitor);
    },
    trackedVisitorCount(): number {
      return context.startsByVisitor.size;
    },
  };
}

function tryAcquireStart(context: LimiterContext, visitor: string): RateLimitResult {
  const nowMs = context.options.now();
  removeExpiredVisitors(context.startsByVisitor, nowMs);
  const starts = takeRecentStarts(context.startsByVisitor, visitor, nowMs);
  const waitMs = readWaitMs(context.options, starts, nowMs);
  if (waitMs > 0) {
    if (starts.length > 0) {
      context.startsByVisitor.set(visitor, starts);
    }
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
  }
  starts.push(nowMs);
  context.startsByVisitor.set(visitor, starts);
  evictOldestVisitors(context);
  return { ok: true, release: createRelease(context.startsByVisitor, visitor, nowMs) };
}

// Removing and re-adding the entry moves the visitor to the most recently seen end.
function takeRecentStarts(
  startsByVisitor: Map<string, number[]>,
  visitor: string,
  nowMs: number,
): number[] {
  const storedStarts = startsByVisitor.get(visitor) ?? [];
  startsByVisitor.delete(visitor);
  return storedStarts.filter((startMs) => nowMs - startMs < HOUR_MS);
}

function readWaitMs(options: RunRateLimiterOptions, starts: number[], nowMs: number): number {
  const startsInLastMinute = starts.filter((startMs) => nowMs - startMs < MINUTE_MS);
  const minuteWaitMs = readWindowWaitMs(startsInLastMinute, options.runsPerMinute, {
    nowMs,
    windowMs: MINUTE_MS,
  });
  const hourWaitMs = readWindowWaitMs(starts, options.runsPerHour, { nowMs, windowMs: HOUR_MS });
  return Math.max(minuteWaitMs, hourWaitMs);
}

// When the window is full, a slot frees up once the start that filled the limit leaves it.
function readWindowWaitMs(
  startsInWindow: number[],
  limit: number,
  timing: { nowMs: number; windowMs: number },
): number {
  if (startsInWindow.length < limit) {
    return 0;
  }
  const limitingStartMs = startsInWindow[startsInWindow.length - limit];
  if (limitingStartMs === undefined) {
    return 0;
  }
  return limitingStartMs + timing.windowMs - timing.nowMs;
}

function createRelease(
  startsByVisitor: Map<string, number[]>,
  visitor: string,
  startMs: number,
): () => void {
  let isReleased = false;
  return () => {
    if (isReleased) {
      return;
    }
    isReleased = true;
    const starts = startsByVisitor.get(visitor);
    if (starts === undefined) {
      return;
    }
    const startIndex = starts.lastIndexOf(startMs);
    if (startIndex !== -1) {
      starts.splice(startIndex, 1);
    }
    if (starts.length === 0) {
      startsByVisitor.delete(visitor);
    }
  };
}

// Walks from the least recently seen end and stops at the first visitor still in the window.
function removeExpiredVisitors(startsByVisitor: Map<string, number[]>, nowMs: number): void {
  for (const [visitor, starts] of startsByVisitor) {
    const newestStartMs = starts[starts.length - 1];
    if (newestStartMs !== undefined && nowMs - newestStartMs < HOUR_MS) {
      return;
    }
    startsByVisitor.delete(visitor);
  }
}

function evictOldestVisitors(context: LimiterContext): void {
  for (const visitor of context.startsByVisitor.keys()) {
    if (context.startsByVisitor.size <= context.maxTrackedVisitors) {
      return;
    }
    context.startsByVisitor.delete(visitor);
  }
}
