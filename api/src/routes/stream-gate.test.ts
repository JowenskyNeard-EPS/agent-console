import { describe, expect, it } from 'vitest';
import { createStreamGate } from './stream-gate.js';

function fakeStream(): { abort: () => void; end: () => void } {
  return { abort: () => undefined, end: () => undefined };
}

describe('stream gate', () => {
  it('caps open streams per visitor and frees a slot on release', () => {
    const gate = createStreamGate({ maxOpenStreams: 10, maxOpenStreamsPerVisitor: 2 });
    const firstRelease = gate.tryOpen(fakeStream(), 'visitor-a');
    expect(firstRelease).toBeDefined();
    expect(gate.tryOpen(fakeStream(), 'visitor-a')).toBeDefined();
    expect(gate.tryOpen(fakeStream(), 'visitor-a')).toBeUndefined();
    expect(gate.tryOpen(fakeStream(), 'visitor-b')).toBeDefined();

    firstRelease?.();
    firstRelease?.();
    expect(gate.tryOpen(fakeStream(), 'visitor-a')).toBeDefined();
    expect(gate.tryOpen(fakeStream(), 'visitor-a')).toBeUndefined();
  });

  it('still applies the global cap across visitors', () => {
    const gate = createStreamGate({ maxOpenStreams: 2, maxOpenStreamsPerVisitor: 5 });
    expect(gate.tryOpen(fakeStream(), 'visitor-a')).toBeDefined();
    expect(gate.tryOpen(fakeStream(), 'visitor-b')).toBeDefined();
    expect(gate.tryOpen(fakeStream(), 'visitor-c')).toBeUndefined();
  });
});
