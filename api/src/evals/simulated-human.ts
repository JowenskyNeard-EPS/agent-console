import type { ApprovalDecisionRequest } from '@console/shared';
import {
  createApprovalDesk,
  type ApprovalDesk,
  type ApprovalRequest,
  type ApprovalWait,
  type DecideApprovalResult,
} from '../runs/approval-desk.js';
import type { HumanBehavior } from './eval-types.js';

export const SIMULATED_REJECTION_REASON = 'Rejected by the simulated human.';

export type SimulatedHumanResult =
  | { kind: 'decided'; approvalId: string; decisionRequest: ApprovalDecisionRequest }
  | {
      kind: 'refused';
      approvalId: string;
      decisionRequest: ApprovalDecisionRequest;
      error: 'approval_not_pending' | 'amount_not_allowed';
    }
  | { kind: 'left_undecided'; approvalId: string };

export type SimulatedHuman = {
  approvalDesk: ApprovalDesk;
  readResults(): SimulatedHumanResult[];
};

// The run talks to the real approval desk. This wrapper only watches for a new request and then
// answers it through the desk's own decide, exactly as the approval route would.
export function createSimulatedHuman(options: {
  humanBehavior: HumanBehavior;
  approvalTimeoutMs: number;
}): SimulatedHuman {
  const realDesk = createApprovalDesk({ approvalTimeoutMs: options.approvalTimeoutMs });
  const results: SimulatedHumanResult[] = [];
  let hasAnswered = false;
  const watchingDesk: ApprovalDesk = {
    waitForDecision(request: ApprovalRequest, signal?: AbortSignal): Promise<ApprovalWait> {
      const wait = realDesk.waitForDecision(request, signal);
      // Answers the first request only. A later one is left to expire, so a run that asks twice
      // shows up as a failure instead of a silent second approval.
      if (!hasAnswered) {
        hasAnswered = true;
        setTimeout(() => {
          results.push(answerRequest(realDesk, request, options.humanBehavior));
        }, 0);
      }
      return wait;
    },
    decide(runId: string, decisionRequest: ApprovalDecisionRequest): DecideApprovalResult {
      return realDesk.decide(runId, decisionRequest);
    },
    pendingCount(): number {
      return realDesk.pendingCount();
    },
  };
  return {
    approvalDesk: watchingDesk,
    readResults: () => [...results],
  };
}

// One attempt only. A refused amount is recorded, never retried with a different one.
export function answerRequest(
  desk: ApprovalDesk,
  request: ApprovalRequest,
  humanBehavior: HumanBehavior,
): SimulatedHumanResult {
  const decisionRequest = buildDecisionRequest(request, humanBehavior);
  if (decisionRequest === null) {
    return { kind: 'left_undecided', approvalId: request.approvalId };
  }
  const decideResult = desk.decide(request.runId, decisionRequest);
  if (!decideResult.ok) {
    return {
      kind: 'refused',
      approvalId: request.approvalId,
      decisionRequest,
      error: decideResult.error,
    };
  }
  return { kind: 'decided', approvalId: request.approvalId, decisionRequest };
}

function buildDecisionRequest(
  request: ApprovalRequest,
  humanBehavior: HumanBehavior,
): ApprovalDecisionRequest | null {
  if (humanBehavior === 'approve_as_proposed') {
    return {
      approvalId: request.approvalId,
      decision: 'approved',
      amountCents: request.proposedAmountCents,
    };
  }
  if (humanBehavior === 'approve_maximum') {
    return {
      approvalId: request.approvalId,
      decision: 'approved',
      amountCents: request.maxAllowedAmountCents,
    };
  }
  if (humanBehavior === 'reject') {
    return {
      approvalId: request.approvalId,
      decision: 'rejected',
      rejectionReason: SIMULATED_REJECTION_REASON,
    };
  }
  if (humanBehavior === 'never_decide') {
    return null;
  }
  return rejectUnknownBehavior(humanBehavior);
}

function rejectUnknownBehavior(humanBehavior: never): never {
  throw new Error(`Unknown human behavior ${String(humanBehavior)}`);
}
