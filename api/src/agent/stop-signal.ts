// The abort reason the server uses when the live window ends. Any other abort is a person's stop.
export const LIVE_WINDOW_CLOSED = 'live_window_closed';

export type StopReason = 'user_stop' | 'live_window_closed';

export function isStopRequested(signal: AbortSignal | undefined): boolean {
  if (signal === undefined) {
    return false;
  }
  return signal.aborted;
}

export function readStopReason(signal: AbortSignal | undefined): StopReason {
  if (signal?.reason === LIVE_WINDOW_CLOSED) {
    return 'live_window_closed';
  }
  return 'user_stop';
}
