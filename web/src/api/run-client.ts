import {
  ApiErrorSchema,
  ApprovalDecisionResponseSchema,
  StartRunResponseSchema,
  StopRunResponseSchema,
  type ApprovalDecisionRequest,
  type StoredEvent,
} from '@console/shared';
import { isAbortError, readEventBody, type OpenOutcome } from './read-event-stream.js';

const MAX_RECONNECTS = 5;

export type StartFailure =
  | { ok: false; reason: 'busy' | 'live_busy' | 'visitor_busy' | 'failed' }
  | { ok: false; reason: 'rate_limited'; retryAfterSeconds: number };

export type StartRunResult = { ok: true; runId: string } | StartFailure;

export type StopRunResult =
  { ok: true; runId: string } | { ok: false; reason: 'not_found' | 'not_active' | 'failed' };

export type DecideApprovalResult =
  | { ok: true }
  | { ok: false; reason: 'amount_not_allowed' | 'not_pending' | 'not_found' | 'failed' };

export type StreamRunResult = {
  status: 'finished' | 'not_found' | 'busy' | 'failed' | 'aborted' | 'stream_error';
};

export type StreamHandlers = {
  onEvent: (event: StoredEvent) => void;
  onUnreadable: (eventId: number) => void;
  onReconnecting: () => void;
};

export type StreamRunRequest = {
  runId: string;
  afterEventId: number;
  handlers: StreamHandlers;
  signal: AbortSignal;
};

export type RunClient = {
  startRun: (scenarioId: string, retryOf: string | null) => Promise<StartRunResult>;
  stopRun: (runId: string) => Promise<StopRunResult>;
  decideApproval: (
    runId: string,
    decision: ApprovalDecisionRequest,
  ) => Promise<DecideApprovalResult>;
  streamRun: (request: StreamRunRequest) => Promise<StreamRunResult>;
};

type PauseFn = (delayMs: number, signal: AbortSignal) => Promise<void>;

export function createRunClient(options?: { pause?: PauseFn }): RunClient {
  const pause = options?.pause ?? pauseWithSignal;
  return {
    startRun,
    stopRun,
    decideApproval,
    streamRun(request: StreamRunRequest): Promise<StreamRunResult> {
      return streamEvents(request, pause);
    },
  };
}

export const runClient: RunClient = createRunClient();

export async function startRun(
  scenarioId: string,
  retryOf: string | null,
): Promise<StartRunResult> {
  try {
    const response = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scenarioId, retryOf }),
    });
    return readStartResponse(response);
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function stopRun(runId: string): Promise<StopRunResult> {
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/stop`, {
      method: 'POST',
    });
    return readStopResponse(response);
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export async function decideApproval(
  runId: string,
  decision: ApprovalDecisionRequest,
): Promise<DecideApprovalResult> {
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/approval`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(decision),
    });
    return readDecisionResponse(response);
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

async function streamEvents(request: StreamRunRequest, pause: PauseFn): Promise<StreamRunResult> {
  try {
    return await streamLoop(request, pause);
  } catch (error: unknown) {
    if (request.signal.aborted || isAbortError(error)) {
      return { status: 'aborted' };
    }
    return { status: 'failed' };
  }
}

async function streamLoop(request: StreamRunRequest, pause: PauseFn): Promise<StreamRunResult> {
  let afterEventId = request.afterEventId;
  let reconnects = 0;
  while (!request.signal.aborted) {
    const outcome = await openOnce(request, afterEventId);
    if (outcome.kind === 'stop') {
      return outcome.result;
    }
    afterEventId = outcome.afterEventId;
    reconnects += 1;
    if (reconnects > MAX_RECONNECTS) {
      return { status: 'failed' };
    }
    request.handlers.onReconnecting();
    await pause(backoffDelayMs(reconnects), request.signal);
  }
  return { status: 'aborted' };
}

async function openOnce(request: StreamRunRequest, afterEventId: number): Promise<OpenOutcome> {
  const opened = await fetchEvents(request, afterEventId);
  if (opened.kind !== 'response') {
    return opened;
  }
  const mapped = mapStatus(opened.response);
  if (mapped !== null) {
    return mapped;
  }
  return readEventBody(opened.response, request, afterEventId);
}

async function fetchEvents(
  request: StreamRunRequest,
  afterEventId: number,
): Promise<{ kind: 'response'; response: Response } | OpenOutcome> {
  try {
    const response = await fetch(eventsUrl(request.runId, afterEventId), {
      method: 'GET',
      headers: { Accept: 'text/event-stream' },
      signal: request.signal,
    });
    return { kind: 'response', response };
  } catch (error: unknown) {
    if (request.signal.aborted || isAbortError(error)) {
      return { kind: 'stop', result: { status: 'aborted' } };
    }
    return { kind: 'retry', afterEventId };
  }
}

function mapStatus(response: Response): OpenOutcome | null {
  if (response.status === 200) {
    return null;
  }
  if (response.status === 204) {
    return { kind: 'stop', result: { status: 'finished' } };
  }
  if (response.status === 404) {
    return { kind: 'stop', result: { status: 'not_found' } };
  }
  if (response.status === 429) {
    return { kind: 'stop', result: { status: 'busy' } };
  }
  return { kind: 'stop', result: { status: 'failed' } };
}

async function readStartResponse(response: Response): Promise<StartRunResult> {
  if (response.status === 429) {
    return readBusyReason(response);
  }
  if (response.status !== 201) {
    return { ok: false, reason: 'failed' };
  }
  const payload: unknown = await response.json();
  const parsed = StartRunResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'failed' };
  }
  return { ok: true, runId: parsed.data.runId };
}

// No automatic retry: the wait comes from the server and is only shown to the person.
async function readBusyReason(response: Response): Promise<StartFailure> {
  const payload = await readJsonOrNull(response);
  const parsed = ApiErrorSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'busy' };
  }
  const apiError = parsed.data;
  if (apiError.error === 'rate_limited') {
    return { ok: false, reason: 'rate_limited', retryAfterSeconds: apiError.retryAfterSeconds };
  }
  if (apiError.error === 'live_busy' || apiError.error === 'visitor_busy') {
    return { ok: false, reason: apiError.error };
  }
  return { ok: false, reason: 'busy' };
}

async function readJsonOrNull(response: Response): Promise<unknown> {
  try {
    const payload: unknown = await response.json();
    return payload;
  } catch {
    return null;
  }
}

async function readStopResponse(response: Response): Promise<StopRunResult> {
  if (response.status === 404) {
    return { ok: false, reason: 'not_found' };
  }
  if (response.status === 409) {
    return { ok: false, reason: 'not_active' };
  }
  if (response.status !== 202) {
    return { ok: false, reason: 'failed' };
  }
  const payload: unknown = await response.json();
  const parsed = StopRunResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'failed' };
  }
  return { ok: true, runId: parsed.data.runId };
}

async function readDecisionResponse(response: Response): Promise<DecideApprovalResult> {
  if (response.status === 422) {
    return { ok: false, reason: 'amount_not_allowed' };
  }
  if (response.status === 409) {
    return { ok: false, reason: 'not_pending' };
  }
  if (response.status === 404) {
    return { ok: false, reason: 'not_found' };
  }
  if (response.status !== 202) {
    return { ok: false, reason: 'failed' };
  }
  const payload: unknown = await response.json();
  const parsed = ApprovalDecisionResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, reason: 'failed' };
  }
  return { ok: true };
}

function eventsUrl(runId: string, afterEventId: number): string {
  return `/api/runs/${encodeURIComponent(runId)}/events?after=${afterEventId}`;
}

function backoffDelayMs(attempt: number): number {
  return 200 * 2 ** (attempt - 1);
}

function pauseWithSignal(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(finish, delayMs);
    signal.addEventListener('abort', onAbort, { once: true });

    function finish(): void {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }

    function onAbort(): void {
      clearTimeout(timer);
      resolve();
    }
  });
}
