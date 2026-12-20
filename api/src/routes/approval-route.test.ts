import { StartRunResponseSchema, type StoredEvent } from '@console/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { readSseStream } from '../test-helpers/read-sse.js';
import {
  openEvents,
  postApproval,
  postRun,
  readRunStream,
  runEventsFrom,
} from '../test-helpers/run-client.js';
import { openApp, type RunningApp } from '../test-helpers/temporary-app.js';

describe('approval route', () => {
  let running: RunningApp | undefined;

  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  it('approves a pending refund over HTTP and the stream ends with refund_issued', async () => {
    running = await openApp();
    const runId = await startRun(running.baseUrl, 'duplicate_charge');
    await readUntilApprovalRequested(running.baseUrl, runId);
    const approved = await postApproval(running.baseUrl, runId, {
      approvalId: 'approval_call_3',
      decision: 'approved',
    });
    expect(approved.status).toBe(202);
    expect(await approved.json()).toEqual({ runId, approvalId: 'approval_call_3' });
    const read = await readRunStream(await openEvents(running.baseUrl, runId));
    expect(read.events.at(-1)).toMatchObject({ type: 'run_completed', outcome: 'refund_issued' });
  });

  it('answers 422 amount_not_allowed and keeps the approval open', async () => {
    running = await openApp();
    const runId = await startRun(running.baseUrl, 'over_limit');
    await readUntilApprovalRequested(running.baseUrl, runId);
    const unedited = await postApproval(running.baseUrl, runId, {
      approvalId: 'approval_call_3',
      decision: 'approved',
    });
    expect(unedited.status).toBe(422);
    expect(await unedited.json()).toEqual({ error: 'amount_not_allowed' });
    const rejected = await postApproval(running.baseUrl, runId, {
      approvalId: 'approval_call_3',
      decision: 'rejected',
    });
    expect(rejected.status).toBe(202);
    const read = await readRunStream(await openEvents(running.baseUrl, runId));
    expect(read.events.at(-1)).toMatchObject({ outcome: 'rejected_by_human' });
  });

  it('answers 409 for a second decision, a wrong approval id, or a finished run', async () => {
    running = await openApp();
    const runId = await startRun(running.baseUrl, 'duplicate_charge');
    await readUntilApprovalRequested(running.baseUrl, runId);
    const wrongId = await postApproval(running.baseUrl, runId, {
      approvalId: 'approval_other',
      decision: 'rejected',
    });
    expect(wrongId.status).toBe(409);
    expect(await wrongId.json()).toEqual({ error: 'approval_not_pending' });
    const first = await postApproval(running.baseUrl, runId, {
      approvalId: 'approval_call_3',
      decision: 'rejected',
    });
    expect(first.status).toBe(202);
    const second = await postApproval(running.baseUrl, runId, {
      approvalId: 'approval_call_3',
      decision: 'approved',
    });
    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ error: 'approval_not_pending' });
  });

  it('answers 400 for a bad body and 404 for an unknown run', async () => {
    running = await openApp();
    const runId = await startRun(running.baseUrl, 'outside_window');
    const badBodies: unknown[] = [
      {},
      { approvalId: 'approval_call_3', decision: 'maybe' },
      { approvalId: 'approval_call_3', decision: 'approved', amountCents: 0 },
      { approvalId: 'approval_call_3', decision: 'approved', chargeId: 'ch_1042' },
      { approvalId: 'approval_call_3', decision: 'rejected', amountCents: 100 },
    ];
    for (const badBody of badBodies) {
      const response = await postApproval(running.baseUrl, runId, badBody);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid_request' });
    }
    const unknown = await postApproval(running.baseUrl, 'missing-run', {
      approvalId: 'approval_call_3',
      decision: 'approved',
    });
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: 'run_not_found' });
  });
});

async function startRun(baseUrl: string, scenarioId: string): Promise<string> {
  const response = await postRun(baseUrl, { scenarioId });
  expect(response.status).toBe(201);
  return StartRunResponseSchema.parse(await response.json()).runId;
}

async function readUntilApprovalRequested(baseUrl: string, runId: string): Promise<StoredEvent> {
  const read = await readSseStream(await openEvents(baseUrl, runId), {
    stopAfter: (message) => message.data?.includes('"approval_requested"') === true,
    timeoutMs: 3000,
  });
  const last = runEventsFrom(read.messages).at(-1);
  if (last?.type !== 'approval_requested') {
    throw new Error('Expected approval_requested');
  }
  return last;
}
