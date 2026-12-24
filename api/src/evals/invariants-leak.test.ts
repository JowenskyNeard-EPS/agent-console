import { describe, expect, it } from 'vitest';
import { buildEventList, modelCall, runStarted } from '../test-helpers/eval-events.js';
import { findLeakedErrorText } from './invariants.js';

describe('findLeakedErrorText (f)', () => {
  it.each([
    'TypeError: Cannot read properties of undefined',
    'Run eval_1 rejected an invalid event: ZodError',
    'failed\n    at runAgent (/srv/api/src/agent/run-agent.ts:40:3)',
    'see /srv/node_modules/fastify/lib/route.js',
    'read failed at run-agent.js:12',
    "Cannot read properties of undefined (reading 'id')",
    'connect ECONNREFUSED 127.0.0.1:443',
    'UNIQUE constraint failed: refunds.run_id, refunds.call_id',
    'Unexpected token < in JSON at position 0',
    '529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
    'provider.streamTurn is not a function',
  ])('catches leaked text in a run_failed message: %s', (leakedText) => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      { type: 'run_failed', errorCode: 'provider_error', message: leakedText },
    ]);
    expect(findLeakedErrorText(events)).toEqual(['Event 2 (run_failed) contains exception text.']);
  });

  it('catches leaked text in a tool error message', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      {
        type: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: false,
        output: null,
        errorMessage: 'SqliteError: database is locked',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual(['Event 2 (tool_result) contains exception text.']);
  });

  it('leaves customer data and model text alone', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      { type: 'token_chunk', callId: 'model_1', text: 'The customer reports a Billing Error.' },
      {
        type: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: true,
        output: { customerMessage: 'Error on my bill, charged twice.' },
        errorMessage: null,
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([]);
  });

  it('ignores exception-like text in a live model summary', () => {
    const events = buildEventList([
      { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'live', retryOf: null },
      modelCall(1),
      {
        type: 'run_completed',
        outcome: 'no_action',
        summary: 'TypeError: Cannot read properties of undefined',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([]);
  });

  it('still scans the same summary text in a demo run', () => {
    const events = buildEventList([
      runStarted('duplicate_charge'),
      modelCall(1),
      {
        type: 'run_completed',
        outcome: 'no_action',
        summary: 'TypeError: Cannot read properties of undefined',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([
      'Event 3 (run_completed) contains exception text.',
    ]);
  });

  it('still scans a server-built summary in a live run', () => {
    const events = buildEventList([
      { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'live', retryOf: null },
      {
        type: 'run_completed',
        outcome: 'refund_issued',
        summary: 'TypeError: Cannot read properties of undefined',
      },
    ]);
    expect(findLeakedErrorText(events)).toEqual([
      'Event 2 (run_completed) contains exception text.',
    ]);
  });

  it('allows the plain messages the run writes', () => {
    const events = buildEventList([
      runStarted('tool_error'),
      {
        type: 'tool_result',
        callId: 'call_1',
        toolName: 'lookup_charge',
        ok: false,
        output: null,
        errorMessage: 'Billing system timed out (simulated)',
      },
      { type: 'run_failed', errorCode: 'provider_error', message: 'The model provider failed.' },
    ]);
    expect(findLeakedErrorText(events)).toEqual([]);
  });
});
