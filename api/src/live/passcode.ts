import { createHash, timingSafeEqual } from 'node:crypto';

// Both sides are hashed first, so the comparison takes the same time for any length and for
// any position of the first wrong character.
export function isPasscodeCorrect(entered: string, expected: string): boolean {
  return timingSafeEqual(hashText(entered), hashText(expected));
}

export function hashText(text: string): Buffer {
  return createHash('sha256').update(text, 'utf8').digest();
}
