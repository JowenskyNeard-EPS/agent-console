import { describe, expect, it } from 'vitest';
import { TRANSITION_TABLE, type TransitionRow } from './run-state.js';
import { buildStateMap, expandStateMapRows } from './state-map.js';

describe('buildStateMap', () => {
  it('covers every transition table row exactly once', () => {
    const model = buildStateMap();
    const coveredRows = expandStateMapRows(model);
    expect(TRANSITION_TABLE).toHaveLength(25);
    expect(coveredRows).toHaveLength(TRANSITION_TABLE.length);
    expect(sortedRowKeys(coveredRows)).toEqual(sortedRowKeys(TRANSITION_TABLE));
    expect(uniqueCount(coveredRows)).toBe(TRANSITION_TABLE.length);
  });

  it('computes exit groups from the table', () => {
    const model = buildStateMap();
    expect(model.exitGroups).toEqual([
      { input: 'run_interrupted', to: 'interrupted' },
      { input: 'run_failed', to: 'error' },
      { input: 'run_completed', to: 'done' },
    ]);
  });

  it('changes the result when a row is removed from a copy of the table', () => {
    const tableCopy = copyTable();
    const fullModel = buildStateMap(tableCopy);
    const reducedTable = tableCopy.filter((row) => {
      return !(row.from === 'awaiting_approval' && row.input === 'run_completed');
    });
    const reducedModel = buildStateMap(reducedTable);
    expect(reducedModel).not.toEqual(fullModel);
    expect(reducedModel.exitGroups).toEqual([
      { input: 'run_interrupted', to: 'interrupted' },
      { input: 'run_failed', to: 'error' },
    ]);
    expect(reducedModel.moves).toContainEqual({
      from: 'thinking',
      to: 'done',
      inputs: ['run_completed'],
    });
  });
});

function copyTable(): TransitionRow[] {
  const tableCopy: TransitionRow[] = [];
  for (const row of TRANSITION_TABLE) {
    tableCopy.push({ from: row.from, input: row.input, to: row.to });
  }
  return tableCopy;
}

function sortedRowKeys(rows: readonly TransitionRow[]): string[] {
  const keys: string[] = [];
  for (const row of rows) {
    keys.push(`${row.from}|${row.input}|${row.to}`);
  }
  keys.sort();
  return keys;
}

function uniqueCount(rows: readonly TransitionRow[]): number {
  const keys = new Set<string>();
  for (const row of rows) {
    keys.add(`${row.from}|${row.input}|${row.to}`);
  }
  return keys.size;
}
