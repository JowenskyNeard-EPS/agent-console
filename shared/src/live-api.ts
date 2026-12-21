import { z } from 'zod';

export const MAX_PASSCODE_LENGTH = 200;

export const OpenLiveSessionRequestSchema = z.strictObject({
  passcode: z.string().min(1).max(MAX_PASSCODE_LENGTH),
});

// The same answer whether or not the server has a live model, so the status never tells a
// visitor whether guessing the passcode is worth it.
export const LiveStatusResponseSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('closed') }),
  z.strictObject({
    status: z.literal('open'),
    closesInSeconds: z.number().int().nonnegative(),
  }),
]);

export type OpenLiveSessionRequest = z.infer<typeof OpenLiveSessionRequestSchema>;
export type LiveStatusResponse = z.infer<typeof LiveStatusResponseSchema>;
