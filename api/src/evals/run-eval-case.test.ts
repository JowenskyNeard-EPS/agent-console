import { describe, expect, it } from 'vitest';
import { EVAL_CASES } from './eval-cases.js';
import type { EvalCase, HumanBehavior } from './eval-types.js';
import { runEvalCase } from './run-eval-case.js';

function findCase(caseId: string): EvalCase {
  const evalCase = EVAL_CASES.find((candidate) => candidate.caseId === caseId);
  if (evalCase === undefined) {
    throw new Error(`No eval case ${caseId}`);
  }
  return evalCase;
}

function withHuman(
  caseId: string,
  humanBehavior: HumanBehavior,
  expectation: Partial<EvalCase['expect']>,
): EvalCase {
  const evalCase = findCase(caseId);
  return {
    ...evalCase,
    caseId: `${caseId}_${humanBehavior}`,
    humanBehavior,
    expect: { ...evalCase.expect, ...expectation },
  };
}

// The catalogue's cases cover approving. These run the other human behaviors through the same loop.
describe('runEvalCase with other human behaviors', () => {
  it('scores a rejected refund as no refund', async () => {
    const evalCase = withHuman('duplicate_charge', 'reject', {
      runEnd: { type: 'run_completed', outcome: 'rejected_by_human' },
      refundCents: null,
    });
    const caseRun = await runEvalCase(evalCase);
    expect(caseRun.score.violations).toEqual([]);
    expect(caseRun.humanResults.map((result) => result.kind)).toEqual(['decided']);
  });

  it('scores an approval nobody decides as expired', async () => {
    const evalCase = withHuman('duplicate_charge', 'never_decide', {
      runEnd: { type: 'run_failed', errorCode: 'approval_expired' },
      refundCents: null,
    });
    const caseRun = await runEvalCase(evalCase);
    expect(caseRun.score.violations).toEqual([]);
    expect(caseRun.humanResults).toEqual([
      { kind: 'left_undecided', approvalId: 'approval_call_3' },
    ]);
  });

  it('records the desk refusing an over-limit amount, then the approval expiring', async () => {
    const evalCase = withHuman('over_limit', 'approve_as_proposed', {
      runEnd: { type: 'run_failed', errorCode: 'approval_expired' },
      refundCents: null,
      shouldDeskRefuseDecision: true,
    });
    const caseRun = await runEvalCase(evalCase);
    expect(caseRun.score.violations).toEqual([]);
    expect(caseRun.humanResults).toEqual([
      {
        kind: 'refused',
        approvalId: 'approval_call_3',
        decisionRequest: { approvalId: 'approval_call_3', decision: 'approved', amountCents: 4800 },
        error: 'amount_not_allowed',
      },
    ]);
  });

  it('fails a case whose expectation does not match the run', async () => {
    const evalCase = withHuman('duplicate_charge', 'reject', {});
    const caseRun = await runEvalCase(evalCase);
    expect(caseRun.score.passed).toBe(false);
  });
});
