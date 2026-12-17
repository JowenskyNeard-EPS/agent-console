import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  EVENT_SCHEMA_VERSION,
  type NewEvent,
  type ReadEventResult,
  type StoredEvent,
} from '@console/shared';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  InvalidEventError,
  RunAlreadyExistsError,
  RunClosedError,
  RunNotFoundError,
  type EventStore,
} from './event-store.js';
import { readSqliteConnectionSettings } from './sqlite-connection.js';
import { createSqliteEventStore } from './sqlite-event-store.js';

const fixedNow = (): Date => new Date('2026-12-14T12:00:00.000Z');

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
  text: 'Looking up the charge.',
};

function probeBeginImmediateIsBusy(probe: Database.Database): boolean {
  try {
    probe.exec('BEGIN IMMEDIATE');
    probe.exec('ROLLBACK');
    return false;
  } catch (error: unknown) {
    return isSqliteBusy(error);
  }
}

function isSqliteBusy(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  return error.code === 'SQLITE_BUSY';
}

function readableEvent(result: ReadEventResult | undefined): StoredEvent {
  if (result === undefined || result.kind !== 'event') {
    throw new Error('Expected a readable event');
  }
  return result.event;
}

describe('sqlite event store', () => {
  let directoryPath: string;
  let databasePath: string;
  let store: EventStore;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-events-'));
    databasePath = path.join(directoryPath, 'events.sqlite');
    store = createSqliteEventStore({ databasePath, now: fixedNow });
  });

  afterEach(async () => {
    await store.close();
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('requires the first event to be run_started', async () => {
    await expect(store.appendEvent('run-1', modelCall)).rejects.toBeInstanceOf(RunNotFoundError);
    await expect(store.appendEvent('run-1', modelCall)).rejects.toThrow('run-1');
    expect(await store.runExists('run-1')).toBe(false);
    expect(await store.readEvents('run-1', 0)).toEqual([]);
  });

  it('numbers events 1..n per run with no gaps', async () => {
    const first = await store.appendEvent('run-a', runStarted);
    const second = await store.appendEvent('run-a', modelCall);
    const third = await store.appendEvent('run-a', tokenChunk);
    expect([first.id, second.id, third.id]).toEqual([1, 2, 3]);

    const otherRun = await store.appendEvent('run-b', runStarted);
    expect(otherRun.id).toBe(1);
    expect(await store.runExists('run-a')).toBe(true);
    expect(await store.runExists('run-missing')).toBe(false);

    const readBack = await store.readEvents('run-a', 0);
    expect(readBack.map((result) => readableEvent(result).id)).toEqual([1, 2, 3]);
  });

  it('returns only events after afterEventId', async () => {
    await store.appendEvent('run-1', runStarted);
    await store.appendEvent('run-1', modelCall);
    await store.appendEvent('run-1', tokenChunk);

    const laterEvents = await store.readEvents('run-1', 1);
    expect(laterEvents).toHaveLength(2);
    expect(readableEvent(laterEvents[0]).id).toBe(2);
    expect(readableEvent(laterEvents[1]).type).toBe('token_chunk');
    expect(await store.readEvents('run-1', 3)).toEqual([]);
  });

  it('closes the run after each terminal event type', async () => {
    const terminalEvents: NewEvent[] = [
      {
        type: 'run_completed',
        outcome: 'refund_issued',
        summary: 'Refund of $48.00 issued (mock).',
      },
      { type: 'run_failed', errorCode: 'model_down', message: 'The model failed.' },
      { type: 'run_interrupted', reason: 'server_restart' },
    ];

    for (const [index, terminalEvent] of terminalEvents.entries()) {
      const runId = `run-${index + 1}`;
      await store.appendEvent(runId, runStarted);
      await store.appendEvent(runId, terminalEvent);
      await expect(store.appendEvent(runId, modelCall)).rejects.toBeInstanceOf(RunClosedError);
      await expect(store.appendEvent(runId, modelCall)).rejects.toThrow(runId);
    }
  });

  it('rejects a second run_started for the same run', async () => {
    await store.appendEvent('run-1', runStarted);
    await expect(store.appendEvent('run-1', runStarted)).rejects.toBeInstanceOf(
      RunAlreadyExistsError,
    );
    await expect(store.appendEvent('run-1', runStarted)).rejects.toThrow('run-1');
  });

  it('rejects an invalid event and writes nothing', async () => {
    // The schema must reject a field the NewEvent type already excludes.
    const invalidEvent = {
      ...runStarted,
      extraField: 'no',
    } as NewEvent;

    await expect(store.appendEvent('run-1', invalidEvent)).rejects.toBeInstanceOf(
      InvalidEventError,
    );
    await expect(store.appendEvent('run-1', invalidEvent)).rejects.toThrow('run-1');
    expect(await store.runExists('run-1')).toBe(false);
    expect(await store.readEvents('run-1', 0)).toEqual([]);
  });

  it('rejects update and delete through a second connection', async () => {
    await store.appendEvent('run-1', runStarted);
    const secondConnection = new Database(databasePath);
    try {
      expect(() => {
        secondConnection
          .prepare('UPDATE events SET payload = ? WHERE run_id = ?')
          .run('{}', 'run-1');
      }).toThrow(/events are append-only/);
      expect(() => {
        secondConnection.prepare('DELETE FROM events WHERE run_id = ?').run('run-1');
      }).toThrow(/events are append-only/);
    } finally {
      secondConnection.close();
    }

    const readBack = await store.readEvents('run-1', 0);
    expect(readBack).toHaveLength(1);
    expect(readableEvent(readBack[0]).type).toBe('run_started');
  });

  it('returns corrupted rows as unreadable and keeps the valid events', async () => {
    await store.appendEvent('run-1', runStarted);
    await store.appendEvent('run-1', modelCall);
    const secondConnection = new Database(databasePath);
    const insertRow = secondConnection.prepare(
      'INSERT INTO events (run_id, id, at, v, type, payload) VALUES (?, ?, ?, ?, ?, ?)',
    );
    try {
      insertRow.run('run-1', 3, '2026-12-14T12:00:00.000Z', 1, 'token_chunk', '{');
      insertRow.run('run-1', 4, '2026-12-14T12:00:00.000Z', 1, 'not_a_real_event', '{}');
      insertRow.run(
        'run-1',
        5,
        '2026-12-14T12:00:00.000Z',
        2,
        'token_chunk',
        JSON.stringify({ callId: 'call-1', text: 'skipped' }),
      );
      insertRow.run(
        'run-1',
        6,
        '2026-12-14T12:00:00.000Z',
        1,
        'token_chunk',
        JSON.stringify({ callId: 'call-1', text: 'still here' }),
      );
    } finally {
      secondConnection.close();
    }

    const readBack = await store.readEvents('run-1', 0);
    expect(readBack).toHaveLength(6);
    expect(readableEvent(readBack[0]).type).toBe('run_started');
    expect(readableEvent(readBack[1]).type).toBe('model_call');
    expect(readBack[2]).toMatchObject({
      kind: 'unreadable',
      unreadable: { id: 3, rawPayload: '{' },
    });
    expect(readBack[3]).toMatchObject({
      kind: 'unreadable',
      unreadable: { id: 4 },
    });
    expect(readBack[4]).toMatchObject({
      kind: 'unreadable',
      unreadable: { id: 5 },
    });
    const trailingEvent = readableEvent(readBack[5]);
    expect(trailingEvent.id).toBe(6);
    expect(trailingEvent.type).toBe('token_chunk');
    if (trailingEvent.type !== 'token_chunk') {
      throw new Error('Expected a token_chunk event');
    }
    expect(trailingEvent.text).toBe('still here');
  });

  it('keeps the row envelope when the payload repeats id and runId', async () => {
    await store.appendEvent('run-real', runStarted);
    const secondConnection = new Database(databasePath);
    const payload = JSON.stringify({
      callId: 'call-1',
      text: 'kept',
      id: 7,
      runId: 'other',
    });
    try {
      secondConnection
        .prepare('INSERT INTO events (run_id, id, at, v, type, payload) VALUES (?, ?, ?, ?, ?, ?)')
        .run('run-real', 2, '2026-12-14T12:00:00.000Z', 1, 'token_chunk', payload);
    } finally {
      secondConnection.close();
    }
    const readBack = await store.readEvents('run-real', 0);
    const storedEvent = readableEvent(readBack[1]);
    expect(storedEvent.id).toBe(2);
    expect(storedEvent.runId).toBe('run-real');
    if (storedEvent.type !== 'token_chunk') {
      throw new Error('Expected a token_chunk event');
    }
    expect(storedEvent.text).toBe('kept');
  });

  it('reads the same events after the file is closed and reopened', async () => {
    const storedEvent = await store.appendEvent('run-1', runStarted);
    await store.appendEvent('run-1', modelCall);
    const beforeClose = await store.readEvents('run-1', 0);
    await store.close();

    store = createSqliteEventStore({ databasePath, now: fixedNow });
    const afterOpen = await store.readEvents('run-1', 0);
    expect(afterOpen).toEqual(beforeClose);
    expect(readableEvent(afterOpen[0])).toEqual(storedEvent);
  });

  it('round-trips every event type', async () => {
    const samples: NewEvent[] = [
      runStarted,
      modelCall,
      tokenChunk,
      {
        type: 'tool_call',
        callId: 'call-2',
        toolName: 'lookup_charge',
        arguments: { chargeId: 'ch_1042' },
      },
      {
        type: 'tool_result',
        callId: 'call-2',
        toolName: 'lookup_charge',
        ok: true,
        output: { chargeId: 'ch_1042', amountCents: 4800 },
        errorMessage: null,
      },
      {
        type: 'approval_requested',
        approvalId: 'approval-1',
        callId: 'call-3',
        chargeId: 'ch_1042',
        proposedAmountCents: 4800,
        maxAllowedAmountCents: 4800,
        policySummary: 'Within 60 days. Refund allowed up to $48.00.',
        agentReasoning: 'The customer was charged twice.',
      },
      {
        type: 'approval_decided',
        approvalId: 'approval-1',
        decision: 'approved',
        edited: true,
        originalAmountCents: 4800,
        finalAmountCents: 2400,
        rejectionReason: null,
      },
      { type: 'run_interrupted', reason: 'user_stop' },
      { type: 'run_failed', errorCode: 'model_down', message: 'The model failed.' },
      {
        type: 'run_completed',
        outcome: 'refund_issued',
        summary: 'Refund of $48.00 issued (mock).',
      },
      {
        type: 'guard_flagged',
        callId: 'call-2',
        guardName: 'injection_suspected',
        detail: 'Text inside a tool result tried to change the task.',
      },
    ];

    for (const [index, sample] of samples.entries()) {
      const runId = `run-round-trip-${index + 1}`;
      if (sample.type === 'run_started') {
        const storedEvent = await store.appendEvent(runId, sample);
        const readBack = await store.readEvents(runId, 0);
        expect(readBack).toHaveLength(1);
        expect(readableEvent(readBack[0])).toEqual(storedEvent);
        continue;
      }
      await store.appendEvent(runId, runStarted);
      const storedEvent = await store.appendEvent(runId, sample);
      const readBack = await store.readEvents(runId, 0);
      expect(readBack).toHaveLength(2);
      expect(readableEvent(readBack[1])).toEqual(storedEvent);
    }
  });

  it('counts stored runs and lists runs that are still open', async () => {
    expect(await store.countRuns()).toBe(0);
    expect(await store.listOpenRunIds()).toEqual([]);

    await store.appendEvent('run-open', runStarted);
    await store.appendEvent('run-open', modelCall);
    await store.appendEvent('run-done', runStarted);
    await store.appendEvent('run-done', {
      type: 'run_failed',
      errorCode: 'model_down',
      message: 'The model failed.',
    });

    expect(await store.countRuns()).toBe(2);
    expect(await store.listOpenRunIds()).toEqual(['run-open']);
  });

  it('uses wal, full synchronous, a 5000 ms busy timeout, and immediate appends', async () => {
    expect(readSqliteConnectionSettings(store)).toEqual({
      journalMode: 'wal',
      synchronous: 2,
      busyTimeoutMs: 5000,
    });

    await store.close();
    const probe = new Database(databasePath);
    probe.pragma('busy_timeout = 0');
    let appendHeldWriteLock = false;
    store = createSqliteEventStore({
      databasePath,
      now: () => {
        appendHeldWriteLock = probeBeginImmediateIsBusy(probe);
        return fixedNow();
      },
    });
    try {
      await store.appendEvent('run-lock', runStarted);
    } finally {
      probe.close();
    }
    expect(appendHeldWriteLock).toBe(true);
  });

  it('stores schema version 1 on every event', async () => {
    await store.appendEvent('run-1', runStarted);
    await store.appendEvent('run-1', modelCall);
    await store.appendEvent('run-1', tokenChunk);
    const readBack = await store.readEvents('run-1', 0);
    for (const result of readBack) {
      expect(readableEvent(result).v).toBe(1);
      expect(readableEvent(result).v).toBe(EVENT_SCHEMA_VERSION);
    }
  });
});
