import Database from 'better-sqlite3';
import type { EventStore } from './event-store.js';

type SqliteDatabase = Database.Database;

export type SqliteConnectionSettings = {
  journalMode: string;
  synchronous: number;
  busyTimeoutMs: number;
};

// synchronous and busy_timeout live on the connection, not in the database file.
const openDatabases = new WeakMap<EventStore, SqliteDatabase>();

export function rememberSqliteDatabase(eventStore: EventStore, database: SqliteDatabase): void {
  openDatabases.set(eventStore, database);
}

export function readSqliteConnectionSettings(
  eventStore: EventStore,
): SqliteConnectionSettings | undefined {
  const database = openDatabases.get(eventStore);
  if (database === undefined) {
    return undefined;
  }
  return {
    journalMode: String(database.pragma('journal_mode', { simple: true })),
    synchronous: Number(database.pragma('synchronous', { simple: true })),
    busyTimeoutMs: Number(database.pragma('busy_timeout', { simple: true })),
  };
}
