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
import type { ApprovalDesk } from '../runs/approval-desk.js';
import type { RunRegistry } from '../runs/run-registry.js';
import { readRunId, sendApiError } from './api-response.js';

export type RunRouteOptions = {
  eventStore: EventStore;
  registry: RunRegistry;
  approvalDesk: ApprovalDesk;
  maxStoredRuns: number;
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
  const retryOf = startRequest.retryOf ?? null;
  const result = await options.registry.startRun(startRequest.scenarioId, retryOf);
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
