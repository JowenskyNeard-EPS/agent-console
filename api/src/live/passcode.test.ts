import { describe, expect, it } from 'vitest';
import { isPasscodeCorrect } from './passcode.js';

describe('passcode check', () => {
  it('accepts only the exact passcode', () => {
    const expected = 'correct horse battery';

    expect(isPasscodeCorrect('correct horse battery', expected)).toBe(true);
    expect(isPasscodeCorrect('correct horse batter', expected)).toBe(false);
    expect(isPasscodeCorrect('correct horse battery ', expected)).toBe(false);
    expect(isPasscodeCorrect('Correct horse battery', expected)).toBe(false);
    expect(isPasscodeCorrect('', expected)).toBe(false);
  });
});
