import { describe, expect, it } from 'vitest';
import { createVisitorRunTracker } from './visitor-run-tracker.js';

function createActiveRuns(): {
  activeRunIds: Set<string>;
  isRunActive: (runId: string) => boolean;
} {
  const activeRunIds = new Set<string>();
  return { activeRunIds, isRunActive: (runId: string) => activeRunIds.has(runId) };
}

describe('visitor run tracker', () => {
  it('allows up to the cap per visitor and frees a slot when a run ends', () => {
    const runs = createActiveRuns();
    const tracker = createVisitorRunTracker({ maxActiveRunsPerVisitor: 2, ...runs });
    runs.activeRunIds.add('run_1');
    tracker.tryReserve('visitor-a')?.confirm('run_1');
    runs.activeRunIds.add('run_2');
    tracker.tryReserve('visitor-a')?.confirm('run_2');
    expect(tracker.tryReserve('visitor-a')).toBeUndefined();
    expect(tracker.tryReserve('visitor-b')).toBeDefined();

    runs.activeRunIds.delete('run_1');
    expect(tracker.tryReserve('visitor-a')).toBeDefined();
  });

  it('counts a start that is still pending, and frees it on cancel', () => {
    const runs = createActiveRuns();
    const tracker = createVisitorRunTracker({ maxActiveRunsPerVisitor: 1, ...runs });
    const pending = tracker.tryReserve('visitor-a');
    expect(pending).toBeDefined();
    expect(tracker.tryReserve('visitor-a')).toBeUndefined();
    pending?.cancel();
    pending?.cancel();
    expect(tracker.tryReserve('visitor-a')).toBeDefined();
  });

  it('does not keep a run that already finished when the start is confirmed', () => {
    const runs = createActiveRuns();
    const tracker = createVisitorRunTracker({ maxActiveRunsPerVisitor: 1, ...runs });
    tracker.tryReserve('visitor-a')?.confirm('run_done');
    expect(tracker.trackedVisitorCount()).toBe(0);
    expect(tracker.tryReserve('visitor-a')).toBeDefined();
  });

  it('forgets visitors once their runs end, so memory stays bounded', () => {
    const runs = createActiveRuns();
    const tracker = createVisitorRunTracker({ maxActiveRunsPerVisitor: 1, ...runs });
    for (let index = 0; index < 500; index += 1) {
      runs.activeRunIds.add(`run_${index}`);
      tracker.tryReserve(`visitor-${index}`)?.confirm(`run_${index}`);
    }
    expect(tracker.trackedVisitorCount()).toBe(500);
    runs.activeRunIds.clear();
    expect(tracker.trackedVisitorCount()).toBe(0);
  });
});
