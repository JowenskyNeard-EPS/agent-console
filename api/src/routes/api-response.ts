import { ApiErrorSchema, MAX_ID_LENGTH, type FixedApiError } from '@console/shared';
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
  error: FixedApiError['error'],
): void {
  const body = ApiErrorSchema.parse({ error });
  void reply.code(statusCode).send(body);
}

export function sendRateLimited(reply: FastifyReply, retryAfterSeconds: number): void {
  const body = ApiErrorSchema.parse({ error: 'rate_limited', retryAfterSeconds });
  void reply.code(429).header('Retry-After', String(retryAfterSeconds)).send(body);
}
