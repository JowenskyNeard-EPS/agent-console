import path from 'node:path';
import { runLiveCommand } from './live-command.js';

async function main(): Promise<void> {
  const exitCode = await runLiveCommand(process.argv.slice(2), process.env, {
    writeOut(text: string): void {
      process.stdout.write(text);
    },
    writeErr(text: string): void {
      process.stderr.write(text);
    },
    reportDirectory: path.resolve('eval-reports'),
  });
  process.exitCode = exitCode;
}

await main();
