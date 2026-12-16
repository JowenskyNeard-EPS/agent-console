import { ApiErrorSchema, MAX_ID_LENGTH, type ApiError } from '@console/shared';
import type { FastifyReply } from 'fastify';
import { z } from 'zod';

const runParamsSchema = z.strictObject({
  runId: z.string().min(1).max(MAX_ID_LENGTH),
});

export function readRunId(params: unknown): string | undefined {
  const parsed = runParamsSchema.safeParse(params);
  if (!parsed.success) {
    return undefined;
  }
  return parsed.data.runId;
}

export function sendApiError(
  reply: FastifyReply,
  statusCode: number,
  error: ApiError['error'],
): void {
  const body = ApiErrorSchema.parse({ error });
  void reply.code(statusCode).send(body);
}
