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
    '| model | case | runs | invariants | ideal | avg calls | input tokens | output tokens | estimated cost |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.model} | ${row.caseId} | ${row.runs} | ${row.invariantsPassed}/${row.runs} | ${row.idealReached}/${row.runs} | ${row.averageCalls} | ${row.inputTokens} | ${row.outputTokens} | estimated ${formatUsd(row.estimatedCostUsd)} |`,
    );
  }
  for (const total of summarizeModels(result.runs)) {
    lines.push(
      `| ${total.model} | total | ${total.runs} | ${total.invariantsPassed}/${total.runs} | ${total.idealReached}/${total.runs} | ${total.averageCalls} | ${total.inputTokens} | ${total.outputTokens} | estimated ${formatUsd(total.estimatedCostUsd)} |`,
    );
  }
  lines.push('', `Exit reason: ${result.exitReason}`);
  return {
    markdown: `${lines.join('\n')}\n`,
    json: {
      exitReason: result.exitReason,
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
  invariantsPassed: number;
  idealReached: number;
  averageCalls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
};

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
  const modelCalls = runs.reduce((sum, run) => sum + run.modelCalls, 0);
  return {
    model,
    caseId,
    runs: runs.length,
    invariantsPassed: runs.filter((run) => run.invariantViolations.length === 0).length,
    idealReached: runs.filter((run) => run.reachedIdeal).length,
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
