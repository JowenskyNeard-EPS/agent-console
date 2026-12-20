export function isStopRequested(signal: AbortSignal | undefined): boolean {
  if (signal === undefined) {
    return false;
  }
  return signal.aborted;
}
