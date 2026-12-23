import type { ModelProvider, ModelRequest, ModelStep } from '../agent/model-provider.js';
import { createScriptedProvider } from '../agent/scripted-provider.js';
import type { EvalScript } from './eval-types.js';

export const INLINE_PROVIDER_NAME = 'scripted_inline';

export function createEvalScriptProvider(script: EvalScript): ModelProvider {
  if (script.kind === 'scenario') {
    return createScriptedProvider();
  }
  return createInlineProvider(script.turns);
}

// Turn N is the Nth model call of this provider. Each eval case gets a fresh provider.
function createInlineProvider(turns: ModelStep[][]): ModelProvider {
  let turnNumber = 0;
  return {
    providerName: INLINE_PROVIDER_NAME,
    streamTurn(request: ModelRequest): AsyncIterable<ModelStep> {
      const steps = turns[turnNumber];
      turnNumber += 1;
      if (steps === undefined) {
        throw new Error(`Inline script for ${request.scenarioId} has no turn ${turnNumber - 1}`);
      }
      return streamSteps(steps);
    },
  };
}

async function* streamSteps(steps: ModelStep[]): AsyncGenerator<ModelStep> {
  for (const step of steps) {
    await Promise.resolve();
    yield step;
  }
}
