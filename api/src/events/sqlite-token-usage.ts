import Database from 'better-sqlite3';
import type { TokenUsage } from '../agent/spend-limits.js';

// One row per UTC day. Survives a restart, so the daily budget cannot be reset by redeploying.
const CREATE_TOKEN_USAGE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS token_usage (
  usage_day TEXT NOT NULL PRIMARY KEY,
  input_tokens INTEGER NOT NULL CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL CHECK (output_tokens >= 0)
) STRICT
`;

const READ_USAGE_SQL = `
SELECT input_tokens, output_tokens
FROM token_usage
WHERE usage_day = ?
`;

const ADD_USAGE_SQL = `
INSERT INTO token_usage (usage_day, input_tokens, output_tokens)
VALUES (?, ?, ?)
ON CONFLICT (usage_day) DO UPDATE SET
  input_tokens = input_tokens + excluded.input_tokens,
  output_tokens = output_tokens + excluded.output_tokens
`;

type TokenUsageRow = {
  input_tokens: number;
  output_tokens: number;
};

export type TokenUsageStore = {
  readUsage(usageDay: string): Promise<TokenUsage>;
  addUsage(usageDay: string, usage: TokenUsage): Promise<void>;
  close(): Promise<void>;
};

export function createSqliteTokenUsageStore(options: { databasePath: string }): TokenUsageStore {
  const database = new Database(options.databasePath);
  database.pragma('journal_mode = WAL');
  database.pragma('synchronous = FULL');
  database.pragma('busy_timeout = 5000');
  database.exec(CREATE_TOKEN_USAGE_TABLE_SQL);
  const readStatement = database.prepare<[string], TokenUsageRow>(READ_USAGE_SQL);
  const addStatement = database.prepare<[string, number, number]>(ADD_USAGE_SQL);
  return {
    readUsage(usageDay: string): Promise<TokenUsage> {
      return runSafely(() => readUsageRow(readStatement.get(usageDay)));
    },
    addUsage(usageDay: string, usage: TokenUsage): Promise<void> {
      return runSafely(() => {
        addStatement.run(usageDay, usage.inputTokens, usage.outputTokens);
      });
    },
    close(): Promise<void> {
      return runSafely(() => {
        if (database.open) {
          database.close();
        }
      });
    },
  };
}

function readUsageRow(row: TokenUsageRow | undefined): TokenUsage {
  if (row === undefined) {
    return { inputTokens: 0, outputTokens: 0 };
  }
  return { inputTokens: row.input_tokens, outputTokens: row.output_tokens };
}

// Generic on purpose: it only passes the operation's own return type through.
function runSafely<Result>(operation: () => Result): Promise<Result> {
  try {
    return Promise.resolve(operation());
  } catch (error) {
    if (error instanceof Error) {
      return Promise.reject(error);
    }
    return Promise.reject(new Error('Token usage store operation failed'));
  }
}
