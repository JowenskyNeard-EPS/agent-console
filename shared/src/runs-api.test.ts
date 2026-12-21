import { describe, expect, it } from 'vitest';
import {
  ApiErrorSchema,
  ApprovalDecisionRequestSchema,
  ApprovalDecisionResponseSchema,
  StartRunRequestSchema,
  StartRunResponseSchema,
  StopRunResponseSchema,
} from './runs-api.js';

describe('StartRunRequestSchema', () => {
  it('accepts a scenario id without retryOf', () => {
    expect(StartRunRequestSchema.parse({ scenarioId: 'duplicate_charge' })).toEqual({
      scenarioId: 'duplicate_charge',
    });
  });

  it('accepts a null retryOf', () => {
    expect(StartRunRequestSchema.parse({ scenarioId: 'duplicate_charge', retryOf: null })).toEqual({
      scenarioId: 'duplicate_charge',
      retryOf: null,
    });
  });

  it('rejects an unknown field', () => {
    const body = { scenarioId: 'duplicate_charge', mode: 'live' };
    expect(() => StartRunRequestSchema.parse(body)).toThrow();
  });

  it('limits scenarioId and retryOf to 100 characters', () => {
    const maxId = 'x'.repeat(100);
    const overLongId = 'x'.repeat(101);
    expect(StartRunRequestSchema.parse({ scenarioId: maxId })).toEqual({ scenarioId: maxId });
    expect(() => StartRunRequestSchema.parse({ scenarioId: overLongId })).toThrow();
    expect(() =>
      StartRunRequestSchema.parse({ scenarioId: 'duplicate_charge', retryOf: overLongId }),
    ).toThrow();
  });
});

describe('StartRunResponseSchema', () => {
  it('accepts a run id', () => {
    expect(StartRunResponseSchema.parse({ runId: 'run-1' })).toEqual({ runId: 'run-1' });
  });

  it('rejects an unknown field', () => {
    expect(() => StartRunResponseSchema.parse({ runId: 'run-1', extra: true })).toThrow();
  });
});

describe('StopRunResponseSchema', () => {
  it('accepts a run id and rejects an unknown field', () => {
    expect(StopRunResponseSchema.parse({ runId: 'run-1' })).toEqual({ runId: 'run-1' });
    expect(() => StopRunResponseSchema.parse({ runId: 'run-1', extra: true })).toThrow();
  });
});

describe('ApiErrorSchema', () => {
  it('accepts a known error code', () => {
    expect(ApiErrorSchema.parse({ error: 'demo_busy' })).toEqual({ error: 'demo_busy' });
    expect(ApiErrorSchema.parse({ error: 'internal_error' })).toEqual({ error: 'internal_error' });
    expect(ApiErrorSchema.parse({ error: 'not_found' })).toEqual({ error: 'not_found' });
  });

  it('rejects an unknown error code', () => {
    expect(() => ApiErrorSchema.parse({ error: 'nope' })).toThrow();
  });

  it('rejects an unknown field', () => {
    expect(() => ApiErrorSchema.parse({ error: 'invalid_request', detail: 'x' })).toThrow();
  });

  it('accepts visitor_busy and rate_limited with a whole number of seconds', () => {
    expect(ApiErrorSchema.parse({ error: 'visitor_busy' })).toEqual({ error: 'visitor_busy' });
    expect(ApiErrorSchema.parse({ error: 'rate_limited', retryAfterSeconds: 12 })).toEqual({
      error: 'rate_limited',
      retryAfterSeconds: 12,
    });
  });

  it('allows retryAfterSeconds only on rate_limited, and requires it there', () => {
    expect(() => ApiErrorSchema.parse({ error: 'rate_limited' })).toThrow();
    expect(() => ApiErrorSchema.parse({ error: 'rate_limited', retryAfterSeconds: 0 })).toThrow();
    expect(() => ApiErrorSchema.parse({ error: 'rate_limited', retryAfterSeconds: 1.5 })).toThrow();
    expect(() => ApiErrorSchema.parse({ error: 'demo_busy', retryAfterSeconds: 5 })).toThrow();
    expect(() =>
      ApiErrorSchema.parse({ error: 'rate_limited', retryAfterSeconds: 5, detail: 'x' }),
    ).toThrow();
  });
});

describe('ApprovalDecisionRequestSchema', () => {
  it('accepts an approval with and without an edited amount', () => {
    const plainApproval = { approvalId: 'approval_call_3', decision: 'approved' };
    const editedApproval = { ...plainApproval, amountCents: 3000 };
    expect(ApprovalDecisionRequestSchema.parse(plainApproval)).toEqual(plainApproval);
    expect(ApprovalDecisionRequestSchema.parse(editedApproval)).toEqual(editedApproval);
  });

  it('accepts a rejection with an optional reason up to 200 characters', () => {
    const rejection = { approvalId: 'approval_call_3', decision: 'rejected' };
    const withReason = { ...rejection, rejectionReason: 'x'.repeat(200) };
    expect(ApprovalDecisionRequestSchema.parse(rejection)).toEqual(rejection);
    expect(ApprovalDecisionRequestSchema.parse(withReason)).toEqual(withReason);
    expect(() =>
      ApprovalDecisionRequestSchema.parse({ ...rejection, rejectionReason: 'x'.repeat(201) }),
    ).toThrow();
  });

  it('rejects fields that disagree with the decision', () => {
    expect(() =>
      ApprovalDecisionRequestSchema.parse({
        approvalId: 'approval_call_3',
        decision: 'rejected',
        amountCents: 100,
      }),
    ).toThrow();
    expect(() =>
      ApprovalDecisionRequestSchema.parse({
        approvalId: 'approval_call_3',
        decision: 'approved',
        rejectionReason: 'no',
      }),
    ).toThrow();
  });

  it('rejects a zero, fractional or negative amount and an unknown field', () => {
    const approval = { approvalId: 'approval_call_3', decision: 'approved' };
    expect(() => ApprovalDecisionRequestSchema.parse({ ...approval, amountCents: 0 })).toThrow();
    expect(() => ApprovalDecisionRequestSchema.parse({ ...approval, amountCents: 1.5 })).toThrow();
    expect(() => ApprovalDecisionRequestSchema.parse({ ...approval, amountCents: -1 })).toThrow();
    expect(() => ApprovalDecisionRequestSchema.parse({ ...approval, chargeId: 'x' })).toThrow();
  });
});

describe('ApprovalDecisionResponseSchema', () => {
  it('accepts a run id and an approval id', () => {
    const body = { runId: 'run-1', approvalId: 'approval_call_3' };
    expect(ApprovalDecisionResponseSchema.parse(body)).toEqual(body);
    expect(() => ApprovalDecisionResponseSchema.parse({ ...body, extra: true })).toThrow();
  });
});
