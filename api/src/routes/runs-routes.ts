import {
  ApprovalDecisionRequestSchema,
  ApprovalDecisionResponseSchema,
  StartRunRequestSchema,
  StartRunResponseSchema,
  StopRunResponseSchema,
  hasScenario,
  type ApprovalDecisionRequest,
  type StartRunRequest,
} from '@console/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { EventStore } from '../events/event-store.js';
import { acquireStartSlot, type StartLimits, type StartSlot } from '../limits/start-limits.js';
import { readVisitorKey } from '../limits/visitor-key.js';
import type { ApprovalDesk } from '../runs/approval-desk.js';
import type { RunRegistry, StartRunResult } from '../runs/run-registry.js';
import type { StoredRunWatch } from '../runs/stored-run-watch.js';
import { readRunId, sendApiError, sendRateLimited } from './api-response.js';

export type RunRouteOptions = {
  eventStore: EventStore;
  registry: RunRegistry;
  approvalDesk: ApprovalDesk;
  maxStoredRuns: number;
  startLimits: StartLimits;
  storedRunWatch: StoredRunWatch;
};

export function registerRunRoutes(routes: FastifyInstance, options: RunRouteOptions): void {
  routes.post('/runs', async (request, reply) => {
    await handleStartRun(request, reply, options);
  });
  routes.post('/runs/:runId/stop', async (request, reply) => {
    await handleStopRun(request, reply, options);
  });
  routes.post('/runs/:runId/approval', async (request, reply) => {
    await handleApprovalDecision(request, reply, options);
  });
}

async function handleStartRun(
  request: FastifyRequest,
  reply: FastifyReply,
  options: RunRouteOptions,
): Promise<void> {
  const startRequest = readStartRequest(request.body);
  if (startRequest === undefined) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  if (!hasScenario(startRequest.scenarioId)) {
    sendApiError(reply, 400, 'unknown_scenario');
    return;
  }
  if (await isUnknownRetry(options.eventStore, startRequest.retryOf)) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  if (await isStoredRunCapFull(options)) {
    sendApiError(reply, 429, 'demo_busy');
    return;
  }
  // Global busy first, then the visitor's limits. No await between these checks and startRun.
  const busyReason = options.registry.busyReason();
  if (busyReason !== null) {
    sendApiError(reply, 429, busyReason);
    return;
  }
  const slot = acquireVisitorSlot(request, reply, options);
  if (slot === undefined) {
    return;
  }
  await startAndReply(reply, options, { request: startRequest, slot });
}

// request.ip is the client address (IPv6 grouped by /64). It is only used as an in-memory key.
function acquireVisitorSlot(
  request: FastifyRequest,
  reply: FastifyReply,
  options: RunRouteOptions,
): StartSlot | undefined {
  const result = acquireStartSlot(options.startLimits, readVisitorKey(request.ip));
  if (result.ok) {
    return result.slot;
  }
  if (result.error === 'rate_limited') {
    sendRateLimited(reply, result.retryAfterSeconds);
    return undefined;
  }
  sendApiError(reply, 429, 'visitor_busy');
  return undefined;
}

async function startAndReply(
  reply: FastifyReply,
  options: RunRouteOptions,
  start: { request: StartRunRequest; slot: StartSlot },
): Promise<void> {
  const retryOf = start.request.retryOf ?? null;
  let result: StartRunResult;
  try {
    result = await options.registry.startRun(start.request.scenarioId, retryOf);
  } catch (error: unknown) {
    start.slot.cancel();
    throw error;
  }
  if (result.ok) {
    start.slot.confirm(result.runId);
  } else {
    start.slot.cancel();
  }
  await sendStartResult(reply, result);
}

async function sendStartResult(reply: FastifyReply, result: StartRunResult): Promise<void> {
  if (!result.ok && result.error === 'demo_busy') {
    sendApiError(reply, 429, 'demo_busy');
    return;
  }
  if (!result.ok && result.error === 'live_busy') {
    sendApiError(reply, 429, 'live_busy');
    return;
  }
  if (!result.ok) {
    sendApiError(reply, 500, 'run_not_started');
    return;
  }
  const body = StartRunResponseSchema.parse({ runId: result.runId });
  await reply.code(201).send(body);
}

function readStartRequest(body: unknown): StartRunRequest | undefined {
  const parsed = StartRunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return undefined;
  }
  return parsed.data;
}

async function isStoredRunCapFull(options: RunRouteOptions): Promise<boolean> {
  const storedRunCount = await options.eventStore.countRuns();
  options.storedRunWatch.observe(storedRunCount);
  return storedRunCount >= options.maxStoredRuns;
}

async function isUnknownRetry(
  eventStore: EventStore,
  retryOf: string | null | undefined,
): Promise<boolean> {
  if (retryOf === undefined || retryOf === null) {
    return false;
  }
  const exists = await eventStore.runExists(retryOf);
  return !exists;
}

async function handleStopRun(
  request: FastifyRequest,
  reply: FastifyReply,
  options: RunRouteOptions,
): Promise<void> {
  const runId = readRunId(request.params);
  if (runId === undefined) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  const exists = await options.eventStore.runExists(runId);
  if (!exists) {
    sendApiError(reply, 404, 'run_not_found');
    return;
  }
  if (!options.registry.stopRun(runId)) {
    sendApiError(reply, 409, 'run_not_active');
    return;
  }
  const body = StopRunResponseSchema.parse({ runId });
  await reply.code(202).send(body);
}

async function handleApprovalDecision(
  request: FastifyRequest,
  reply: FastifyReply,
  options: RunRouteOptions,
): Promise<void> {
  const runId = readRunId(request.params);
  const decisionRequest = readDecisionRequest(request.body);
  if (runId === undefined || decisionRequest === undefined) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  const exists = await options.eventStore.runExists(runId);
  if (!exists) {
    sendApiError(reply, 404, 'run_not_found');
    return;
  }
  const result = options.approvalDesk.decide(runId, decisionRequest);
  if (!result.ok && result.error === 'amount_not_allowed') {
    sendApiError(reply, 422, 'amount_not_allowed');
    return;
  }
  if (!result.ok) {
    sendApiError(reply, 409, 'approval_not_pending');
    return;
  }
  const body = ApprovalDecisionResponseSchema.parse({
    runId,
    approvalId: decisionRequest.approvalId,
  });
  await reply.code(202).send(body);
}

function readDecisionRequest(body: unknown): ApprovalDecisionRequest | undefined {
  const parsed = ApprovalDecisionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return undefined;
  }
  return parsed.data;
}
