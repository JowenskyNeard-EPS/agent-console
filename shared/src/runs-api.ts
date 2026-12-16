import { z } from 'zod';

export const StartRunRequestSchema = z.strictObject({
  scenarioId: z.string(),
  retryOf: z.string().nullable().optional(),
});

export const StartRunResponseSchema = z.strictObject({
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
  ]),
});

export type StartRunRequest = z.infer<typeof StartRunRequestSchema>;
export type StartRunResponse = z.infer<typeof StartRunResponseSchema>;
export type ApiError = z.infer<typeof ApiErrorSchema>;
