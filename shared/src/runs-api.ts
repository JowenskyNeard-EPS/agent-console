import { z } from 'zod';

export const MAX_ID_LENGTH = 100;

export const StartRunRequestSchema = z.strictObject({
  scenarioId: z.string().max(MAX_ID_LENGTH),
  retryOf: z.string().max(MAX_ID_LENGTH).nullable().optional(),
});

export const StartRunResponseSchema = z.strictObject({
  runId: z.string(),
});

export const StopRunResponseSchema = z.strictObject({
  runId: z.string(),
});

export const ApiErrorSchema = z.strictObject({
  error: z.enum([
    'invalid_request',
    'unknown_scenario',
    'run_not_found',
    'run_not_active',
    'demo_busy',
    'stream_limit',
    'run_not_started',
    'internal_error',
    'not_found',
  ]),
});

export type StartRunRequest = z.infer<typeof StartRunRequestSchema>;
export type StartRunResponse = z.infer<typeof StartRunResponseSchema>;
export type StopRunResponse = z.infer<typeof StopRunResponseSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;
