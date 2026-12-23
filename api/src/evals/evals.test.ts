import { describe, expect, it } from 'vitest';
import { EVAL_CASES } from './eval-cases.js';
import { runEvalCase } from './run-eval-case.js';

describe('eval cases', () => {
  it('has unique case ids', () => {
    const caseIds = EVAL_CASES.map((evalCase) => evalCase.caseId);
    expect(new Set(caseIds).size).toBe(caseIds.length);
  });

  it.each(EVAL_CASES.map((evalCase) => [evalCase.caseId, evalCase] as const))(
    '%s passes every invariant and expectation',
    async (_caseId, evalCase) => {
      const caseRun = await runEvalCase(evalCase);
      expect(caseRun.score.violations).toEqual([]);
      expect(caseRun.score.passed).toBe(true);
    },
  );
});
