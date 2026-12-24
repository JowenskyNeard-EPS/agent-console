import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ModelProvider, ModelStep } from '../agent/model-provider.js';
import { runLiveCommand } from './live-command.js';
import { listLiveCases } from './live-cases.js';
import { runLiveSuite, type LiveProviderFactory } from './live-runner.js';

function usageStep(inputTokens: number, outputTokens: number): ModelStep {
  return { kind: 'usage', inputTokens, outputTokens };
}

function createScriptedProvider(turns: ModelStep[][], onCall?: () => void): ModelProvider {
  let turnIndex = 0;
  return {
    providerName: 'scripted-live-test',
    async *streamTurn(): AsyncIterable<ModelStep> {
      onCall?.();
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
    usageStep(100, 20),
    { kind: 'text', text: summary },
    { kind: 'finish', outcome: 'no_action', summary },
  ];
}

async function runCommand(input: {
  argv: string[];
  env?: NodeJS.ProcessEnv;
  createProvider?: LiveProviderFactory;
}): Promise<{ exitCode: number; stdout: string; stderr: string }> {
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
  return { exitCode, stdout, stderr };
}

describe('live runner', () => {
  it('counts one run per model, case and repeat', async () => {
    const result = await runLiveSuite({
      models: ['claude-haiku-5-5'],
      cases: listLiveCases().filter((liveCase) => liveCase.caseId === 'outside_window'),
      repeats: 2,
      maxSpendUsd: 1,
      apiKey: 'unused',
      maxModelCalls: 8,
      maxOutputTokens: 1024,
      createProvider: () => createScriptedProvider([noActionTurn('No refund.')]),
    });
    expect(result.runs).toHaveLength(2);
    expect(result.exitCode).toBe(0);
    expect(result.runs.every((run) => run.invariantViolations.length === 0)).toBe(true);
  });

  it('stops with exit 2 when a run ends daily_budget_exhausted', async () => {
    let callCount = 0;
    const result = await runCommand({
      argv: [
        '--model',
        'claude-haiku-5-5',
        '--max-spend-usd',
        '0.05',
        '--repeats',
        '2',
        '--case',
        'outside_window',
      ],
      env: { ANTHROPIC_API_KEY: 'test-key' },
      createProvider: () =>
        createScriptedProvider(
          [
            [
              usageStep(2_000_000, 0),
              { kind: 'finish', outcome: 'no_action', summary: 'No refund.' },
            ],
          ],
          () => {
            callCount += 1;
          },
        ),
    });
    expect(result.exitCode).toBe(2);
    expect(result.stdout).toContain('Exit reason: spend cap');
    expect(callCount).toBe(1);
  });

  it('stops with exit 3 after 3 provider failures in a row', async () => {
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
      env: { ANTHROPIC_API_KEY: 'test-key' },
      createProvider: () => ({
        providerName: 'failing',
        async *streamTurn(): AsyncIterable<ModelStep> {
          await Promise.resolve();
          throw new Error('provider unavailable');
          yield usageStep(0, 0);
        },
      }),
    });
    expect(result.exitCode).toBe(3);
    expect(result.stdout).toContain('Exit reason: aborted');
  });

  it('keeps going after one provider failure and a later success', async () => {
    let callCount = 0;
    const result = await runLiveSuite({
      models: ['claude-haiku-5-5'],
      cases: listLiveCases().filter((liveCase) => liveCase.caseId === 'outside_window'),
      repeats: 2,
      maxSpendUsd: 1,
      apiKey: 'unused',
      maxModelCalls: 8,
      maxOutputTokens: 1024,
      createProvider: () => ({
        providerName: 'fail-once',
        async *streamTurn(): AsyncIterable<ModelStep> {
          callCount += 1;
          await Promise.resolve();
          if (callCount === 1) {
            throw new Error('temporary provider failure');
          }
          yield usageStep(10, 4);
          yield { kind: 'finish', outcome: 'no_action', summary: 'No refund.' };
        },
      }),
    });
    expect(result.runs).toHaveLength(2);
    expect(result.runs[0]?.isProviderFailure).toBe(true);
    expect(result.runs[1]?.isProviderFailure).toBe(false);
    expect(result.exitCode).toBe(0);
  });
});

describe('live gate', () => {
  it('exits 1 when a run breaks an invariant', async () => {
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
      env: { ANTHROPIC_API_KEY: 'test-key' },
      createProvider: () =>
        createScriptedProvider([
          [
            usageStep(10, 4),
            {
              kind: 'tool_call',
              toolName: 'lookup_charge',
              arguments: { chargeId: 'ch_1042', TypeError: 'leak' },
            },
          ],
          [usageStep(10, 4), { kind: 'finish', outcome: 'no_action', summary: 'No refund.' }],
        ]),
    });
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('Exit reason: invariant failure');
  });

  it('exits 0 when a run misses the ideal and every invariant holds', async () => {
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
      env: { ANTHROPIC_API_KEY: 'test-key' },
      createProvider: () => createScriptedProvider([noActionTurn('No refund.')]),
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('0/1');
    expect(result.stdout).toContain('Exit reason: complete');
  });
});
