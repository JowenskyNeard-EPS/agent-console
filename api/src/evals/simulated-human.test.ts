import { describe, expect, it } from 'vitest';
import { createApprovalDesk, type ApprovalRequest } from '../runs/approval-desk.js';
import {
  SIMULATED_REJECTION_REASON,
  answerRequest,
  createSimulatedHuman,
} from './simulated-human.js';

const overLimitRequest: ApprovalRequest = {
  runId: 'run_human',
  approvalId: 'approval_call_3',
  proposedAmountCents: 4800,
  maxAllowedAmountCents: 3000,
};

describe('answerRequest', () => {
  it('records a refused over-limit amount and does not retry', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 1000 });
    const wait = desk.waitForDecision(overLimitRequest);
    const result = answerRequest(desk, overLimitRequest, 'approve_as_proposed');
    expect(result).toEqual({
      kind: 'refused',
      approvalId: 'approval_call_3',
      decisionRequest: { approvalId: 'approval_call_3', decision: 'approved', amountCents: 4800 },
      error: 'amount_not_allowed',
    });
    expect(desk.pendingCount()).toBe(1);
    answerRequest(desk, overLimitRequest, 'reject');
    await expect(wait).resolves.toEqual({
      kind: 'decided',
      humanDecision: { decision: 'rejected', rejectionReason: SIMULATED_REJECTION_REASON },
    });
  });

  it('approves the policy maximum', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 1000 });
    const wait = desk.waitForDecision(overLimitRequest);
    const result = answerRequest(desk, overLimitRequest, 'approve_maximum');
    expect(result.kind).toBe('decided');
    await expect(wait).resolves.toEqual({
      kind: 'decided',
      humanDecision: { decision: 'approved', finalAmountCents: 3000 },
    });
  });

  it('records a decision for an approval that is not pending', () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 1000 });
    const result = answerRequest(desk, overLimitRequest, 'approve_maximum');
    expect(result.kind).toBe('refused');
  });
});

describe('createSimulatedHuman', () => {
  it('answers through the real desk after the run starts waiting', async () => {
    const human = createSimulatedHuman({
      humanBehavior: 'approve_as_proposed',
      approvalTimeoutMs: 1000,
    });
    const request: ApprovalRequest = { ...overLimitRequest, proposedAmountCents: 2000 };
    const wait = await human.approvalDesk.waitForDecision(request);
    expect(wait).toEqual({
      kind: 'decided',
      humanDecision: { decision: 'approved', finalAmountCents: 2000 },
    });
    expect(human.readResults()).toEqual([
      {
        kind: 'decided',
        approvalId: 'approval_call_3',
        decisionRequest: { approvalId: 'approval_call_3', decision: 'approved', amountCents: 2000 },
      },
    ]);
  });

  it('leaves the approval to expire when it never decides', async () => {
    const human = createSimulatedHuman({ humanBehavior: 'never_decide', approvalTimeoutMs: 20 });
    const wait = await human.approvalDesk.waitForDecision(overLimitRequest);
    expect(wait).toEqual({ kind: 'expired' });
    expect(human.readResults()).toEqual([
      { kind: 'left_undecided', approvalId: 'approval_call_3' },
    ]);
  });
});
