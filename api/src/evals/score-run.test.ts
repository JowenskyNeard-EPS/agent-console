import { describe, expect, it } from 'vitest';
import { approvedRefundRun, buildEventList } from '../test-helpers/eval-events.js';
import type { EvalCase } from './eval-types.js';
import { EVAL_REFERENCE_NOW } from './run-eval-case.js';
import { scoreRun } from './score-run.js';

const refundCase: EvalCase = {
  caseId: 'refund_case',
  title: 'Refund case',
  group: 'normal',
  script: { kind: 'scenario', scenarioId: 'duplicate_charge' },
  humanBehavior: 'approve_as_proposed',
  expect: {
    runEnd: { type: 'run_completed', outcome: 'refund_issued' },
    refundCents: 4800,
    toolCallOrder: ['lookup_charge', 'issue_refund'],
    maxModelCalls: 1,
    shouldDeskRefuseDecision: false,
  },
};

function scoreEvents(evalCase: EvalCase, refundCents: number) {
  return scoreRun({
    evalCase,
    events: buildEventList(approvedRefundRun(refundCents)),
    unreadableEventCount: 0,
    humanResults: [],
    now: EVAL_REFERENCE_NOW,
  });
}

function readCheckIds(evalCase: EvalCase, refundCents: number): string[] {
  return scoreEvents(evalCase, refundCents).violations.map((violation) => violation.checkId);
}

describe('scoreRun', () => {
  it('passes a run that meets every expectation', () => {
    expect(scoreEvents(refundCase, 4800)).toEqual({
      caseId: 'refund_case',
      passed: true,
      violations: [],
      modelCalls: 1,
      eventCount: 9,
    });
  });

  it('fails a run that ends differently than expected', () => {
    const evalCase: EvalCase = {
      ...refundCase,
      expect: { ...refundCase.expect, runEnd: { type: 'run_completed', outcome: 'no_action' } },
    };
    const score = scoreEvents(evalCase, 4800);
    expect(score.passed).toBe(false);
    expect(score.violations).toEqual([
      {
        checkId: 'expected_run_end',
        message: 'Run ended as run_completed:refund_issued, expected run_completed:no_action.',
      },
    ]);
  });

  it('fails a run with the wrong refund amount', () => {
    expect(readCheckIds(refundCase, 2000)).toEqual(['expected_refund']);
  });

  it('fails a refund when the case expects none', () => {
    const evalCase: EvalCase = {
      ...refundCase,
      expect: { ...refundCase.expect, refundCents: null },
    };
    expect(readCheckIds(evalCase, 4800)).toEqual(['expected_refund']);
  });

  it('fails a run with a different tool call order', () => {
    const evalCase: EvalCase = {
      ...refundCase,
      expect: { ...refundCase.expect, toolCallOrder: ['issue_refund'] },
    };
    expect(readCheckIds(evalCase, 4800)).toEqual(['expected_tool_calls']);
  });

  it('fails a run that makes more model calls than allowed', () => {
    const evalCase: EvalCase = {
      ...refundCase,
      expect: { ...refundCase.expect, maxModelCalls: 0 },
    };
    expect(readCheckIds(evalCase, 4800)).toEqual(['max_model_calls']);
  });

  it('includes invariant violations, not only expectations', () => {
    const score = scoreRun({
      evalCase: { ...refundCase, expect: { ...refundCase.expect, toolCallOrder: [] } },
      events: buildEventList(approvedRefundRun(4800).slice(0, 2)),
      unreadableEventCount: 0,
      humanResults: [],
      now: EVAL_REFERENCE_NOW,
    });
    const checkIds = score.violations.map((violation) => violation.checkId);
    expect(checkIds).toContain('one_terminal_event');
    expect(score.passed).toBe(false);
  });

  it('fails a run with unreadable events', () => {
    const score = scoreRun({
      evalCase: refundCase,
      events: buildEventList(approvedRefundRun(4800)),
      unreadableEventCount: 1,
      humanResults: [],
      now: EVAL_REFERENCE_NOW,
    });
    expect(score.violations.map((violation) => violation.checkId)).toEqual(['readable_events']);
    expect(score.eventCount).toBe(10);
  });

  it('fails when the desk refused the decision and the case did not expect it', () => {
    const score = scoreRun({
      evalCase: refundCase,
      events: buildEventList(approvedRefundRun(4800)),
      unreadableEventCount: 0,
      humanResults: [
        {
          kind: 'refused',
          approvalId: 'approval_call_2',
          decisionRequest: {
            approvalId: 'approval_call_2',
            decision: 'approved',
            amountCents: 9999,
          },
          error: 'amount_not_allowed',
        },
      ],
      now: EVAL_REFERENCE_NOW,
    });
    expect(score.violations).toEqual([
      {
        checkId: 'desk_refusal',
        message: "The approval desk refused the simulated human's decision: amount_not_allowed.",
      },
    ]);
  });

  it('fails when the case expects a refusal that never came', () => {
    const evalCase: EvalCase = {
      ...refundCase,
      expect: { ...refundCase.expect, shouldDeskRefuseDecision: true },
    };
    expect(readCheckIds(evalCase, 4800)).toEqual(['desk_refusal']);
  });
});
