import type { RunRateLimiter } from './run-rate-limiter.js';
import type { VisitorRunTracker } from './visitor-run-tracker.js';

export type StartLimits = {
  rateLimiter: RunRateLimiter;
  visitorRuns: VisitorRunTracker;
};

export type StartSlot = {
  confirm(runId: string): void;
  cancel(): void;
};

export type StartSlotResult =
  | { ok: true; slot: StartSlot }
  | { ok: false; error: 'rate_limited'; retryAfterSeconds: number }
  | { ok: false; error: 'visitor_busy' };

// The rate limit is checked before the per-visitor active cap. A start rejected by either
// check, or cancelled later, does not count against the rate limit.
export function acquireStartSlot(limits: StartLimits, visitor: string): StartSlotResult {
  const rate = limits.rateLimiter.tryAcquire(visitor);
  if (!rate.ok) {
    return { ok: false, error: 'rate_limited', retryAfterSeconds: rate.retryAfterSeconds };
  }
  const reservation = limits.visitorRuns.tryReserve(visitor);
  if (reservation === undefined) {
    rate.release();
    return { ok: false, error: 'visitor_busy' };
  }
  return {
    ok: true,
    slot: {
      confirm(runId: string): void {
        reservation.confirm(runId);
      },
      cancel(): void {
        reservation.cancel();
        rate.release();
      },
    },
  };
}
