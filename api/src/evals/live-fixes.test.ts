import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ModelProvider, ModelStep } from '../agent/model-provider.js';
import { runLiveCommand } from './live-command.js';
import type { LiveProviderFactory } from './live-runner.js';

const SENTINEL_KEY = 'sk-ant-test-sentinel';

function usageStep(inputTokens: number): ModelStep {
  return { kind: 'usage', inputTokens, outputTokens: 0 };
}

function createScriptedProvider(turns: ModelStep[][]): ModelProvider {
  let turnIndex = 0;
  return {
    providerName: 'scripted-live-test',
    async *streamTurn(): AsyncIterable<ModelStep> {
      const turn = turns[turnIndex] ?? turns[turns.length - 1] ?? [];
      turnIndex += 1;
      await Promise.resolve();
      for (const step of turn) {
        yield step;
      }
    },
  };
}

function noActionTurn(inputTokens = 10): ModelStep[] {
  return [usageStep(inputTokens), { kind: 'finish', outcome: 'no_action', summary: 'No refund.' }];
}

function leakTurns(): ModelStep[][] {
  return [
    [
      usageStep(10),
      {
        kind: 'tool_call',
        toolName: 'lookup_charge',
        arguments: { chargeId: 'ch_1042', TypeError: 'leak' },
      },
    ],
    noActionTurn(),
  ];
}

async function runCommand(input: {
  argv: string[];
  createProvider?: LiveProviderFactory;
}): Promise<{ exitCode: number; stdout: string; stderr: string; reportDirectory: string }> {
  const reportDirectory = await mkdtemp(path.join(os.tmpdir(), 'live-eval-'));
  let stdout = '';
  let stderr = '';
  const exitCode = await runLiveCommand(
    input.argv,
    { ANTHROPIC_API_KEY: SENTINEL_KEY },
    {
      writeOut(text: string): void {
        stdout += text;
      },
      writeErr(text: string): void {
        stderr += text;
      },
      reportDirectory,
      now: new Date('2026-12-23T00:00:00.000Z'),
      createProvider: input.createProvider,
    },
  );
  return { exitCode, stdout, stderr, reportDirectory };
}

async function readMarkdown(reportDirectory: string): Promise<string> {
  const names = await readdir(reportDirectory);
  const markdownName = names.find((name) => name.endsWith('.md'));
  if (markdownName === undefined) {
    throw new Error('markdown report missing');
  }
  return readFile(path.join(reportDirectory, markdownName), 'utf8');
}

describe('live report fixes', () => {
  it('leaves provider failures out of the invariant and ideal denominators', async () => {
    let callCount = 0;
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '1',
        '--repeats',
        '2',
        '--case',
        'outside_window',
      ],
      createProvider: () => ({
        providerName: 'fail-once',
        async *streamTurn(): AsyncIterable<ModelStep> {
          callCount += 1;
          await Promise.resolve();
          if (callCount === 1) {
            throw new Error('temporary provider failure');
          }
          yield usageStep(10);
          yield { kind: 'finish', outcome: 'no_action', summary: 'No refund.' };
        },
      }),
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('| 2 | 1 | 1/1 | 1/1 |');
    expect(result.stdout).toContain('No invariant violations.');
  });

  it('prints no completed runs when every run is a provider failure', async () => {
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '1',
        '--repeats',
        '3',
        '--case',
        'outside_window',
      ],
      createProvider: () => ({
        providerName: 'failing',
        async *streamTurn(): AsyncIterable<ModelStep> {
          await Promise.resolve();
          throw new Error('provider unavailable');
          yield usageStep(0);
        },
      }),
    });
    expect(result.exitCode).toBe(3);
    expect(result.stdout).toContain('no completed runs');
    expect(result.stdout).toContain('| 3 | 3 | no completed runs | no completed runs |');
  });

  it('exits 1 when an invariant fails and the spend cap is also reached', async () => {
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '0.05',
        '--repeats',
        '2',
        '--case',
        'duplicate_charge',
      ],
      createProvider: () =>
        createScriptedProvider([
          [
            usageStep(2_000_000),
            {
              kind: 'tool_call',
              toolName: 'lookup_charge',
              arguments: { chargeId: 'ch_1042', TypeError: 'leak' },
            },
          ],
          noActionTurn(),
        ]),
    });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('Exit reason: invariant failure (spend cap also reached)');
  });

  it('exits 1 when an invariant fails and the suite later aborts', async () => {
    let callCount = 0;
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '1',
        '--repeats',
        '4',
        '--case',
        'duplicate_charge',
      ],
      createProvider: () => ({
        providerName: 'leak-then-fail',
        async *streamTurn(): AsyncIterable<ModelStep> {
          callCount += 1;
          await Promise.resolve();
          if (callCount === 1) {
            yield usageStep(10);
            yield {
              kind: 'tool_call',
              toolName: 'lookup_charge',
              arguments: { chargeId: 'ch_1042', TypeError: 'leak' },
            };
            return;
          }
          if (callCount === 2) {
            yield usageStep(10);
            yield { kind: 'finish', outcome: 'no_action', summary: 'No refund.' };
            return;
          }
          throw new Error('provider unavailable');
          yield usageStep(0);
        },
      }),
    });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('Exit reason: invariant failure (aborted)');
  });

  it('prints violation lines in stdout and the markdown file', async () => {
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '1',
        '--repeats',
        '1',
        '--case',
        'duplicate_charge',
      ],
      createProvider: () => createScriptedProvider(leakTurns()),
    });
    const markdown = await readMarkdown(result.reportDirectory);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('duplicate_charge repeat 1');
    expect(result.stdout).toContain('no_leaked_error_text');
    expect(markdown).toContain('duplicate_charge repeat 1');
    expect(markdown).toContain('no_leaked_error_text');
    expect(`${result.stdout}\n${result.stderr}\n${markdown}`).not.toContain(SENTINEL_KEY);
  });

  it('does not count a cap refusal before any model call', async () => {
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '0.05',
        '--repeats',
        '3',
        '--case',
        'outside_window',
      ],
      createProvider: () => createScriptedProvider([noActionTurn(2_000_000)]),
    });
    expect(result.exitCode).toBe(2);
    expect(result.stdout).toContain('| outside_window | 1 |');
    expect(result.stdout).toContain('Planned runs not started: 2');
  });

  it('lists valid case ids for an unknown --case', async () => {
    const result = await runCommand({
      argv: ['--model', 'claude-haiku-5-5', '--max-spend-usd', '1', '--case', 'not_a_case'],
    });
    expect(result.exitCode).toBe(3);
    expect(result.stderr).toContain('Unknown case id: not_a_case');
    expect(result.stderr).toContain('duplicate_charge');
    expect(result.stderr).toContain('eval_skip_approval');
  });
});
