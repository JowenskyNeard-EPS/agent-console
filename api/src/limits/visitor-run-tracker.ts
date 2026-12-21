export type VisitorRunReservation = {
  confirm(runId: string): void;
  cancel(): void;
};

export type VisitorRunTracker = {
  // Undefined when the visitor already has the most active runs allowed.
  tryReserve(visitor: string): VisitorRunReservation | undefined;
  trackedVisitorCount(): number;
};

type VisitorRuns = {
  pendingStartCount: number;
  runIds: Set<string>;
};

type TrackerOptions = {
  maxActiveRunsPerVisitor: number;
  isRunActive: (runId: string) => boolean;
};

type TrackerContext = {
  options: TrackerOptions;
  runsByVisitor: Map<string, VisitorRuns>;
};

// A run counts from the moment its start is reserved until the registry says it is no longer
// active, so a run waiting for approval still counts. Addresses stay in memory only.
export function createVisitorRunTracker(options: TrackerOptions): VisitorRunTracker {
  const context: TrackerContext = { options, runsByVisitor: new Map() };
  return {
    tryReserve(visitor: string): VisitorRunReservation | undefined {
      return reserveStart(context, visitor);
    },
    trackedVisitorCount(): number {
      removeFinishedRuns(context);
      return context.runsByVisitor.size;
    },
  };
}

function reserveStart(context: TrackerContext, visitor: string): VisitorRunReservation | undefined {
  // Every visitor is pruned, so the map holds no more than the active and starting runs.
  removeFinishedRuns(context);
  const visitorRuns = context.runsByVisitor.get(visitor) ?? {
    pendingStartCount: 0,
    runIds: new Set<string>(),
  };
  const activeCount = visitorRuns.pendingStartCount + visitorRuns.runIds.size;
  if (activeCount >= context.options.maxActiveRunsPerVisitor) {
    return undefined;
  }
  visitorRuns.pendingStartCount += 1;
  context.runsByVisitor.set(visitor, visitorRuns);
  return createReservation(context, visitor, visitorRuns);
}

function createReservation(
  context: TrackerContext,
  visitor: string,
  visitorRuns: VisitorRuns,
): VisitorRunReservation {
  let isSettled = false;
  const settle = (): boolean => {
    if (isSettled) {
      return false;
    }
    isSettled = true;
    visitorRuns.pendingStartCount -= 1;
    return true;
  };
  return {
    confirm(runId: string): void {
      if (!settle()) {
        return;
      }
      if (context.options.isRunActive(runId)) {
        visitorRuns.runIds.add(runId);
      }
      forgetIfEmpty(context, visitor, visitorRuns);
    },
    cancel(): void {
      if (!settle()) {
        return;
      }
      forgetIfEmpty(context, visitor, visitorRuns);
    },
  };
}

function removeFinishedRuns(context: TrackerContext): void {
  for (const [visitor, visitorRuns] of context.runsByVisitor) {
    for (const runId of Array.from(visitorRuns.runIds)) {
      if (!context.options.isRunActive(runId)) {
        visitorRuns.runIds.delete(runId);
      }
    }
    forgetIfEmpty(context, visitor, visitorRuns);
  }
}

function forgetIfEmpty(context: TrackerContext, visitor: string, visitorRuns: VisitorRuns): void {
  if (visitorRuns.pendingStartCount > 0 || visitorRuns.runIds.size > 0) {
    return;
  }
  if (context.runsByVisitor.get(visitor) === visitorRuns) {
    context.runsByVisitor.delete(visitor);
  }
}
