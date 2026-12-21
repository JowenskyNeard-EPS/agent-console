import type { NewEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import {
  decisionErrorText,
  decisionSummaryText,
  formatCentsForInput,
  isAmountDraft,
  parseDollarsToCents,
} from './approval-copy.js';
import { storedEvent } from './sample-events.js';

describe('parseDollarsToCents', () => {
  it('turns dollars and cents into whole cents', () => {
    expect(parseDollarsToCents('30')).toBe(3000);
    expect(parseDollarsToCents('30.5')).toBe(3050);
    expect(parseDollarsToCents(' 0.07 ')).toBe(7);
    expect(parseDollarsToCents('19.99')).toBe(1999);
  });

  it('accepts every finished draft the field allows', () => {
    expect(parseDollarsToCents('.5')).toBe(50);
    expect(parseDollarsToCents('30.')).toBe(3000);
    expect(parseDollarsToCents('9999999.99')).toBe(999999999);
    for (const text of ['30.5', '30.', '.5', '.05', '7']) {
      expect(isAmountDraft(text)).toBe(true);
      expect(parseDollarsToCents(text)).not.toBeNull();
    }
  });

  it('rejects text that is not a dollar amount', () => {
    expect(parseDollarsToCents('')).toBeNull();
    expect(parseDollarsToCents('.')).toBeNull();
    expect(parseDollarsToCents('12.345')).toBeNull();
    expect(parseDollarsToCents('-5')).toBeNull();
    expect(parseDollarsToCents('1e3')).toBeNull();
    expect(parseDollarsToCents('$5')).toBeNull();
  });
});

describe('isAmountDraft', () => {
  it('accepts dollars and cents while they are being typed', () => {
    for (const text of ['', '3', '30', '30.', '30.5', '30.50', '.5', '9999999.99']) {
      expect(isAmountDraft(text)).toBe(true);
    }
  });

  it('refuses anything else, including very long numbers', () => {
    const refused = [
      '30.505',
      '3.0.0',
      '-5',
      '1e3',
      '$5',
      '30,00',
      ' 30',
      '12345678',
      '9999999.999',
    ];
    for (const text of refused) {
      expect(isAmountDraft(text)).toBe(false);
    }
  });
});

describe('formatCentsForInput', () => {
  it('writes cents as a plain dollar amount for the amount field', () => {
    expect(formatCentsForInput(4800)).toBe('48.00');
    expect(formatCentsForInput(7)).toBe('0.07');
  });
});

describe('decisionSummaryText', () => {
  it('is null before a decision', () => {
    expect(decisionSummaryText([storedEvent(1, approvalRequest())])).toBeNull();
  });

  it('summarizes an approval of the proposed amount', () => {
    const decided = decision({ decision: 'approved', edited: false, finalAmountCents: 4800 });
    expect(decisionSummaryText([storedEvent(1, decided)])).toBe('You approved a $48.00 refund.');
  });

  it('summarizes an edited approval', () => {
    const decided = decision({ decision: 'approved', edited: true, finalAmountCents: 3000 });
    expect(decisionSummaryText([storedEvent(1, decided)])).toBe(
      'You changed the refund from $48.00 to $30.00 and approved it.',
    );
  });

  it('summarizes a rejection with and without a reason', () => {
    const withReason = decision({ decision: 'rejected', rejectionReason: 'Separate order.' });
    expect(decisionSummaryText([storedEvent(1, withReason)])).toBe(
      'You rejected the refund. Reason: Separate order.',
    );
    const withoutReason = decision({ decision: 'rejected', rejectionReason: null });
    expect(decisionSummaryText([storedEvent(1, withoutReason)])).toBe(
      'You rejected the refund. Reason: none given.',
    );
  });
});

describe('decisionErrorText', () => {
  it('names the policy maximum when the server refuses the amount', () => {
    expect(decisionErrorText('amount_not_allowed', 3000)).toBe(
      'Not allowed: the amount must be between $0.01 and $30.00.',
    );
  });

  it('says only the live browser can decide a live approval', () => {
    expect(decisionErrorText('live_session_required', 3000)).toBe(
      'Not allowed: only the browser that opened the live model can decide this approval.',
    );
  });
});

function approvalRequest(): NewEvent {
  return {
    type: 'approval_requested',
    approvalId: 'approval_1',
    callId: 'call_3',
    chargeId: 'ch_1042',
    proposedAmountCents: 4800,
    maxAllowedAmountCents: 4800,
    policySummary: 'Within 60 days. Refund allowed up to $48.00.',
    agentReasoning: 'The customer was charged twice.',
  };
}

function decision(
  fields:
    | { decision: 'approved'; edited: boolean; finalAmountCents: number }
    | { decision: 'rejected'; rejectionReason: string | null },
): NewEvent {
  if (fields.decision === 'rejected') {
    return {
      type: 'approval_decided',
      approvalId: 'approval_1',
      decision: 'rejected',
      edited: false,
      originalAmountCents: 4800,
      finalAmountCents: null,
      rejectionReason: fields.rejectionReason,
    };
  }
  return {
    type: 'approval_decided',
    approvalId: 'approval_1',
    decision: 'approved',
    edited: fields.edited,
    originalAmountCents: 4800,
    finalAmountCents: fields.finalAmountCents,
    rejectionReason: null,
  };
}
