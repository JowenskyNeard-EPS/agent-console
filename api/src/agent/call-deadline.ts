export type CallDeadline = {
  signal: AbortSignal;
  hasTimedOut: () => boolean;
  clear: () => void;
};

// The SDK timeout ends at the response headers, and a streamed reply keeps arriving after them.
// This signal aborts the call when the person stops the run or when the whole call passes the
// limit. Call clear() once the call ends, so the timer and the stop listener go away.
export function startCallDeadline(
  stopSignal: AbortSignal | undefined,
  timeoutMs: number,
): CallDeadline {
  const controller = new AbortController();
  let isTimedOut = false;
  const timer = setTimeout(() => {
    // A call the person already stopped did not time out.
    if (controller.signal.aborted) {
      return;
    }
    isTimedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortOnStop = (): void => {
    controller.abort();
  };
  if (stopSignal?.aborted === true) {
    controller.abort();
  }
  stopSignal?.addEventListener('abort', abortOnStop);
  return {
    signal: controller.signal,
    hasTimedOut: () => isTimedOut,
    clear: () => {
      clearTimeout(timer);
      stopSignal?.removeEventListener('abort', abortOnStop);
    },
  };
}
