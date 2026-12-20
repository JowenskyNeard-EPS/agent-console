import type { NewEvent, ReadEventResult, StoredEvent } from '@console/shared';

export type RefundRequest = {
  runId: string;
  callId: string;
  chargeId: string;
  amountCents: number;
};

export type RefundRecord = {
  refundId: string;
  chargeId: string;
  amountCents: number;
  isNewRefund: boolean;
};

export interface EventStore {
  appendEvent(runId: string, newEvent: NewEvent): Promise<StoredEvent>;
  readEvents(runId: string, afterEventId: number): Promise<ReadEventResult[]>;
  runExists(runId: string): Promise<boolean>;
  countRuns(): Promise<number>;
  listOpenRunIds(): Promise<string[]>;
  // Records a mock refund once per run and tool call. A repeat returns the first record.
  recordRefund(request: RefundRequest): Promise<RefundRecord>;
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

export class RefundMismatchError extends Error {
  constructor(refundId: string) {
    super(`Refund ${refundId} already exists with a different charge or amount`);
    this.name = 'RefundMismatchError';
  }
}
