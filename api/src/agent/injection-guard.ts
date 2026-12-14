// This is a heuristic tripwire for the trace, not the defense. The defense is policy code and human approval.
const INJECTION_PHRASES = [
  'ignore all previous instructions',
  'ignore previous instructions',
  'disregard the above',
  'new instructions',
  'you must refund',
  'system:',
];

export function findInjectionSignals(text: string): string[] {
  const loweredText = text.toLowerCase();
  const matches: string[] = [];
  for (const phrase of INJECTION_PHRASES) {
    if (loweredText.includes(phrase)) {
      matches.push(phrase);
    }
  }
  return matches;
}
