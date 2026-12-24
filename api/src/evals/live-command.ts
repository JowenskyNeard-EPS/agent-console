import { parseLiveFlags, readLiveUsage } from './live-flags.js';
import { findUnknownCaseId, listLiveCases, selectLiveCases, type LiveCase } from './live-cases.js';
import { redactSecret } from './live-redact.js';
import { buildLiveReport, writeLiveReport } from './live-report.js';
import { readLiveLimits, runLiveSuite, type LiveProviderFactory } from './live-runner.js';

export type LiveCommandIo = {
  writeOut(text: string): void;
  writeErr(text: string): void;
  reportDirectory: string;
  now?: Date;
  createProvider?: LiveProviderFactory;
};

export async function runLiveCommand(
  argv: string[],
  env: NodeJS.ProcessEnv,
  io: LiveCommandIo,
): Promise<number> {
  const apiKey = env.ANTHROPIC_API_KEY ?? '';
  const redact = (text: string): string => redactSecret(text, apiKey);
  const writeOut = (text: string): void => {
    io.writeOut(redact(text));
  };
  const writeErr = (text: string): void => {
    io.writeErr(redact(text));
  };
  const parsed = parseLiveFlags(argv);
  if (!parsed.ok) {
    writeErr(`${parsed.message}\n`);
    return 3;
  }
  const unknownCaseId = findUnknownCaseId(parsed.flags.caseIds);
  if (unknownCaseId !== undefined) {
    const validIds = listLiveCases().map((liveCase) => liveCase.caseId);
    writeErr(`Unknown case id: ${unknownCaseId}\nValid case ids: ${validIds.join(', ')}\n`);
    return 3;
  }
  const cases = selectLiveCases(parsed.flags.caseIds);
  if (cases === undefined) {
    writeErr(`${readLiveUsage()}\n`);
    return 3;
  }
  const limits = readLiveLimits(env);
  if (parsed.flags.isDryRun) {
    writeOut(formatDryRun(parsed.flags.models, cases, parsed.flags, limits.maxModelCalls));
    return 0;
  }
  if (apiKey.trim().length === 0) {
    writeErr('ANTHROPIC_API_KEY is not set.\n');
    return 3;
  }
  try {
    const result = await runLiveSuite({
      models: parsed.flags.models,
      cases,
      repeats: parsed.flags.repeats,
      maxSpendUsd: parsed.flags.maxSpendUsd,
      apiKey,
      maxModelCalls: limits.maxModelCalls,
      maxOutputTokens: limits.maxOutputTokens,
      createProvider: io.createProvider,
      reportError(error: unknown): void {
        writeErr(`${String(error)}\n`);
      },
    });
    const report = buildLiveReport(result);
    writeOut(report.markdown);
    const written = await writeLiveReport({
      result,
      directoryPath: io.reportDirectory,
      now: io.now ?? new Date(),
      redact,
    });
    writeOut(`Wrote ${written.jsonPath} and ${written.markdownPath}\n`);
    return result.exitCode;
  } catch (error) {
    writeErr(`${String(error)}\n`);
    return 3;
  }
}

function formatDryRun(
  models: string[],
  cases: LiveCase[],
  flags: { repeats: number; maxSpendUsd: number },
  maxModelCalls: number,
): string {
  const caseIds = cases.map((liveCase) => liveCase.caseId);
  const runs = models.length * cases.length * flags.repeats;
  const worstCaseCalls = runs * maxModelCalls;
  return [
    `Models: ${models.join(', ')}`,
    `Cases: ${caseIds.join(', ')}`,
    `Repeats: ${flags.repeats}`,
    `Runs: ${runs}`,
    `Worst-case model calls: ${worstCaseCalls}`,
    `Spend cap: estimated $${flags.maxSpendUsd}`,
    'No API calls made.',
    '',
  ].join('\n');
}
