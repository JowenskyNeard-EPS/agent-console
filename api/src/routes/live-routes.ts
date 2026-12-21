import {
  LiveStatusResponseSchema,
  OpenLiveSessionRequestSchema,
  type LiveStatusResponse,
} from '@console/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { LiveAccess } from '../live/live-access.js';
import type { LiveSessionDesk } from '../live/live-session-desk.js';
import { isPasscodeCorrect } from '../live/passcode.js';
import {
  buildClearedSessionCookie,
  buildSessionCookie,
  readSessionToken,
} from '../live/session-cookie.js';
import type { RunRateLimiter } from '../limits/run-rate-limiter.js';
import { readVisitorKey } from '../limits/visitor-key.js';
import { sendApiError, sendRateLimited } from './api-response.js';

export type LiveRouteOptions = {
  // Undefined when MODEL_PROVIDER is scripted: every passcode is then wrong.
  live: LiveAccess | undefined;
  liveSessions: LiveSessionDesk;
  passcodeAttempts: RunRateLimiter;
};

export function registerLiveRoutes(routes: FastifyInstance, options: LiveRouteOptions): void {
  routes.get('/live', async (request, reply) => {
    const token = readSessionToken(request.headers.cookie);
    await sendStatus(reply, options.liveSessions.secondsLeft(token));
  });
  routes.post('/live/session', async (request, reply) => {
    await handleOpenSession(request, reply, options);
  });
  routes.delete('/live/session', async (request, reply) => {
    options.liveSessions.close(readSessionToken(request.headers.cookie));
    reply.header('Set-Cookie', buildClearedSessionCookie());
    await sendStatus(reply, undefined);
  });
}

// Every attempt counts against the visitor's limit until the passcode turns out right. A
// limited visitor is refused before the passcode is checked, so guessing gains nothing.
async function handleOpenSession(
  request: FastifyRequest,
  reply: FastifyReply,
  options: LiveRouteOptions,
): Promise<void> {
  const parsed = OpenLiveSessionRequestSchema.safeParse(request.body);
  if (!parsed.success) {
    sendApiError(reply, 400, 'invalid_request');
    return;
  }
  const attempt = options.passcodeAttempts.tryAcquire(readVisitorKey(request.ip));
  if (!attempt.ok) {
    sendRateLimited(reply, attempt.retryAfterSeconds);
    return;
  }
  const live = options.live;
  if (live === undefined || !isPasscodeCorrect(parsed.data.passcode, live.passcode)) {
    sendApiError(reply, 401, 'passcode_incorrect');
    return;
  }
  attempt.release();
  const opened = options.liveSessions.open();
  reply.header('Set-Cookie', buildSessionCookie(opened.token, opened.closesInSeconds));
  await sendStatus(reply, opened.closesInSeconds);
}

async function sendStatus(reply: FastifyReply, secondsLeft: number | undefined): Promise<void> {
  const body: LiveStatusResponse =
    secondsLeft === undefined
      ? { status: 'closed' }
      : { status: 'open', closesInSeconds: secondsLeft };
  await reply
    .code(200)
    .header('Cache-Control', 'no-store')
    .send(LiveStatusResponseSchema.parse(body));
}
