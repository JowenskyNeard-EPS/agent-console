import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSqliteTokenUsageStore } from '../events/sqlite-token-usage.js';
import { createDailyTokenBudget } from './daily-token-budget.js';

const DECEMBER_21 = new Date('2026-12-21T23:59:00.000Z');
const DECEMBER_22 = new Date('2026-12-22T00:01:00.000Z');

describe('daily token budget', () => {
  let directoryPath: string;
  let databasePath: string;

  beforeEach(async () => {
    directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-budget-'));
    databasePath = path.join(directoryPath, 'events.sqlite');
  });

  afterEach(async () => {
    await rm(directoryPath, { recursive: true, force: true });
  });

  it('blocks once input plus output tokens reach the limit', async () => {
    const usageStore = createSqliteTokenUsageStore({ databasePath });
    const budget = createDailyTokenBudget({
      usageStore,
      dailyTokenLimit: 1000,
      now: () => DECEMBER_21,
    });

    expect(await budget.hasRoomToday()).toBe(true);
    await budget.recordUsage({ inputTokens: 600, outputTokens: 399 });
    expect(await budget.hasRoomToday()).toBe(true);
    await budget.recordUsage({ inputTokens: 0, outputTokens: 1 });
    expect(await budget.hasRoomToday()).toBe(false);
    await usageStore.close();
  });

  it('keeps the day total after the store is closed and opened again', async () => {
    const firstStore = createSqliteTokenUsageStore({ databasePath });
    const firstBudget = createDailyTokenBudget({
      usageStore: firstStore,
      dailyTokenLimit: 1000,
      now: () => DECEMBER_21,
    });
    await firstBudget.recordUsage({ inputTokens: 800, outputTokens: 300 });
    await firstStore.close();

    const reopenedStore = createSqliteTokenUsageStore({ databasePath });
    const reopenedBudget = createDailyTokenBudget({
      usageStore: reopenedStore,
      dailyTokenLimit: 1000,
      now: () => DECEMBER_21,
    });

    expect(await reopenedBudget.hasRoomToday()).toBe(false);
    expect(await reopenedStore.readUsage('2026-12-21')).toEqual({
      inputTokens: 800,
      outputTokens: 300,
    });
    await reopenedStore.close();
  });

  it('starts fresh on the next UTC day', async () => {
    const usageStore = createSqliteTokenUsageStore({ databasePath });
    let now = DECEMBER_21;
    const budget = createDailyTokenBudget({ usageStore, dailyTokenLimit: 100, now: () => now });
    await budget.recordUsage({ inputTokens: 100, outputTokens: 0 });
    expect(await budget.hasRoomToday()).toBe(false);

    now = DECEMBER_22;
    expect(await budget.hasRoomToday()).toBe(true);
    await usageStore.close();
  });
});
