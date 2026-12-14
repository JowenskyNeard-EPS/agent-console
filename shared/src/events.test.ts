import { describe, expect, it } from 'vitest';
import {
  EVENT_SCHEMA_VERSION,
  NewEventSchema,
  parseStoredEvent,
  type NewEvent,
  type StoredEvent,
} from './events.js';

const storedAt = '2026-12-14T12:00:00.000Z';

const runStarted: NewEvent = {
  type: 'run_started',
  scenarioId: 'duplicate-charge',
  mode: 'demo',
  retryOf: null,
};

const modelCall: NewEvent = {
  type: 'model_call',
  callId: 'call-1',
  step: 1,
  providerName: 'scripted',
};

const tokenChunk: NewEvent = {
  type: 'token_chunk',
  callId: 'call-1',
  text: 'I will look up the charge.',
};

const toolCall: NewEvent = {
  type: 'tool_call',
  callId: 'call-2',
  toolName: 'lookup_charge',
  arguments: { chargeId: 'ch_1042' },
};

const toolResultOk: NewEvent = {
  type: 'tool_result',
  callId: 'call-2',
  toolName: 'lookup_charge',
  ok: true,
  output: { chargeId: 'ch_1042', amountCents: 4800 },
  errorMessage: null,
};

const approvalRequested: NewEvent = {
  type: 'approval_requested',
  approvalId: 'approval-1',
  callId: 'call-3',
  chargeId: 'ch_1042',
  proposedAmountCents: 4800,
  maxAllowedAmountCents: 4800,
  policySummary: 'Within 60 days. Refund allowed up to $48.00.',
  agentReasoning: 'The customer was charged twice.',
};

const approvalDecided: NewEvent = {
  type: 'approval_decided',
  approvalId: 'approval-1',
  decision: 'approved',
  edited: false,
  originalAmountCents: 4800,
  finalAmountCents: 4800,
  rejectionReason: null,
};

const runInterrupted: NewEvent = {
  type: 'run_interrupted',
  reason: 'user_stop',
};

const runFailed: NewEvent = {
  type: 'run_failed',
  errorCode: 'model_down',
  message: 'The model failed.',
};

const runCompleted: NewEvent = {
  type: 'run_completed',
  outcome: 'no_action',
  summary: 'No action taken.',
};

const guardFlagged: NewEvent = {
  type: 'guard_flagged',
  callId: null,
  guardName: 'injection_suspected',
  detail: 'Text inside a tool result tried to change the task.',
};

const validNewEvents: NewEvent[] = [
  runStarted,
  modelCall,
  tokenChunk,
  toolCall,
  toolResultOk,
  approvalRequested,
  approvalDecided,
  runInterrupted,
  runFailed,
  runCompleted,
  guardFlagged,
];

function storedEvent(event: NewEvent, eventId: number): StoredEvent {
  return {
    v: EVENT_SCHEMA_VERSION,
    runId: 'run-1',
    id: eventId,
    at: storedAt,
    ...event,
  };
}

describe('event schemas', () => {
  it('parses one valid sample of each event type', () => {
    expect(validNewEvents).toHaveLength(11);
    for (const [index, event] of validNewEvents.entries()) {
      expect(NewEventSchema.safeParse(event).success).toBe(true);
      const parsed = parseStoredEvent(storedEvent(event, index + 1));
      expect(parsed.ok).toBe(true);
    }
  });

  it('rejects an unknown extra field', () => {
    const withExtraField = { ...runStarted, extraField: true };
    expect(NewEventSchema.safeParse(withExtraField).success).toBe(false);
  });

  it('rejects the wrong schema version', () => {
    const wrongVersion = { ...storedEvent(runStarted, 1), v: 2 };
    const parsed = parseStoredEvent(wrongVersion);
    expect(parsed.ok).toBe(false);
  });

  it('rejects an unknown event type', () => {
    expect(NewEventSchema.safeParse({ type: 'not_an_event' }).success).toBe(false);
    const parsed = parseStoredEvent({ ...storedEvent(runStarted, 1), type: 'not_an_event' });
    expect(parsed.ok).toBe(false);
  });

  it('checks tool_result ok against the error and output', () => {
    const toolResultFailed: NewEvent = {
      type: 'tool_result',
      callId: 'call-2',
      toolName: 'lookup_charge',
      ok: false,
      output: null,
      errorMessage: 'Charge not found',
    };
    expect(NewEventSchema.safeParse(toolResultFailed).success).toBe(true);
    expect(NewEventSchema.safeParse({ ...toolResultOk, errorMessage: 'nope' }).success).toBe(false);
    expect(NewEventSchema.safeParse({ ...toolResultFailed, errorMessage: null }).success).toBe(
      false,
    );
    expect(NewEventSchema.safeParse({ ...toolResultFailed, errorMessage: '' }).success).toBe(false);
    expect(
      NewEventSchema.safeParse({ ...toolResultFailed, output: { chargeId: 'ch_1' } }).success,
    ).toBe(false);
  });

  it('checks approval_decided approved, rejected, and edited cases', () => {
    const editedApproval: NewEvent = {
      type: 'approval_decided',
      approvalId: 'approval-1',
      decision: 'approved',
      edited: true,
      originalAmountCents: 4800,
      finalAmountCents: 2400,
      rejectionReason: null,
    };
    const rejectedApproval: NewEvent = {
      type: 'approval_decided',
      approvalId: 'approval-1',
      decision: 'rejected',
      edited: false,
      originalAmountCents: 4800,
      finalAmountCents: null,
      rejectionReason: 'Not this charge',
    };
    expect(NewEventSchema.safeParse(approvalDecided).success).toBe(true);
    expect(NewEventSchema.safeParse(editedApproval).success).toBe(true);
    expect(NewEventSchema.safeParse(rejectedApproval).success).toBe(true);
    expect(NewEventSchema.safeParse({ ...approvalDecided, finalAmountCents: 2400 }).success).toBe(
      false,
    );
    expect(NewEventSchema.safeParse({ ...approvalDecided, finalAmountCents: null }).success).toBe(
      false,
    );
    expect(NewEventSchema.safeParse({ ...approvalDecided, rejectionReason: 'no' }).success).toBe(
      false,
    );
    expect(NewEventSchema.safeParse({ ...rejectedApproval, finalAmountCents: 4800 }).success).toBe(
      false,
    );
    expect(NewEventSchema.safeParse({ ...rejectedApproval, edited: true }).success).toBe(false);
    expect(NewEventSchema.safeParse({ ...editedApproval, finalAmountCents: 4800 }).success).toBe(
      false,
    );
  });

  it('rejects negative or fractional cents', () => {
    expect(
      NewEventSchema.safeParse({ ...approvalRequested, proposedAmountCents: -1 }).success,
    ).toBe(false);
    expect(
      NewEventSchema.safeParse({ ...approvalRequested, maxAllowedAmountCents: 10.5 }).success,
    ).toBe(false);
    expect(
      NewEventSchema.safeParse({ ...approvalDecided, originalAmountCents: 1.25 }).success,
    ).toBe(false);
    expect(NewEventSchema.safeParse({ ...approvalDecided, finalAmountCents: -5 }).success).toBe(
      false,
    );
  });
});
