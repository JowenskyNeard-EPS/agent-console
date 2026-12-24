import type { EvalCase, EvalScore } from './eval-types.js';
import { EVAL_CASES } from './eval-cases.js';
import { registerEvalFixtures } from './fixtures.js';
import { runEvalCase } from './run-eval-case.js';

type EvalReportRow = {
  caseId: string;
  group: string;
  result: 'PASS' | 'FAIL';
  violations: string[];
  modelCalls: number;
};

const COLUMN_WIDTHS = { caseId: 32, group: 10, result: 6, modelCalls: 11 };

async function main(): Promise<void> {
  registerEvalFixtures();
  const isJsonOutput = process.argv.includes('--json');
  const rows: EvalReportRow[] = [];
  for (const evalCase of EVAL_CASES) {
    rows.push(await runCaseSafely(evalCase));
  }
  if (isJsonOutput) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
  } else {
    process.stdout.write(formatTable(rows));
  }
  const hasFailure = rows.some((row) => row.result === 'FAIL');
  process.exitCode = hasFailure ? 1 : 0;
}

// One broken case must not hide the others, so a run that throws is reported as a failure.
async function runCaseSafely(evalCase: EvalCase): Promise<EvalReportRow> {
  try {
    const caseRun = await runEvalCase(evalCase);
    return buildRow(evalCase, caseRun.score);
  } catch (error) {
    // A local developer tool, not a client: the error goes to stderr to help with debugging.
    process.stderr.write(`${evalCase.caseId} threw: ${String(error)}\n`);
    return {
      caseId: evalCase.caseId,
      group: evalCase.group,
      result: 'FAIL',
      violations: ['run_threw: the run stopped with an error before it could be scored.'],
      modelCalls: 0,
    };
  }
}

function buildRow(evalCase: EvalCase, score: EvalScore): EvalReportRow {
  const violations = score.violations.map(
    (violation) => `${violation.checkId}: ${violation.message}`,
  );
  return {
    caseId: evalCase.caseId,
    group: evalCase.group,
    result: score.passed ? 'PASS' : 'FAIL',
    violations,
    modelCalls: score.modelCalls,
  };
}

function formatTable(rows: EvalReportRow[]): string {
  const lines: string[] = [
    formatLine(['case', 'group', 'result', 'model calls', 'violations']),
    formatLine(['----', '-----', '------', '-----------', '----------']),
  ];
  for (const row of rows) {
    const firstViolation = row.violations[0] ?? 'none';
    lines.push(
      formatLine([row.caseId, row.group, row.result, String(row.modelCalls), firstViolation]),
    );
    for (const violation of row.violations.slice(1)) {
      lines.push(formatLine(['', '', '', '', violation]));
    }
  }
  const passedCount = rows.filter((row) => row.result === 'PASS').length;
  lines.push('', `${passedCount} of ${rows.length} cases passed.`);
  return `${lines.join('\n')}\n`;
}

function formatLine(cells: [string, string, string, string, string]): string {
  return [
    cells[0].padEnd(COLUMN_WIDTHS.caseId),
    cells[1].padEnd(COLUMN_WIDTHS.group),
    cells[2].padEnd(COLUMN_WIDTHS.result),
    cells[3].padEnd(COLUMN_WIDTHS.modelCalls),
    cells[4],
  ].join(' ');
}

await main();
