const WARNING_SHARE = 0.9;

export type StoredRunWatch = {
  observe(storedRunCount: number): void;
};

type StoredRunWatchOptions = {
  maxStoredRuns: number;
  warn: (details: { storedRunCount: number; maxStoredRuns: number }) => void;
};

// Events are never deleted, so the maintainer gets one warning per process before the cap.
export function createStoredRunWatch(options: StoredRunWatchOptions): StoredRunWatch {
  let hasWarned = false;
  const warningCount = Math.ceil(options.maxStoredRuns * WARNING_SHARE);
  return {
    observe(storedRunCount: number): void {
      if (hasWarned || options.maxStoredRuns <= 0 || storedRunCount < warningCount) {
        return;
      }
      hasWarned = true;
      options.warn({ storedRunCount, maxStoredRuns: options.maxStoredRuns });
    },
  };
}
