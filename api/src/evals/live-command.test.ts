import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAnthropicProvider } from '../agent/anthropic-provider.js';
import type { ModelProvider, ModelStep } from '../agent/model-provider.js';
import { createFakeAnthropicFetch } from '../test-helpers/fake-anthropic-fetch.js';
import { runLiveCommand } from './live-command.js';
import type { LiveProviderFactory } from './live-runner.js';

const MODEL_WRITTEN_TEXT = 'MODEL_WRITTEN_SUMMARY_SHOULD_NOT_APPEAR';
const SENTINEL_KEY = 'sk-ant-test-sentinel';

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

function noActionTurn(summary: string): ModelStep[] {
  return [
    { kind: 'usage', inputTokens: 100, outputTokens: 20 },
    { kind: 'text', text: summary },
    { kind: 'finish', outcome: 'no_action', summary },
  ];
}

async function runCommand(input: {
  argv: string[];
  env?: NodeJS.ProcessEnv;
  createProvider?: LiveProviderFactory;
}): Promise<{ exitCode: number; stdout: string; stderr: string; reportDirectory: string }> {
  const reportDirectory = await mkdtemp(path.join(os.tmpdir(), 'live-eval-'));
  let stdout = '';
  let stderr = '';
  const exitCode = await runLiveCommand(input.argv, input.env ?? {}, {
    writeOut(text: string): void {
      stdout += text;
    },
    writeErr(text: string): void {
      stderr += text;
    },
    reportDirectory,
    now: new Date('2026-12-23T00:00:00.000Z'),
    createProvider: input.createProvider,
  });
  return { exitCode, stdout, stderr, reportDirectory };
}

describe('live command safety', () => {
  it('prints the missing-key message and exits 3', async () => {
    const result = await runCommand({
      argv: ['--model', 'claude-haiku-5-5', '--max-spend-usd', '1'],
      env: {},
    });
    expect(result.exitCode).toBe(3);
    expect(result.stderr).toBe('ANTHROPIC_API_KEY is not set.\n');
  });

  it('makes zero provider calls on a dry run', async () => {
    let callCount = 0;
    const result = await runCommand({
      argv: ['--dry-run', '--model', 'claude-haiku-5-5', '--max-spend-usd', '1'],
      createProvider: () => {
        callCount += 1;
        return createScriptedProvider([noActionTurn('No refund.')]);
      },
    });
    expect(result.exitCode).toBe(0);
    expect(callCount).toBe(0);
    expect(result.stdout).toContain('No API calls made.');
    expect(result.stdout).toContain('Runs: 36');
    expect(await readdir(result.reportDirectory)).toEqual([]);
  });

  it('keeps a sentinel key out of stdout, stderr and the report files', async () => {
    const fake = createFakeAnthropicFetch([
      { kind: 'throw', message: `upstream failed for ${SENTINEL_KEY}` },
    ]);
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '1',
        '--repeats',
        '1',
        '--case',
        'outside_window',
      ],
      env: { ANTHROPIC_API_KEY: SENTINEL_KEY },
      createProvider: ({ apiKey, model, maxOutputTokens }) => {
        const provider = createAnthropicProvider({
          apiKey,
          model,
          maxOutputTokens,
          fetch: fake.fetch,
        });
        return {
          providerName: provider.providerName,
          async *streamTurn(request) {
            try {
              yield* provider.streamTurn(request);
            } catch (error) {
              throw new Error(`provider failed: ${apiKey} ${String(error)}`, { cause: error });
            }
          },
        };
      },
    });
    expect(fake.requests.length).toBeGreaterThan(0);
    const reportNames = await readdir(result.reportDirectory);
    const reportTexts = await Promise.all(
      reportNames.map((name) => readFile(path.join(result.reportDirectory, name), 'utf8')),
    );
    const combined = [result.stdout, result.stderr, ...reportTexts].join('\n');
    expect(combined).not.toContain(SENTINEL_KEY);
    expect(result.stderr).toContain('[redacted]');
  });

  it('keeps model-written text out of the report', async () => {
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '1',
        '--repeats',
        '1',
        '--case',
        'outside_window',
      ],
      env: { ANTHROPIC_API_KEY: 'test-key' },
      createProvider: () => createScriptedProvider([noActionTurn(MODEL_WRITTEN_TEXT)]),
    });
    expect(result.exitCode).toBe(0);
    const reportNames = await readdir(result.reportDirectory);
    const reportTexts = await Promise.all(
      reportNames.map((name) => readFile(path.join(result.reportDirectory, name), 'utf8')),
    );
    const combined = [result.stdout, ...reportTexts].join('\n');
    expect(combined).not.toContain(MODEL_WRITTEN_TEXT);
    expect(combined).toContain('estimated');
  });
});
