import { describe, expect, it } from 'vitest';
import { createStoredRunWatch } from './stored-run-watch.js';

describe('stored run watch', () => {
  it('warns once when stored runs reach 90% of the cap', () => {
    const warnings: { storedRunCount: number; maxStoredRuns: number }[] = [];
    const watch = createStoredRunWatch({
      maxStoredRuns: 100,
      warn: (details) => {
        warnings.push(details);
      },
    });
    watch.observe(89);
    expect(warnings).toEqual([]);
    watch.observe(90);
    watch.observe(95);
    watch.observe(100);
    expect(warnings).toEqual([{ storedRunCount: 90, maxStoredRuns: 100 }]);
  });

  it('never warns when the cap is 0', () => {
    const warnings: unknown[] = [];
    const watch = createStoredRunWatch({
      maxStoredRuns: 0,
      warn: (details) => {
        warnings.push(details);
      },
    });
    watch.observe(0);
    watch.observe(5);
    expect(warnings).toEqual([]);
  });
});
