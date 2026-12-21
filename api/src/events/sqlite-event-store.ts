import {
  EVENT_SCHEMA_VERSION,
  isTerminalEventType,
  type NewEvent,
  type ReadEventResult,
  type StoredEvent,
} from '@console/shared';
import Database from 'better-sqlite3';
import {
  RefundMismatchError,
  RunAlreadyExistsError,
  RunClosedError,
  RunNotFoundError,
  type EventStore,
  type RefundRecord,
  type RefundRequest,
} from './event-store.js';
import { rememberSqliteDatabase } from './sqlite-connection.js';
import {
  openRunIdsFrom,
  parseNewEvent,
  payloadJson,
  readStoredEventRow,
  storedEventFrom,
  type LastEventRow,
  type LastEventTypeRow,
  type RefundRow,
  type RunCountRow,
  type StoredEventRow,
} from './sqlite-event-rows.js';
import {
  COUNT_RUNS_SQL,
  CREATE_EVENTS_TABLE_SQL,
  CREATE_REFUNDS_TABLE_SQL,
  INSERT_EVENT_SQL,
  INSERT_REFUND_SQL,
  LAST_EVENT_SQL,
  LIST_LAST_EVENTS_SQL,
  READ_EVENTS_SQL,
  READ_REFUND_SQL,
  REJECT_DELETE_SQL,
  REJECT_REFUND_DELETE_SQL,
  REJECT_REFUND_UPDATE_SQL,
  REJECT_UPDATE_SQL,
  RUN_EXISTS_SQL,
} from './sqlite-statements.js';

type EventDatabase = Database.Database;

type AppendInTransaction = ((runId: string, newEvent: NewEvent) => StoredEvent) & {
  immediate(runId: string, newEvent: NewEvent): StoredEvent;
};

type RecordRefundInTransaction = ((request: RefundRequest) => RefundRecord) & {
  immediate(request: RefundRequest): RefundRecord;
};

export function createSqliteEventStore(options: {
  databasePath: string;
  now?: () => Date;
}): EventStore {
  const database = new Database(options.databasePath);
  const now = options.now ?? defaultNow;
  return new SqliteEventStore(database, now);
}

class SqliteEventStore implements EventStore {
  private readonly database: EventDatabase;
  private readonly now: () => Date;
  private readonly appendInTransaction: AppendInTransaction;
  private readonly recordRefundInTransaction: RecordRefundInTransaction;
  private readonly insertRefundStatement: Database.Statement<
    [string, string, string, string, number, string]
  >;
  private readonly readRefundStatement: Database.Statement<[string, string], RefundRow>;
  private readonly lastEventStatement: Database.Statement<[string], LastEventRow>;
  private readonly readEventsStatement: Database.Statement<[string, number], StoredEventRow>;
  private readonly runExistsStatement: Database.Statement<[string], { id: number }>;
  private readonly countRunsStatement: Database.Statement<[], RunCountRow>;
  private readonly listLastEventsStatement: Database.Statement<[], LastEventTypeRow>;
  private readonly insertEventStatement: Database.Statement<
    [string, number, string, number, string, string]
  >;

  constructor(database: EventDatabase, now: () => Date) {
    this.database = database;
    this.now = now;
    database.pragma('journal_mode = WAL');
    database.pragma('synchronous = FULL');
    database.pragma('busy_timeout = 5000');
    database.exec(CREATE_EVENTS_TABLE_SQL);
    database.exec(REJECT_UPDATE_SQL);
    database.exec(REJECT_DELETE_SQL);
    database.exec(CREATE_REFUNDS_TABLE_SQL);
    database.exec(REJECT_REFUND_UPDATE_SQL);
    database.exec(REJECT_REFUND_DELETE_SQL);
    this.insertRefundStatement =
      database.prepare<[string, string, string, string, number, string]>(INSERT_REFUND_SQL);
    this.readRefundStatement = database.prepare<[string, string], RefundRow>(READ_REFUND_SQL);
    this.recordRefundInTransaction = database.transaction(
      (request: RefundRequest): RefundRecord => {
        return this.insertRefund(request);
      },
    );
    this.lastEventStatement = database.prepare<[string], LastEventRow>(LAST_EVENT_SQL);
    this.readEventsStatement = database.prepare<[string, number], StoredEventRow>(READ_EVENTS_SQL);
    this.runExistsStatement = database.prepare<[string], { id: number }>(RUN_EXISTS_SQL);
    this.countRunsStatement = database.prepare<[], RunCountRow>(COUNT_RUNS_SQL);
    this.listLastEventsStatement = database.prepare<[], LastEventTypeRow>(LIST_LAST_EVENTS_SQL);
    this.insertEventStatement =
      database.prepare<[string, number, string, number, string, string]>(INSERT_EVENT_SQL);
    this.appendInTransaction = database.transaction(
      (runId: string, newEvent: NewEvent): StoredEvent => {
        return this.insertEvent(runId, newEvent);
      },
    );
    rememberSqliteDatabase(this, database);
  }

  appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent> {
    try {
      const storedEvent = this.appendInTransaction.immediate(runId, newEvent);
      return Promise.resolve(storedEvent);
    } catch (error) {
      return rejectWithError(error);
    }
  }

  readEvents(runId: string, afterEventId: number): Promise<ReadEventResult[]> {
    try {
      const rows = this.readEventsStatement.all(runId, afterEventId);
      const results: ReadEventResult[] = [];
      for (const row of rows) {
        results.push(readStoredEventRow(runId, row));
      }
      return Promise.resolve(results);
    } catch (error) {
      return rejectWithError(error);
    }
  }

  runExists(runId: string): Promise<boolean> {
    try {
      const row = this.runExistsStatement.get(runId);
      return Promise.resolve(row !== undefined);
    } catch (error) {
      return rejectWithError(error);
    }
  }

  countRuns(): Promise<number> {
    try {
      const row = this.countRunsStatement.get();
      return Promise.resolve(row?.run_count ?? 0);
    } catch (error) {
      return rejectWithError(error);
    }
  }

  listOpenRunIds(): Promise<string[]> {
    try {
      return Promise.resolve(openRunIdsFrom(this.listLastEventsStatement.all()));
    } catch (error) {
      return rejectWithError(error);
    }
  }

  recordRefund(request: RefundRequest): Promise<RefundRecord> {
    try {
      return Promise.resolve(this.recordRefundInTransaction.immediate(request));
    } catch (error) {
      return rejectWithError(error);
    }
  }

  close(): Promise<void> {
    try {
      if (this.database.open) {
        this.database.close();
      }
      return Promise.resolve();
    } catch (error) {
      return rejectWithError(error);
    }
  }

  private insertEvent(runId: string, newEvent: NewEvent): StoredEvent {
    const validEvent = parseNewEvent(runId, newEvent);
    const nextEventId = this.allocateEventId(runId, validEvent.type);
    const storedAt = this.now().toISOString();
    this.insertEventStatement.run(
      runId,
      nextEventId,
      storedAt,
      EVENT_SCHEMA_VERSION,
      validEvent.type,
      payloadJson(validEvent),
    );
    return storedEventFrom(runId, nextEventId, storedAt, validEvent);
  }

  private insertRefund(request: RefundRequest): RefundRecord {
    const refundId = `refund_${request.runId}_${request.callId}`;
    const insertResult = this.insertRefundStatement.run(
      refundId,
      request.runId,
      request.callId,
      request.chargeId,
      request.amountCents,
      this.now().toISOString(),
    );
    const row = this.readRefundStatement.get(request.runId, request.callId);
    if (row === undefined) {
      throw new Error('Refund row was not stored');
    }
    if (row.charge_id !== request.chargeId || row.amount_cents !== request.amountCents) {
      throw new RefundMismatchError(row.refund_id);
    }
    return {
      refundId: row.refund_id,
      chargeId: row.charge_id,
      amountCents: row.amount_cents,
      isNewRefund: insertResult.changes === 1,
    };
  }

  private allocateEventId(runId: string, eventType: string): number {
    const lastEvent = this.lastEventStatement.get(runId);
    if (lastEvent === undefined) {
      if (eventType !== 'run_started') {
        throw new RunNotFoundError(runId);
      }
      return 1;
    }
    if (eventType === 'run_started') {
      throw new RunAlreadyExistsError(runId);
    }
    if (isTerminalEventType(lastEvent.type)) {
      throw new RunClosedError(runId);
    }
    return lastEvent.id + 1;
  }
}

function defaultNow(): Date {
  return new Date();
}

function rejectWithError(error: unknown): Promise<never> {
  if (error instanceof Error) {
    return Promise.reject(error);
  }
  return Promise.reject(new Error('Event store operation failed'));
}
