import {
  isActiveRunState,
  RUN_UI_STATES,
  TRANSITION_TABLE,
  type RunUiState,
  type TransitionInput,
  type TransitionRow,
} from './run-state.js';

export type StateMove = {
  from: RunUiState;
  to: RunUiState;
  inputs: TransitionInput[];
};

export type StateStay = {
  state: RunUiState;
  inputs: TransitionInput[];
};

export type ExitGroup = {
  input: TransitionInput;
  to: RunUiState;
};

export type StateMapModel = {
  moves: StateMove[];
  stays: StateStay[];
  exitGroups: ExitGroup[];
};

export function buildStateMap(table: readonly TransitionRow[] = TRANSITION_TABLE): StateMapModel {
  const exitGroups = findExitGroups(table);
  return {
    moves: findMoves(table, exitGroups),
    stays: findStays(table),
    exitGroups,
  };
}

export function expandStateMapRows(model: StateMapModel): TransitionRow[] {
  const rows: TransitionRow[] = [];
  appendMoveRows(rows, model.moves);
  appendStayRows(rows, model.stays);
  appendExitRows(rows, model.exitGroups);
  return rows;
}

function findExitGroups(table: readonly TransitionRow[]): ExitGroup[] {
  const activeStates = listActiveStates();
  const firstActiveState = activeStates[0];
  if (firstActiveState === undefined) {
    return [];
  }
  const exitGroups: ExitGroup[] = [];
  const firstRows = rowsFrom(table, firstActiveState);
  for (const row of firstRows) {
    if (row.from === row.to) {
      continue;
    }
    if (isExitFromEveryActiveState(table, activeStates, row.input, row.to)) {
      exitGroups.push({ input: row.input, to: row.to });
    }
  }
  return exitGroups;
}

function findMoves(table: readonly TransitionRow[], exitGroups: readonly ExitGroup[]): StateMove[] {
  const moves: StateMove[] = [];
  for (const row of table) {
    if (row.from === row.to) {
      continue;
    }
    if (isExitGroupRow(row, exitGroups)) {
      continue;
    }
    addMoveInput(moves, row);
  }
  return moves;
}

function findStays(table: readonly TransitionRow[]): StateStay[] {
  const stays: StateStay[] = [];
  for (const state of RUN_UI_STATES) {
    const inputs = stayInputsFor(table, state);
    if (inputs.length === 0) {
      continue;
    }
    stays.push({ state, inputs });
  }
  return stays;
}

function listActiveStates(): RunUiState[] {
  const activeStates: RunUiState[] = [];
  for (const state of RUN_UI_STATES) {
    if (isActiveRunState(state)) {
      activeStates.push(state);
    }
  }
  return activeStates;
}

function rowsFrom(table: readonly TransitionRow[], from: RunUiState): TransitionRow[] {
  const rows: TransitionRow[] = [];
  for (const row of table) {
    if (row.from === from) {
      rows.push(row);
    }
  }
  return rows;
}

function isExitFromEveryActiveState(
  table: readonly TransitionRow[],
  activeStates: readonly RunUiState[],
  input: TransitionInput,
  to: RunUiState,
): boolean {
  for (const state of activeStates) {
    if (!hasRow(table, state, input, to)) {
      return false;
    }
  }
  return true;
}

function hasRow(
  table: readonly TransitionRow[],
  from: RunUiState,
  input: TransitionInput,
  to: RunUiState,
): boolean {
  for (const row of table) {
    if (row.from === from && row.input === input && row.to === to) {
      return true;
    }
  }
  return false;
}

function isExitGroupRow(row: TransitionRow, exitGroups: readonly ExitGroup[]): boolean {
  if (!isActiveRunState(row.from)) {
    return false;
  }
  for (const exitGroup of exitGroups) {
    if (exitGroup.input === row.input && exitGroup.to === row.to) {
      return true;
    }
  }
  return false;
}

function addMoveInput(moves: StateMove[], row: TransitionRow): void {
  for (const move of moves) {
    if (move.from === row.from && move.to === row.to) {
      move.inputs.push(row.input);
      return;
    }
  }
  moves.push({ from: row.from, to: row.to, inputs: [row.input] });
}

function stayInputsFor(table: readonly TransitionRow[], state: RunUiState): TransitionInput[] {
  const inputs: TransitionInput[] = [];
  for (const row of table) {
    if (row.from === state && row.to === state) {
      inputs.push(row.input);
    }
  }
  return inputs;
}

function appendMoveRows(rows: TransitionRow[], moves: readonly StateMove[]): void {
  for (const move of moves) {
    for (const input of move.inputs) {
      rows.push({ from: move.from, input, to: move.to });
    }
  }
}

function appendStayRows(rows: TransitionRow[], stays: readonly StateStay[]): void {
  for (const stay of stays) {
    for (const input of stay.inputs) {
      rows.push({ from: stay.state, input, to: stay.state });
    }
  }
}

function appendExitRows(rows: TransitionRow[], exitGroups: readonly ExitGroup[]): void {
  const activeStates = listActiveStates();
  for (const exitGroup of exitGroups) {
    for (const state of activeStates) {
      rows.push({ from: state, input: exitGroup.input, to: exitGroup.to });
    }
  }
}
