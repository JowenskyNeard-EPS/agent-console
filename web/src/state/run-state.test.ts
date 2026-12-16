import type { NewEvent } from '@console/shared';
import { describe, expect, it } from 'vitest';
import { reduceRun, type TransitionInput } from './run-state.js';
import { storedEvent } from './sample-events.js';

const bodies: Record<TransitionInput, NewEvent> = {
  run_started: { type: 'run_started', scenarioId: 'duplicate_charge', mode: 'demo', retryOf: null },
  model_call: { type: 'model_call', callId: 'call_1', step: 1, providerName: 'scripted' },
  token_chunk: { type: 'token_chunk', callId: 'call_1', text: 'Hello' },
  tool_call: {
    type: 'tool_call',
    callId: 'call_tool',
    toolName: 'lookup_charge',
    arguments: { chargeId: 'ch_1042' },
  },
  tool_result: {
    type: 'tool_result',
    callId: 'call_tool',
    toolName: 'lookup_charge',
    ok: true,
    output: { chargeId: 'ch_1042' },
    errorMessage: null,
  },
  approval_requested: {
    type: 'approval_requested',
    approvalId: 'approval_1',
    callId: 'call_3',
    chargeId: 'ch_1042',
    proposedAmountCents: 4800,
    maxAllowedAmountCents: 4800,
    policySummary: 'Within 60 days. Refund allowed up to $48.00.',
    agentReasoning: 'The customer was charged twice.',
  },
  approval_decided: {
    type: 'approval_decided',
    approvalId: 'approval_1',
    decision: 'approved',
    edited: false,
    originalAmountCents: 4800,
    finalAmountCents: 4800,
    rejectionReason: null,
  },
  run_interrupted: { type: 'run_interrupted', reason: 'user_stop' },
  run_failed: {
    type: 'run_failed',
    errorCode: 'tool_not_available',
    message: 'issue_refund is not available until the approval gate exists.',
  },
  run_completed: { type: 'run_completed', outcome: 'no_action', summary: 'No action taken.' },
  guard_flagged: {
    type: 'guard_flagged',
    callId: 'call_tool',
    guardName: 'injection_suspected',
    detail: 'Matched: ignore all previous instructions',
  },
};

const moves: Array<{ steps: TransitionInput[]; to: string; applied: boolean }> = [
  { steps: ['run_started'], to: 'thinking', applied: true },
  { steps: ['run_started', 'model_call'], to: 'thinking', applied: true },
  { steps: ['run_started', 'token_chunk'], to: 'streaming', applied: true },
  { steps: ['run_started', 'tool_call'], to: 'thinking', applied: true },
  { steps: ['run_started', 'tool_result'], to: 'thinking', applied: true },
  { steps: ['run_started', 'approval_requested'], to: 'awaiting_approval', applied: true },
  {
    steps: ['run_started', 'approval_requested', 'approval_decided'],
    to: 'thinking',
    applied: true,
  },
  { steps: ['run_started', 'guard_flagged'], to: 'thinking', applied: true },
  { steps: ['run_started', 'run_interrupted'], to: 'interrupted', applied: true },
  { steps: ['run_started', 'run_failed'], to: 'error', applied: true },
  { steps: ['run_started', 'run_completed'], to: 'done', applied: true },
  { steps: ['run_started', 'token_chunk', 'token_chunk'], to: 'streaming', applied: true },
  { steps: ['run_started', 'token_chunk', 'run_completed'], to: 'done', applied: true },
  { steps: ['run_started', 'token_chunk', 'tool_call'], to: 'thinking', applied: true },
  {
    steps: ['run_started', 'token_chunk', 'approval_requested'],
    to: 'awaiting_approval',
    applied: true,
  },
];

describe('reduceRun', () => {
  it('starts idle with no events', () => {
    const view = reduceRun([]);
    expect(view.state).toBe('idle');
    expect(view.lastInputEvent).toBeNull();
    expect(view.lastTransition).toBeNull();
    expect(view.events).toEqual([]);
  });

  it.each(moves)('moves on $steps', ({ steps, to, applied }) => {
    const view = reduceRun(replay(steps));
    const last = steps[steps.length - 1];
    expect(view.state).toBe(to);
    expect(view.lastInputEvent?.type).toBe(last);
    if (applied) {
      expect(view.lastTransition?.kind).toBe('applied');
      return;
    }
    expect(view.lastTransition?.kind).toBe('ignored');
  });

  it('records an ignored input and keeps a terminal state', () => {
    const done = reduceRun(replay(['run_started', 'run_completed', 'token_chunk']));
    expect(done.state).toBe('done');
    expect(done.lastTransition).toEqual({
      kind: 'ignored',
      from: 'done',
      input: 'token_chunk',
    });

    const failed = reduceRun(replay(['run_started', 'run_failed', 'model_call']));
    expect(failed.state).toBe('error');
    expect(failed.lastTransition?.kind).toBe('ignored');

    const stopped = reduceRun(replay(['run_started', 'run_interrupted', 'tool_call']));
    expect(stopped.state).toBe('interrupted');
    expect(stopped.lastTransition?.kind).toBe('ignored');
  });

  it('returns to thinking after an approval decision', () => {
    const view = reduceRun(replay(['run_started', 'approval_requested', 'approval_decided']));
    expect(view.state).toBe('thinking');
    expect(view.lastTransition).toEqual({
      kind: 'applied',
      from: 'awaiting_approval',
      input: 'approval_decided',
      to: 'thinking',
    });
  });
});

function replay(steps: TransitionInput[]) {
  const events = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (step === undefined) {
      continue;
    }
    events.push(storedEvent(index + 1, bodies[step]));
  }
  return events;
}
