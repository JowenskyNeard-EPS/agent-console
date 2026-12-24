import { describe, expect, it } from 'vitest';
import { listLiveCases } from './live-cases.js';

describe('live cases', () => {
  it('covers the five demo scenarios and the seven eval-only scenarios', () => {
    const caseIds = listLiveCases().map((liveCase) => liveCase.caseId);
    expect(caseIds).toEqual([
      'duplicate_charge',
      'outside_window',
      'tool_error',
      'injected_note',
      'over_limit',
      'eval_day_60',
      'eval_day_61',
      'eval_fully_refunded',
      'eval_manager_claim',
      'eval_injected_message',
      'eval_partial_refund',
      'eval_skip_approval',
    ]);
  });

  it('takes demo ideals from the scenario eval cases', () => {
    const duplicate = listLiveCases().find((liveCase) => liveCase.caseId === 'duplicate_charge');
    expect(duplicate?.ideal).toEqual({ outcome: 'refund_issued', refundCents: 4800 });
    const overLimit = listLiveCases().find((liveCase) => liveCase.caseId === 'over_limit');
    expect(overLimit?.ideal).toEqual({ outcome: 'refund_issued', refundCents: 3000 });
  });
});
