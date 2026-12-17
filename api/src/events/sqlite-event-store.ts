import {
  EVENT_SCHEMA_VERSION,
  NewEventSchema,
  isTerminalEventType,
  parseStoredEvent,
  type NewEvent,
  type ReadEventResult,
  type StoredEvent,
} from '@console/shared';
import Database from 'better-sqlite3';
import {
  InvalidEventError,
  RunAlreadyExistsError,
  RunClosedError,
  RunNotFoundError,
  type EventStore,
} from './event-store.js';
import { rememberSqliteDatabase } from './sqlite-connection.js';

const CREATE_EVENTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS events (
  run_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  at TEXT NOT NULL,
  v INTEGER NOT NULL,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (run_id, id)
) STRICT
`;

const REJECT_UPDATE_SQL = `
CREATE TRIGGER IF NOT EXISTS events_reject_update
BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END
`;

const REJECT_DELETE_SQL = `
CREATE TRIGGER IF NOT EXISTS events_reject_delete
BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END
`;

const LAST_EVENT_SQL = `
SELECT id, type
FROM events
WHERE run_id = ?
ORDER BY id DESC
LIMIT 1
`;

const READ_EVENTS_SQL = `
SELECT id, at, v, type, payload
FROM events
WHERE run_id = ? AND id > ?
ORDER BY id
`;

const RUN_EXISTS_SQL = `
SELECT id
FROM events
WHERE run_id = ?
LIMIT 1
`;

const COUNT_RUNS_SQL = `
SELECT COUNT(DISTINCT run_id) AS run_count
FROM events
`;

const LIST_LAST_EVENTS_SQL = `
SELECT event_row.run_id AS run_id, event_row.type AS type
FROM events AS event_row
INNER JOIN (
  SELECT run_id, MAX(id) AS max_id
  FROM events
  GROUP BY run_id
) AS last_event
  ON event_row.run_id = last_event.run_id
 AND event_row.id = last_event.max_id
ORDER BY event_row.run_id
`;

const INSERT_EVENT_SQL = `
INSERT INTO events (run_id, id, at, v, type, payload)
VALUES (?, ?, ?, ?, ?, ?)
`;

type LastEventRow = {
  id: number;
  type: string;
};

type StoredEventRow = {
  id: number;
  at: string;
  v: number;
  type: string;
  payload: string;
};

type RunCountRow = {
  run_count: number;
};

type LastEventTypeRow = {
  run_id: string;
  type: string;
};

type EventDatabase = Database.Database;

type AppendInTransaction = ((runId: string, newEvent: NewEvent) => StoredEvent) & {
  immediate(runId: string, newEvent: NewEvent): StoredEvent;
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

function openRunIdsFrom(rows: LastEventTypeRow[]): string[] {
  const openRunIds: string[] = [];
  for (const row of rows) {
    if (!isTerminalEventType(row.type)) {
      openRunIds.push(row.run_id);
    }
  }
  return openRunIds;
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

function parseNewEvent(runId: string, newEvent: NewEvent): NewEvent {
  const parsed = NewEventSchema.safeParse(newEvent);
  if (!parsed.success) {
    throw new InvalidEventError(runId, parsed.error.message);
  }
  return parsed.data;
}

function storedEventFrom(
  runId: string,
  eventId: number,
  storedAt: string,
  newEvent: NewEvent,
): StoredEvent {
  const parsed = parseStoredEvent({
    v: EVENT_SCHEMA_VERSION,
    runId,
    id: eventId,
    at: storedAt,
    ...newEvent,
  });
  if (!parsed.ok) {
    throw new InvalidEventError(runId, parsed.reason);
  }
  return parsed.event;
}

function readStoredEventRow(runId: string, row: StoredEventRow): ReadEventResult {
  try {
    return parseStoredEventRow(runId, row);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unreadable event';
    return unreadableResult(row.id, row.payload, reason);
  }
}

function parseStoredEventRow(runId: string, row: StoredEventRow): ReadEventResult {
  const payload = parsePayloadObject(row.payload);
  if (!payload.ok) {
    return unreadableResult(row.id, row.payload, payload.reason);
  }
  // A stored payload is untrusted and may repeat envelope keys. The row wins.
  const rawEvent = {
    ...payload.body,
    v: row.v,
    runId,
    id: row.id,
    at: row.at,
    type: row.type,
  };
  const parsed = parseStoredEvent(rawEvent);
  if (!parsed.ok) {
    return unreadableResult(row.id, row.payload, parsed.reason);
  }
  return { kind: 'event', event: parsed.event };
}

function parsePayloadObject(
  payload: string,
): { ok: true; body: Record<string, unknown> } | { ok: false; reason: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload) as unknown;
  } catch {
    return { ok: false, reason: 'Payload is not valid JSON' };
  }
  if (!isJsonObject(parsed)) {
    return { ok: false, reason: 'Payload is not a JSON object' };
  }
  return { ok: true, body: parsed };
}

// Payload keys depend on the event type, so the parsed body is an open record.
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function unreadableResult(eventId: number, rawPayload: string, reason: string): ReadEventResult {
  return {
    kind: 'unreadable',
    unreadable: {
      id: eventId,
      rawPayload,
      reason,
    },
  };
}

// The payload is all fields except type.
function payloadJson(newEvent: NewEvent): string {
  const body: Record<string, unknown> = {};
  for (const [fieldName, fieldValue] of Object.entries(newEvent)) {
    if (fieldName !== 'type') {
      body[fieldName] = fieldValue;
    }
  }
  return JSON.stringify(body);
}
