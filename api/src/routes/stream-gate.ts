type OpenStream = {
  abort: () => void;
  end: () => void;
};

export type StreamGateLimits = {
  maxOpenStreams: number;
  maxOpenStreamsPerVisitor: number;
};

export type StreamGate = {
  tryOpen(stream: OpenStream, visitor: string): (() => void) | undefined;
  closeAll(): void;
};

type GateContext = {
  limits: StreamGateLimits;
  streams: Set<OpenStream>;
  // Only visitors with an open stream are kept, so this stays within the global cap.
  openCountByVisitor: Map<string, number>;
};

export function createStreamGate(limits: StreamGateLimits): StreamGate {
  const context: GateContext = {
    limits,
    streams: new Set(),
    openCountByVisitor: new Map(),
  };
  return {
    tryOpen(stream: OpenStream, visitor: string): (() => void) | undefined {
      return openStream(context, stream, visitor);
    },
    closeAll(): void {
      for (const stream of Array.from(context.streams)) {
        stream.abort();
        stream.end();
      }
    },
  };
}

function openStream(
  context: GateContext,
  stream: OpenStream,
  visitor: string,
): (() => void) | undefined {
  if (context.streams.size >= context.limits.maxOpenStreams) {
    return undefined;
  }
  const visitorOpenCount = context.openCountByVisitor.get(visitor) ?? 0;
  if (visitorOpenCount >= context.limits.maxOpenStreamsPerVisitor) {
    return undefined;
  }
  context.streams.add(stream);
  context.openCountByVisitor.set(visitor, visitorOpenCount + 1);
  return releaseStream(context, stream, visitor);
}

function releaseStream(context: GateContext, stream: OpenStream, visitor: string): () => void {
  let isReleased = false;
  return () => {
    if (isReleased) {
      return;
    }
    isReleased = true;
    context.streams.delete(stream);
    const remainingCount = (context.openCountByVisitor.get(visitor) ?? 1) - 1;
    if (remainingCount <= 0) {
      context.openCountByVisitor.delete(visitor);
      return;
    }
    context.openCountByVisitor.set(visitor, remainingCount);
  };
}
