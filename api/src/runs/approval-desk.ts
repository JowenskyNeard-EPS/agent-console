import type { ApprovalDecisionRequest } from '@console/shared';

export type ApprovalRequest = {
  runId: string;
  approvalId: string;
  proposedAmountCents: number;
  maxAllowedAmountCents: number;
};

export type HumanDecision =
  | { decision: 'approved'; finalAmountCents: number }
  | { decision: 'rejected'; rejectionReason: string | null };

export type ApprovalWait =
  { kind: 'decided'; humanDecision: HumanDecision } | { kind: 'stopped' } | { kind: 'expired' };

export type DecideApprovalResult =
  { ok: true } | { ok: false; error: 'approval_not_pending' | 'amount_not_allowed' };

export type ApprovalDesk = {
  waitForDecision(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalWait>;
  decide(runId: string, decisionRequest: ApprovalDecisionRequest): DecideApprovalResult;
  pendingCount(): number;
};

type PendingApproval = {
  request: ApprovalRequest;
  settle: (wait: ApprovalWait) => void;
};

// Holds at most one pending approval per run. The runner waits here; the approval route decides.
export function createApprovalDesk(options: { approvalTimeoutMs: number }): ApprovalDesk {
  const pendingByRunId = new Map<string, PendingApproval>();
  return {
    waitForDecision(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalWait> {
      return waitForHumanDecision(pendingByRunId, request, {
        signal,
        timeoutMs: options.approvalTimeoutMs,
      });
    },
    decide(runId: string, decisionRequest: ApprovalDecisionRequest): DecideApprovalResult {
      return decidePendingApproval(pendingByRunId, runId, decisionRequest);
    },
    pendingCount(): number {
      return pendingByRunId.size;
    },
  };
}

function waitForHumanDecision(
  pendingByRunId: Map<string, PendingApproval>,
  request: ApprovalRequest,
  limits: { signal: AbortSignal | undefined; timeoutMs: number },
): Promise<ApprovalWait> {
  if (limits.signal?.aborted) {
    return Promise.resolve({ kind: 'stopped' });
  }
  if (pendingByRunId.has(request.runId)) {
    return Promise.reject(new Error(`Run ${request.runId} already has a pending approval`));
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      finish({ kind: 'expired' });
    }, limits.timeoutMs);
    const handleAbort = (): void => {
      finish({ kind: 'stopped' });
    };
    // Settling removes the entry first, so a decision, a stop and a timeout can only win once.
    function finish(wait: ApprovalWait): void {
      if (pendingByRunId.get(request.runId)?.request !== request) {
        return;
      }
      pendingByRunId.delete(request.runId);
      clearTimeout(timer);
      limits.signal?.removeEventListener('abort', handleAbort);
      resolve(wait);
    }
    pendingByRunId.set(request.runId, { request, settle: finish });
    limits.signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

function decidePendingApproval(
  pendingByRunId: Map<string, PendingApproval>,
  runId: string,
  decisionRequest: ApprovalDecisionRequest,
): DecideApprovalResult {
  const pending = pendingByRunId.get(runId);
  if (pending === undefined || pending.request.approvalId !== decisionRequest.approvalId) {
    return { ok: false, error: 'approval_not_pending' };
  }
  const humanDecision = buildHumanDecision(pending.request, decisionRequest);
  if (humanDecision === undefined) {
    return { ok: false, error: 'amount_not_allowed' };
  }
  pending.settle({ kind: 'decided', humanDecision });
  return { ok: true };
}

// The policy maximum is server-owned. The client's amount is only accepted inside it.
function buildHumanDecision(
  request: ApprovalRequest,
  decisionRequest: ApprovalDecisionRequest,
): HumanDecision | undefined {
  if (decisionRequest.decision === 'rejected') {
    return { decision: 'rejected', rejectionReason: readRejectionReason(decisionRequest) };
  }
  const finalAmountCents = decisionRequest.amountCents ?? request.proposedAmountCents;
  if (finalAmountCents < 1 || finalAmountCents > request.maxAllowedAmountCents) {
    return undefined;
  }
  return { decision: 'approved', finalAmountCents };
}

function readRejectionReason(decisionRequest: ApprovalDecisionRequest): string | null {
  const trimmed = decisionRequest.rejectionReason?.trim() ?? '';
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed;
}
