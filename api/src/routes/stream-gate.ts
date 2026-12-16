type OpenStream = {
  abort: () => void;
  end: () => void;
};

export type StreamGate = {
  tryOpen(stream: OpenStream): (() => void) | undefined;
  closeAll(): void;
};

export function createStreamGate(maxOpenStreams: number): StreamGate {
  let openStreamCount = 0;
  const streams = new Set<OpenStream>();
  return {
    tryOpen(stream: OpenStream): (() => void) | undefined {
      if (openStreamCount >= maxOpenStreams) {
        return undefined;
      }
      openStreamCount += 1;
      streams.add(stream);
      return releaseStream(streams, stream, () => {
        openStreamCount -= 1;
      });
    },
    closeAll(): void {
      for (const stream of Array.from(streams)) {
        stream.abort();
        stream.end();
      }
    },
  };
}

function releaseStream(
  streams: Set<OpenStream>,
  stream: OpenStream,
  decrement: () => void,
): () => void {
  let isReleased = false;
  return () => {
    if (isReleased) {
      return;
    }
    isReleased = true;
    streams.delete(stream);
    decrement();
  };
}
