import { randomBytes, timingSafeEqual } from 'node:crypto';
import { hashText } from './passcode.js';

const TOKEN_BYTES = 32;

export type OpenedSession = {
  token: string;
  closesInSeconds: number;
};

export type LiveSessionDesk = {
  // Starts a fresh window and returns its token. An earlier token stops working.
  open(): OpenedSession;
  hasOpenSession(token: string | undefined): boolean;
  // Whole seconds left in the window, or undefined when this token does not hold it.
  secondsLeft(token: string | undefined): number | undefined;
  // Ends the window only when this token holds it.
  close(token: string | undefined): void;
  // Clears the timer without calling onSessionEnd; the server stops every run itself.
  shutdown(): void;
};

type LiveSessionDeskOptions = {
  windowMs: number;
  now: () => number;
  // Called once when the window ends by time or by a close, never when it is replaced.
  onSessionEnd: () => void;
};

type OpenSession = {
  // Only a hash of the token is kept, and only in memory.
  tokenHash: Buffer;
  closesAtMs: number;
  timer: NodeJS.Timeout;
};

type DeskContext = {
  options: LiveSessionDeskOptions;
  session: OpenSession | undefined;
};

// One open session at a time, held in memory: a restart closes it.
export function createLiveSessionDesk(options: LiveSessionDeskOptions): LiveSessionDesk {
  const context: DeskContext = { options, session: undefined };
  return {
    open(): OpenedSession {
      return openSession(context);
    },
    hasOpenSession(token: string | undefined): boolean {
      return isOpenSessionToken(context, token);
    },
    secondsLeft(token: string | undefined): number | undefined {
      return readSecondsLeft(context, token);
    },
    close(token: string | undefined): void {
      if (isOpenSessionToken(context, token)) {
        endSession(context);
      }
    },
    shutdown(): void {
      clearSession(context);
    },
  };
}

function openSession(context: DeskContext): OpenedSession {
  clearSession(context);
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  const windowMs = context.options.windowMs;
  const timer = setTimeout(() => {
    endSession(context);
  }, windowMs);
  // The window must not keep the process alive on shutdown.
  timer.unref();
  context.session = {
    tokenHash: hashText(token),
    closesAtMs: context.options.now() + windowMs,
    timer,
  };
  return { token, closesInSeconds: Math.ceil(windowMs / 1000) };
}

// Checks the clock too, so a late timer can never leave the window open past its end.
function isOpenSessionToken(context: DeskContext, token: string | undefined): boolean {
  const session = context.session;
  if (session === undefined || token === undefined || token.length === 0) {
    return false;
  }
  if (context.options.now() >= session.closesAtMs) {
    endSession(context);
    return false;
  }
  return timingSafeEqual(hashText(token), session.tokenHash);
}

function readSecondsLeft(context: DeskContext, token: string | undefined): number | undefined {
  if (!isOpenSessionToken(context, token) || context.session === undefined) {
    return undefined;
  }
  const remainingMs = context.session.closesAtMs - context.options.now();
  return Math.max(0, Math.ceil(remainingMs / 1000));
}

function endSession(context: DeskContext): void {
  if (context.session === undefined) {
    return;
  }
  clearSession(context);
  context.options.onSessionEnd();
}

function clearSession(context: DeskContext): void {
  if (context.session === undefined) {
    return;
  }
  clearTimeout(context.session.timer);
  context.session = undefined;
}
