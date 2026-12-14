import { describe, expect, it } from 'vitest';
import type { ConversationMessage, ModelStep } from './model-provider.js';
import { createScriptedProvider } from './scripted-provider.js';

describe('createScriptedProvider', () => {
  const provider = createScriptedProvider();

  it('is named scripted', () => {
    expect(provider.providerName).toBe('scripted');
  });

  it('selects the turn from the assistant tool-call count', async () => {
    const firstTurn = await collectSteps(
      provider.streamTurn({
        scenarioId: 'duplicate_charge',
        messages: [{ role: 'user', text: 'I was charged twice this month.' }],
      }),
    );
    expect(stepLabels(firstTurn)).toEqual(['text', 'lookup_charge']);
    expect(firstTurn[0]).toMatchObject({ kind: 'text' });

    const secondTurn = await collectSteps(
      provider.streamTurn({
        scenarioId: 'duplicate_charge',
        messages: historyWithToolCalls(1, true),
      }),
    );
    expect(stepLabels(secondTurn)).toEqual(['text', 'check_refund_policy']);

    const thirdTurn = await collectSteps(
      provider.streamTurn({
        scenarioId: 'duplicate_charge',
        messages: historyWithToolCalls(2, false),
      }),
    );
    expect(stepLabels(thirdTurn)).toEqual(['text', 'issue_refund']);

    const finishTurn = await collectSteps(
      provider.streamTurn({
        scenarioId: 'outside_window',
        messages: historyWithToolCalls(2, false),
      }),
    );
    expect(stepLabels(finishTurn)).toEqual(['text', 'no_action']);
  });

  it('throws for an unknown scenario', async () => {
    await expect(
      collectSteps(provider.streamTurn({ scenarioId: 'missing_scenario', messages: [] })),
    ).rejects.toThrow('Unknown scenario missing_scenario');
  });
});

function historyWithToolCalls(
  toolCallCount: number,
  includeAssistantText: boolean,
): ConversationMessage[] {
  const messages: ConversationMessage[] = [{ role: 'user', text: 'hello' }];
  if (includeAssistantText) {
    messages.push({ role: 'assistant', text: 'Looking up the charge.' });
  }
  for (let index = 0; index < toolCallCount; index += 1) {
    messages.push({
      role: 'assistant_tool_call',
      callId: `call_${index + 1}`,
      toolName: 'lookup_charge',
      arguments: { chargeId: 'ch_1042' },
    });
  }
  return messages;
}

async function collectSteps(steps: AsyncIterable<ModelStep>): Promise<ModelStep[]> {
  const collected: ModelStep[] = [];
  for await (const step of steps) {
    collected.push(step);
  }
  return collected;
}

function stepLabels(steps: ModelStep[]): string[] {
  const labels: string[] = [];
  for (const step of steps) {
    if (step.kind === 'tool_call') {
      labels.push(step.toolName);
      continue;
    }
    if (step.kind === 'finish') {
      labels.push(step.outcome);
      continue;
    }
    labels.push(step.kind);
  }
  return labels;
}
