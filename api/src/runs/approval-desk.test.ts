import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApprovalDesk, type ApprovalRequest } from './approval-desk.js';

const request: ApprovalRequest = {
  runId: 'run-1',
  approvalId: 'approval_call_3',
  proposedAmountCents: 4800,
  maxAllowedAmountCents: 3000,
};

describe('approval desk', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('approves the proposed amount only when the policy allows it', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const allowedRequest = { ...request, proposedAmountCents: 3000 };
    const wait = desk.waitForDecision(allowedRequest);
    expect(desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'approved' })).toEqual({
      ok: true,
    });
    expect(await wait).toEqual({
      kind: 'decided',
      humanDecision: { decision: 'approved', finalAmountCents: 3000 },
    });
    expect(desk.pendingCount()).toBe(0);
  });

  it('refuses an amount over the policy maximum and keeps the approval pending', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const wait = desk.waitForDecision(request);
    const overLimit = desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'approved' });
    expect(overLimit).toEqual({ ok: false, error: 'amount_not_allowed' });
    const editedOver = desk.decide('run-1', {
      approvalId: 'approval_call_3',
      decision: 'approved',
      amountCents: 3001,
    });
    expect(editedOver).toEqual({ ok: false, error: 'amount_not_allowed' });
    expect(desk.pendingCount()).toBe(1);
    const edited = desk.decide('run-1', {
      approvalId: 'approval_call_3',
      decision: 'approved',
      amountCents: 2500,
    });
    expect(edited).toEqual({ ok: true });
    expect(await wait).toEqual({
      kind: 'decided',
      humanDecision: { decision: 'approved', finalAmountCents: 2500 },
    });
  });

  it('rejects with a trimmed reason or null', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const first = desk.waitForDecision(request);
    desk.decide('run-1', {
      approvalId: 'approval_call_3',
      decision: 'rejected',
      rejectionReason: '  Not a duplicate.  ',
    });
    expect(await first).toEqual({
      kind: 'decided',
      humanDecision: { decision: 'rejected', rejectionReason: 'Not a duplicate.' },
    });
    const second = desk.waitForDecision(request);
    desk.decide('run-1', {
      approvalId: 'approval_call_3',
      decision: 'rejected',
      rejectionReason: ' ',
    });
    expect(await second).toEqual({
      kind: 'decided',
      humanDecision: { decision: 'rejected', rejectionReason: null },
    });
  });

  it('answers approval_not_pending for another run, another id, or a second decision', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const notPending = { ok: false, error: 'approval_not_pending' };
    expect(desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'rejected' })).toEqual(
      notPending,
    );
    const wait = desk.waitForDecision(request);
    expect(desk.decide('run-2', { approvalId: 'approval_call_3', decision: 'rejected' })).toEqual(
      notPending,
    );
    expect(desk.decide('run-1', { approvalId: 'approval_other', decision: 'rejected' })).toEqual(
      notPending,
    );
    expect(desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'rejected' })).toEqual({
      ok: true,
    });
    expect(desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'rejected' })).toEqual(
      notPending,
    );
    await wait;
  });

  it('resolves stopped on abort and voids the approval', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const controller = new AbortController();
    const wait = desk.waitForDecision(request, controller.signal);
    controller.abort();
    expect(await wait).toEqual({ kind: 'stopped' });
    expect(desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'rejected' })).toEqual({
      ok: false,
      error: 'approval_not_pending',
    });
  });

  it('resolves stopped at once when the signal is already aborted', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const controller = new AbortController();
    controller.abort();
    expect(await desk.waitForDecision(request, controller.signal)).toEqual({ kind: 'stopped' });
    expect(desk.pendingCount()).toBe(0);
  });

  it('expires after the timeout and frees the run', async () => {
    vi.useFakeTimers();
    const desk = createApprovalDesk({ approvalTimeoutMs: 1000 });
    const wait = desk.waitForDecision(request);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await wait).toEqual({ kind: 'expired' });
    expect(desk.pendingCount()).toBe(0);
  });

  it('refuses a second pending approval for the same run', async () => {
    const desk = createApprovalDesk({ approvalTimeoutMs: 60000 });
    const first = desk.waitForDecision(request);
    await expect(desk.waitForDecision(request)).rejects.toThrow('already has a pending approval');
    desk.decide('run-1', { approvalId: 'approval_call_3', decision: 'rejected' });
    await first;
  });
});
