import { describe, expect, it } from 'vitest';
import { chargeFacts } from './charge-facts.js';

describe('chargeFacts', () => {
  it('writes the approval charge line in plain language', () => {
    expect(chargeFacts('duplicate_charge')).toEqual({
      customerMessage: 'I was charged twice this month.',
      chargeLabel: '$48.00, 12 days ago, ID ch_1042',
    });
  });
});
