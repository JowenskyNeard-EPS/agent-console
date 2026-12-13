import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';

const app = buildApp({ logger: true });

let closing = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (closing) {
    return;
  }
  closing = true;
  app.log.info({ signal }, 'shutting down');
  await app.close();
}

function handleSignal(signal: NodeJS.Signals): void {
  void shutdown(signal).then(
    () => {
      process.exit(0);
    },
    (error: unknown) => {
      app.log.error(error);
      process.exit(1);
    },
  );
}

process.on('SIGINT', () => {
  handleSignal('SIGINT');
});

process.on('SIGTERM', () => {
  handleSignal('SIGTERM');
});

try {
  await app.listen({ port, host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
