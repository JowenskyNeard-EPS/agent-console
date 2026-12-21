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
  // True after the window ended, or the server closed it, without this page pressing Close.
  hasClosedOnItsOwn: boolean;
  // Resolves true when the live model opened.
  openLive: (passcode: string) => Promise<boolean>;
  // Resolves true when the live model closed.
  closeLive: () => Promise<boolean>;
  // Asks the server again, so the page never shows open after the server has closed.
  refreshStatus: () => Promise<void>;
  // Called when a run starts: the notice belongs to the time before that run, so the run's own
  // result is what gets announced after it.
  startRunWithLatestStatus: () => Promise<void>;
};

type LiveState = {
  closesAtMs: number | null;
  setClosesAtMs: (closesAtMs: number | null) => void;
  setNowMs: (nowMs: number) => void;
  setHasClosedOnItsOwn: (hasClosed: boolean) => void;
};

// The server decides. The countdown only mirrors the seconds it reported, and the page asks
// again when the tab comes back into view or a run starts.
export function useLiveSession(client: LiveClient): LiveSession {
  const [closesAtMs, setClosesAtMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<LiveError>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasClosedOnItsOwn, setHasClosedOnItsOwn] = useState(false);
  const applyStatus = useCallback((status: LiveStatus): void => {
    const currentMs = Date.now();
    setNowMs(currentMs);
    setClosesAtMs(status.status === 'open' ? currentMs + status.closesInSeconds * 1000 : null);
  }, []);
  const liveState: LiveState = { closesAtMs, setClosesAtMs, setNowMs, setHasClosedOnItsOwn };
  useInitialStatus(client, applyStatus);
  useCountdownTick(liveState);
  const refreshStatus = useRefreshStatus(client, closesAtMs, applyStatus, setHasClosedOnItsOwn);
  useRefreshOnVisible(refreshStatus);
  const secondsLeft = closesAtMs === null ? 0 : Math.max(0, Math.ceil((closesAtMs - nowMs) / 1000));
  return {
    isOpen: secondsLeft > 0,
    secondsLeft,
    error,
    isSubmitting,
    hasClosedOnItsOwn,
    refreshStatus: () => refreshStatus({ shouldNotice: true }),
    startRunWithLatestStatus: () => {
      setHasClosedOnItsOwn(false);
      return refreshStatus({ shouldNotice: false });
    },
    openLive: async (passcode) => {
      setIsSubmitting(true);
      const result = await client.open(passcode);
      setIsSubmitting(false);
      if (result.ok) {
        setError(null);
        setHasClosedOnItsOwn(false);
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
      setHasClosedOnItsOwn(false);
      applyStatus(result.status);
      return true;
    },
  };
}

function useRefreshStatus(
  client: LiveClient,
  closesAtMs: number | null,
  applyStatus: (status: LiveStatus) => void,
  setHasClosedOnItsOwn: (hasClosed: boolean) => void,
): (options: { shouldNotice: boolean }) => Promise<void> {
  return useCallback(
    async (options: { shouldNotice: boolean }) => {
      const result = await client.readStatus();
      if (!result.ok) {
        return;
      }
      if (options.shouldNotice && closesAtMs !== null && result.status.status === 'closed') {
        setHasClosedOnItsOwn(true);
      }
      applyStatus(result.status);
    },
    [client, closesAtMs, applyStatus, setHasClosedOnItsOwn],
  );
}

function useRefreshOnVisible(
  refreshStatus: (options: { shouldNotice: boolean }) => Promise<void>,
): void {
  useEffect(() => {
    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible') {
        void refreshStatus({ shouldNotice: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [refreshStatus]);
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

function useCountdownTick(liveState: LiveState): void {
  const { closesAtMs, setClosesAtMs, setNowMs, setHasClosedOnItsOwn } = liveState;
  useEffect(() => {
    if (closesAtMs === null) {
      return undefined;
    }
    const timer = setInterval(() => {
      const currentMs = Date.now();
      setNowMs(currentMs);
      if (currentMs >= closesAtMs) {
        setClosesAtMs(null);
        setHasClosedOnItsOwn(true);
      }
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [closesAtMs, setClosesAtMs, setNowMs, setHasClosedOnItsOwn]);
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
