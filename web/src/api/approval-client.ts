import { ApprovalDecisionResponseSchema, type ApprovalDecisionRequest } from '@console/shared';

export type DecideApprovalResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        'amount_not_allowed' | 'not_pending' | 'not_found' | 'live_session_required' | 'failed';
    };

export async function decideApproval(
  runId: string,
  decision: ApprovalDecisionRequest,
): Promise<DecideApprovalResult> {
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/approval`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(decision),
    });
    return readDecisionResponse(response);
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

async function readDecisionResponse(response: Response): Promise<DecideApprovalResult> {
  if (response.status === 422) {
    return { ok: false, reason: 'amount_not_allowed' };
  }
  if (response.status === 409) {
    return { ok: false, reason: 'not_pending' };
  }
  if (response.status === 404) {
    return { ok: false, reason: 'not_found' };
  }
  if (response.status === 403) {
    return { ok: false, reason: 'live_session_required' };
  }
  if (response.status !== 202) {
    return { ok: false, reason: 'failed' };
  }
  const payload: unknown = await response.json();
  const parsed = ApprovalDecisionResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'failed' };
  }
  return { ok: true };
}
