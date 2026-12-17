import type { NewEvent, ReadEventResult, StoredEvent } from '@console/shared';

export interface EventStore {
  appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent>;
  readEvents(runId: string, afterEventId: number): Promise<ReadEventResult[]>;
  runExists(runId: string): Promise<boolean>;
  countRuns(): Promise<number>;
  listOpenRunIds(): Promise<string[]>;
  close(): Promise<void>;
}

export class RunNotFoundError extends Error {
  constructor(runId: string) {
    super(`Run ${runId} was not found`);
    this.name = 'RunNotFoundError';
  }
}

export class RunAlreadyExistsError extends Error {
  constructor(runId: string) {
    super(`Run ${runId} already exists`);
    this.name = 'RunAlreadyExistsError';
  }
}

export class RunClosedError extends Error {
  constructor(runId: string) {
    super(`Run ${runId} is closed`);
    this.name = 'RunClosedError';
  }
}

export class InvalidEventError extends Error {
  constructor(runId: string, reason: string) {
    super(`Run ${runId} rejected an invalid event: ${reason}`);
    this.name = 'InvalidEventError';
  }
}
