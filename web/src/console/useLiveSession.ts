import { useCallback, useEffect, useState } from 'react';
import type { LiveClient, LiveStatus } from '../api/live-client.js';

const TICK_MS = 1000;

export type LiveError =
  | 'passcode_incorrect'
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | 'open_failed'
  | 'close_failed'
  | null;

export type LiveSession = {
  isOpen: boolean;
  secondsLeft: number;
  error: LiveError;
  isSubmitting: boolean;
  // Resolves true when the live model opened.
  openLive: (passcode: string) => Promise<boolean>;
  // Resolves true when the live model closed.
  closeLive: () => Promise<boolean>;
};

// The server decides. The countdown only mirrors the seconds it reported, so a page left open
// shows closed at the same moment the server closes the window.
export function useLiveSession(client: LiveClient): LiveSession {
  const [closesAtMs, setClosesAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<LiveError>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const applyStatus = useCallback((status: LiveStatus): void => {
    const currentMs = Date.now();
    setNowMs(currentMs);
    setClosesAtMs(status.status === 'open' ? currentMs + status.closesInSeconds * 1000 : null);
  }, []);
  useInitialStatus(client, applyStatus);
  useCountdownTick(closesAtMs, setNowMs);
  const secondsLeft = closesAtMs === null ? 0 : Math.max(0, Math.ceil((closesAtMs - nowMs) / 1000));
  return {
    isOpen: secondsLeft > 0,
    secondsLeft,
    error,
    isSubmitting,
    openLive: async (passcode) => {
      setIsSubmitting(true);
      const result = await client.open(passcode);
      setIsSubmitting(false);
      if (result.ok) {
        setError(null);
        applyStatus(result.status);
        return true;
      }
      setError(openErrorFor(result));
      return false;
    },
    closeLive: async () => {
      setIsSubmitting(true);
      const result = await client.close();
      setIsSubmitting(false);
      if (!result.ok) {
        setError('close_failed');
        return false;
      }
      setError(null);
      applyStatus(result.status);
      return true;
    },
  };
}

function useInitialStatus(client: LiveClient, applyStatus: (status: LiveStatus) => void): void {
  useEffect(() => {
    let isCurrent = true;
    void client.readStatus().then((result) => {
      if (isCurrent && result.ok) {
        applyStatus(result.status);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [client, applyStatus]);
}

function useCountdownTick(closesAtMs: number | null, setNowMs: (nowMs: number) => void): void {
  useEffect(() => {
    if (closesAtMs === null) {
      return undefined;
    }
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [closesAtMs, setNowMs]);
}

function openErrorFor(
  result:
    | { reason: 'passcode_incorrect' | 'failed' }
    | { reason: 'rate_limited'; retryAfterSeconds: number },
): LiveError {
  if (result.reason === 'rate_limited') {
    return { kind: 'rate_limited', retryAfterSeconds: result.retryAfterSeconds };
  }
  if (result.reason === 'passcode_incorrect') {
    return 'passcode_incorrect';
  }
  return 'open_failed';
}
