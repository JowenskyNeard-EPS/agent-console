import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type NewEvent } from '@console/shared';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RefundMismatchError, type EventStore } from '../events/event-store.js';
import { createSqliteEventStore } from '../events/sqlite-event-store.js';
import { NO_APPROVAL_MESSAGE, issueApprovedRefund } from './issue-refund.js';

const runId = 'run-refund';

const approvalRequested: NewEvent = {
  type: 'approval_requested',
  approvalId: 'approval_call_3',
  callId: 'call_3',
  chargeId: 'ch_1042',
  proposedAmountCents: 4800,
  maxAllowedAmountCents: 4800,
  policySummary: 'Within 60 days. Refund allowed up to $48.00.',
  agentReasoning: 'I propose a refund of $48.00.',
};

function approvedDecision(finalAmountCents: number): NewEvent {
  return {
    type: 'approval_decided',
    approvalId: 'approval_call_3',
    decision: 'approved',
    edited: finalAmountCents !== 4800,
    originalAmountCents: 4800,
    finalAmountCents,
    rejectionReason: null,
  };
}

const rejectedDecision: NewEvent = {
  type: 'approval_decided',
  approvalId: 'approval_call_3',
  decision: 'rejected',
  edited: false,
  originalAmountCents: 4800,
  finalAmountCents: null,
  rejectionReason: null,
};

describe('issue_refund gate', () => {
  let directoryPath: string;
  let databasePath: string;
  let store: EventStore;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-refund-'));
    databasePath = path.join(directoryPath, 'events.sqlite');
    store = createSqliteEventStore({ databasePath });
    await store.appendEvent(runId, {
      type: 'run_started',
      scenarioId: 'duplicate_charge',
      mode: 'demo',
      retryOf: null,
    });
  });

  afterEach(async () => {
    await store.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  function issue(callId: string, chargeId: string) {
    return issueApprovedRefund({ eventStore: store, runId, callId, chargeId });
  }

  it('refuses without any approval event and records no refund', async () => {
    expect(await issue('call_3', 'ch_1042')).toEqual({
      ok: false,
      errorMessage: NO_APPROVAL_MESSAGE,
    });
    expect(countRefundRows(databasePath)).toBe(0);
  });

  it('refuses when the approval was only requested or was rejected', async () => {
    await store.appendEvent(runId, approvalRequested);
    expect((await issue('call_3', 'ch_1042')).ok).toBe(false);
    await store.appendEvent(runId, rejectedDecision);
    expect((await issue('call_3', 'ch_1042')).ok).toBe(false);
    expect(countRefundRows(databasePath)).toBe(0);
  });

  it('refuses a different tool call or a different charge', async () => {
    await store.appendEvent(runId, approvalRequested);
    await store.appendEvent(runId, approvedDecision(4800));
    expect((await issue('call_other', 'ch_1042')).ok).toBe(false);
    expect((await issue('call_3', 'ch_5200')).ok).toBe(false);
    expect(countRefundRows(databasePath)).toBe(0);
  });

  it('refuses an approved amount above the policy maximum', async () => {
    await store.appendEvent(runId, approvalRequested);
    await store.appendEvent(runId, approvedDecision(4801));
    expect((await issue('call_3', 'ch_1042')).ok).toBe(false);
    expect(countRefundRows(databasePath)).toBe(0);
  });

  it('refunds the approved amount once and repeats the same record', async () => {
    await store.appendEvent(runId, approvalRequested);
    await store.appendEvent(runId, approvedDecision(3000));
    const expected = {
      ok: true,
      output: {
        refundId: `refund_${runId}_call_3`,
        chargeId: 'ch_1042',
        amountCents: 3000,
        mock: true,
      },
    };
    expect(await issue('call_3', 'ch_1042')).toEqual(expected);
    expect(await issue('call_3', 'ch_1042')).toEqual(expected);
    expect(countRefundRows(databasePath)).toBe(1);
  });

  it('enforces one refund per run and call in the database', async () => {
    const first = await store.recordRefund({
      runId,
      callId: 'call_3',
      chargeId: 'ch_1042',
      amountCents: 4800,
    });
    expect(first.isNewRefund).toBe(true);
    const repeat = await store.recordRefund({
      runId,
      callId: 'call_3',
      chargeId: 'ch_1042',
      amountCents: 4800,
    });
    expect(repeat).toEqual({ ...first, isNewRefund: false });
    await expect(
      store.recordRefund({ runId, callId: 'call_3', chargeId: 'ch_1042', amountCents: 100 }),
    ).rejects.toBeInstanceOf(RefundMismatchError);
    const secondConnection = new Database(databasePath);
    try {
      expect(() => {
        secondConnection
          .prepare(
            'INSERT INTO refunds (refund_id, run_id, call_id, charge_id, amount_cents, at) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .run('refund_other', runId, 'call_3', 'ch_1042', 4800, '2026-12-14T12:00:00.000Z');
      }).toThrow(/UNIQUE/);
      expect(() => {
        secondConnection.prepare('DELETE FROM refunds').run();
      }).toThrow(/refunds are append-only/);
    } finally {
      secondConnection.close();
    }
    expect(countRefundRows(databasePath)).toBe(1);
  });
});

function countRefundRows(databasePath: string): number {
  const connection = new Database(databasePath, { readonly: true });
  try {
    const row = connection
      .prepare<[], { refund_count: number }>('SELECT COUNT(*) AS refund_count FROM refunds')
      .get();
    return row?.refund_count ?? 0;
  } finally {
    connection.close();
  }
}
