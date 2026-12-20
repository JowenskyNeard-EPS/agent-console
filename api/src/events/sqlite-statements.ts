export const CREATE_EVENTS_TABLE_SQL = `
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

export const REJECT_UPDATE_SQL = `
CREATE TRIGGER IF NOT EXISTS events_reject_update
BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END
`;

export const REJECT_DELETE_SQL = `
CREATE TRIGGER IF NOT EXISTS events_reject_delete
BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END
`;

export const LAST_EVENT_SQL = `
SELECT id, type
FROM events
WHERE run_id = ?
ORDER BY id DESC
LIMIT 1
`;

export const READ_EVENTS_SQL = `
SELECT id, at, v, type, payload
FROM events
WHERE run_id = ? AND id > ?
ORDER BY id
`;

export const RUN_EXISTS_SQL = `
SELECT id
FROM events
WHERE run_id = ?
LIMIT 1
`;

export const COUNT_RUNS_SQL = `
SELECT COUNT(DISTINCT run_id) AS run_count
FROM events
`;

export const LIST_LAST_EVENTS_SQL = `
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

export const INSERT_EVENT_SQL = `
INSERT INTO events (run_id, id, at, v, type, payload)
VALUES (?, ?, ?, ?, ?, ?)
`;

// The key is run id plus tool call id, so a repeated call can never refund twice.
export const CREATE_REFUNDS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS refunds (
  refund_id TEXT NOT NULL PRIMARY KEY,
  run_id TEXT NOT NULL,
  call_id TEXT NOT NULL,
  charge_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  at TEXT NOT NULL,
  UNIQUE (run_id, call_id)
) STRICT
`;

export const REJECT_REFUND_UPDATE_SQL = `
CREATE TRIGGER IF NOT EXISTS refunds_reject_update
BEFORE UPDATE ON refunds
BEGIN
  SELECT RAISE(ABORT, 'refunds are append-only');
END
`;

export const REJECT_REFUND_DELETE_SQL = `
CREATE TRIGGER IF NOT EXISTS refunds_reject_delete
BEFORE DELETE ON refunds
BEGIN
  SELECT RAISE(ABORT, 'refunds are append-only');
END
`;

export const INSERT_REFUND_SQL = `
INSERT INTO refunds (refund_id, run_id, call_id, charge_id, amount_cents, at)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT DO NOTHING
`;

export const READ_REFUND_SQL = `
SELECT refund_id, charge_id, amount_cents
FROM refunds
WHERE run_id = ? AND call_id = ?
`;
