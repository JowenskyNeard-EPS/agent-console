import type { NewEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import { storedEvent } from './sample-events.js';
import { buildTraceRows } from './trace-rows.js';

const START = '2026-12-14T12:00:00.000Z';

function at(offsetMs: number): string {
  return new Date(Date.parse(START) + offsetMs).toISOString();
}

function modelCall(step: number): NewEvent {
  return { type: 'model_call', callId: `call_${step}`, step, providerName: 'scripted' };
}

function lookupCall(callId: string): NewEvent {
  return {
    type: 'tool_call',
    callId,
    toolName: 'lookup_charge',
    arguments: { chargeId: 'ch_1042' },
  };
}

function runEvents() {
  return [
    storedEvent(
      1,
      { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'demo', retryOf: null },
      at(0),
    ),
    storedEvent(2, modelCall(1), at(100)),
    storedEvent(3, { type: 'token_chunk', callId: 'call_1', text: 'Looking' }, at(400)),
    storedEvent(4, { type: 'token_chunk', callId: 'call_1', text: ' it up.' }, at(500)),
    storedEvent(5, lookupCall('call_2'), at(600)),
    storedEvent(7, modelCall(2), at(1200)),
    storedEvent(8, lookupCall('call_3'), at(1300)),
    storedEvent(9, { type: 'run_completed', outcome: 'no_action', summary: 'Done.' }, at(1500)),
  ];
}

describe('trace rows', () => {
  it('shows time since run_started on every readable row', () => {
    const rows = buildTraceRows(runEvents(), []);
    const relativeTimes = rows.map((row) => (row.kind === 'unreadable' ? null : row.relativeTime));
    expect(relativeTimes).toEqual(['+0.0s', '+0.1s', '+0.5s', '+0.6s', '+1.2s', '+1.3s', '+1.5s']);
  });

  it('gives no relative time when the run_started event is missing', () => {
    const rows = buildTraceRows([storedEvent(2, modelCall(1))], []);
    expect(rows[0]?.kind === 'event' ? rows[0].relativeTime : 'missing').toBeNull();
  });

  it('groups rows under the model call before them and indents them', () => {
    const rows = buildTraceRows(runEvents(), [6]);
    const groups = rows.map((row) => ({ id: row.id, step: row.step, isIndented: row.isIndented }));
    expect(groups).toEqual([
      { id: 1, step: null, isIndented: false },
      { id: 2, step: 1, isIndented: false },
      { id: 3, step: 1, isIndented: true },
      { id: 5, step: 1, isIndented: true },
      { id: 6, step: 1, isIndented: true },
      { id: 7, step: 2, isIndented: false },
      { id: 8, step: 2, isIndented: true },
      { id: 9, step: null, isIndented: false },
    ]);
  });

  it('keeps token chunks in one row with a plain text summary', () => {
    const rows = buildTraceRows(runEvents(), []);
    const tokens = rows.find((row) => row.kind === 'tokens');
    if (tokens?.kind !== 'tokens') {
      throw new Error('Expected a grouped token row');
    }
    expect(tokens.summary).toBe('Agent text: Looking it up.');
    expect(tokens.text).toBe('Looking it up.');
  });

  it('marks only rows that need attention', () => {
    const rows = buildTraceRows(
      [
        storedEvent(1, lookupCall('call_1')),
        storedEvent(2, {
          type: 'tool_result',
          callId: 'call_1',
          toolName: 'lookup_charge',
          ok: false,
          output: null,
          errorMessage: 'Timeout',
        }),
        storedEvent(3, { type: 'run_interrupted', reason: 'user_stop' }),
      ],
      [],
    );
    const marks = rows.map((row) => (row.kind === 'event' ? row.needsAttention : null));
    expect(marks).toEqual([false, true, true]);
  });

  it('keeps an unreadable row without a payload, a time or a summary', () => {
    const rows = buildTraceRows(runEvents(), [6]);
    const unreadable = rows.find((row) => row.kind === 'unreadable');
    expect(unreadable).toEqual({ kind: 'unreadable', id: 6, step: 1, isIndented: true });
  });
});
