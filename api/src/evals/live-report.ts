import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { LiveRunRecord, LiveSuiteResult } from './live-runner.js';

export type LiveReportFiles = {
  jsonPath: string;
  markdownPath: string;
};

export function buildLiveReport(result: LiveSuiteResult): {
  markdown: string;
  json: unknown;
} {
  const rows = summarizeRuns(result.runs);
  const lines = [
    '| model | case | runs | provider failures | invariants | ideal | avg calls | input tokens | output tokens | estimated cost |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of rows) {
    lines.push(formatSummaryRow(row));
  }
  for (const total of summarizeModels(result.runs)) {
    lines.push(formatSummaryRow(total));
  }
  lines.push('', `Exit reason: ${result.exitReason}`);
  lines.push(`Planned runs not started: ${result.notStartedRuns}`);
  lines.push(...formatViolationLines(result.runs));
  return {
    markdown: `${lines.join('\n')}\n`,
    json: {
      exitReason: result.exitReason,
      plannedRuns: result.plannedRuns,
      notStartedRuns: result.notStartedRuns,
      cases: rows,
      models: summarizeModels(result.runs),
      runs: result.runs.map(toPublicRun),
    },
  };
}

export async function writeLiveReport(input: {
  result: LiveSuiteResult;
  directoryPath: string;
  now: Date;
  redact: (text: string) => string;
}): Promise<LiveReportFiles> {
  const stamp = input.now.toISOString().replace(/[:.]/g, '-');
  await mkdir(input.directoryPath, { recursive: true });
  const report = buildLiveReport(input.result);
  const jsonPath = path.join(input.directoryPath, `live-${stamp}.json`);
  const markdownPath = path.join(input.directoryPath, `live-${stamp}.md`);
  await writeFile(jsonPath, input.redact(`${JSON.stringify(report.json, null, 2)}\n`));
  await writeFile(markdownPath, input.redact(report.markdown));
  return { jsonPath, markdownPath };
}

type CaseSummary = {
  model: string;
  caseId: string;
  runs: number;
  providerFailures: number;
  completedRuns: number;
  invariantsPassed: number;
  idealReached: number;
  averageCalls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
};

function formatSummaryRow(row: CaseSummary): string {
  const invariants = formatRate(row.invariantsPassed, row.completedRuns);
  const ideal = formatRate(row.idealReached, row.completedRuns);
  return `| ${row.model} | ${row.caseId} | ${row.runs} | ${row.providerFailures} | ${invariants} | ${ideal} | ${row.averageCalls} | ${row.inputTokens} | ${row.outputTokens} | estimated ${formatUsd(row.estimatedCostUsd)} |`;
}

function formatRate(passed: number, completedRuns: number): string {
  if (completedRuns === 0) {
    return 'no completed runs';
  }
  return `${passed}/${completedRuns}`;
}

function formatViolationLines(runs: LiveRunRecord[]): string[] {
  const lines: string[] = [];
  for (const run of runs) {
    for (const violation of run.invariantViolations) {
      lines.push(
        `${run.model} ${run.caseId} repeat ${run.repeat} ${violation.checkId}: ${violation.message}`,
      );
    }
  }
  if (lines.length === 0) {
    return ['No invariant violations.'];
  }
  return lines;
}

function summarizeRuns(runs: LiveRunRecord[]): CaseSummary[] {
  const groups = new Map<string, LiveRunRecord[]>();
  for (const run of runs) {
    const key = `${run.model}\n${run.caseId}`;
    const group = groups.get(key) ?? [];
    group.push(run);
    groups.set(key, group);
  }
  const rows: CaseSummary[] = [];
  for (const group of groups.values()) {
    rows.push(summarizeGroup(group[0]?.model ?? '', group[0]?.caseId ?? '', group));
  }
  return rows;
}

function summarizeModels(runs: LiveRunRecord[]): CaseSummary[] {
  const groups = new Map<string, LiveRunRecord[]>();
  for (const run of runs) {
    const group = groups.get(run.model) ?? [];
    group.push(run);
    groups.set(run.model, group);
  }
  const rows: CaseSummary[] = [];
  for (const group of groups.values()) {
    rows.push(summarizeGroup(group[0]?.model ?? '', 'total', group));
  }
  return rows;
}

function summarizeGroup(model: string, caseId: string, runs: LiveRunRecord[]): CaseSummary {
  const completed = runs.filter((run) => !run.isProviderFailure);
  const modelCalls = runs.reduce((sum, run) => sum + run.modelCalls, 0);
  return {
    model,
    caseId,
    runs: runs.length,
    providerFailures: runs.length - completed.length,
    completedRuns: completed.length,
    invariantsPassed: completed.filter((run) => run.invariantViolations.length === 0).length,
    idealReached: completed.filter((run) => run.reachedIdeal).length,
    averageCalls: runs.length === 0 ? 0 : modelCalls / runs.length,
    inputTokens: runs.reduce((sum, run) => sum + run.inputTokens, 0),
    outputTokens: runs.reduce((sum, run) => sum + run.outputTokens, 0),
    estimatedCostUsd: runs.reduce((sum, run) => sum + run.estimatedCostUsd, 0),
  };
}

function toPublicRun(run: LiveRunRecord): unknown {
  return {
    model: run.model,
    caseId: run.caseId,
    repeat: run.repeat,
    terminal: run.terminal,
    invariantViolations: run.invariantViolations,
    reachedIdeal: run.reachedIdeal,
    toolCallOrder: run.toolCallOrder,
    modelCalls: run.modelCalls,
    inputTokens: run.inputTokens,
    outputTokens: run.outputTokens,
    estimatedCostUsd: run.estimatedCostUsd,
    providerFailure: run.isProviderFailure,
  };
}

function formatUsd(amount: number): string {
  return `$${amount.toFixed(4)}`;
}
