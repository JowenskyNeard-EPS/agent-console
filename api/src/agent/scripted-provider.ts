import type {
  ConversationMessage,
  ModelProvider,
  ModelRequest,
  ModelStep,
} from './model-provider.js';
import { readScriptedSteps } from './scripted-scenarios.js';

export function createScriptedProvider(options?: { stepDelayMs?: number }): ModelProvider {
  const stepDelayMs = options?.stepDelayMs ?? 0;
  return {
    providerName: 'scripted',
    streamTurn(request: ModelRequest): AsyncIterable<ModelStep> {
      return streamScriptedTurn(request, stepDelayMs);
    },
  };
}

async function* streamScriptedTurn(
  request: ModelRequest,
  stepDelayMs: number,
): AsyncGenerator<ModelStep> {
  const turnNumber = countToolCallTurns(request.messages);
  const steps = readScriptedSteps(request.scenarioId, turnNumber);
  for (const step of steps) {
    await pause(stepDelayMs);
    yield step;
  }
}

function countToolCallTurns(messages: ConversationMessage[]): number {
  let toolCallCount = 0;
  for (const message of messages) {
    if (message.role === 'assistant_tool_call') {
      toolCallCount += 1;
    }
  }
  return toolCallCount;
}

function pause(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, delayMs);
  });
}
