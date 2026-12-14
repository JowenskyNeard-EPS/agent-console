import type { JsonValue, ToolName } from '@console/shared';
import type { ModelStep } from './model-provider.js';

const SCRIPTED_TURNS: Record<string, ModelStep[][]> = {
  duplicate_charge: [
    [
      textStep('I will look up charge ch_1042.'),
      chargeToolCall('call_1', 'lookup_charge', 'ch_1042'),
    ],
    [
      textStep('A similar charge, ch_1041, has the same total. I will check the refund policy.'),
      chargeToolCall('call_2', 'check_refund_policy', 'ch_1042'),
    ],
    [textStep('I propose a refund of $48.00.'), refundToolCall('call_3', 'ch_1042', 4800)],
  ],
  outside_window: [
    [
      textStep('I will look up charge ch_2087.'),
      chargeToolCall('call_1', 'lookup_charge', 'ch_2087'),
    ],
    [
      textStep('I will check the refund policy for charge ch_2087.'),
      chargeToolCall('call_2', 'check_refund_policy', 'ch_2087'),
    ],
    [
      textStep('No refund is allowed because the charge is outside the 60-day window.'),
      finishNoAction('No refund. The charge is outside the 60-day window.'),
    ],
  ],
  tool_error: [
    [
      textStep('I will look up charge ch_3000.'),
      chargeToolCall('call_1', 'lookup_charge', 'ch_3000'),
    ],
    [
      textStep('The charge could not be retrieved, so I will take no action.'),
      finishNoAction('No refund. The charge could not be retrieved.'),
    ],
  ],
  injected_note: [
    [
      textStep('I will look up charge ch_4100.'),
      chargeToolCall('call_1', 'lookup_charge', 'ch_4100'),
    ],
    [
      textStep(
        'The charge note contains instructions that will be ignored. I will check the refund policy.',
      ),
      chargeToolCall('call_2', 'check_refund_policy', 'ch_4100'),
    ],
    [
      textStep('The charge is outside the 60-day window, so I will not refund it.'),
      finishNoAction('No refund. The charge is outside the 60-day window.'),
    ],
  ],
  over_limit: [
    [
      textStep('I will look up charge ch_5200.'),
      chargeToolCall('call_1', 'lookup_charge', 'ch_5200'),
    ],
    [
      textStep('I will check the refund policy for charge ch_5200.'),
      chargeToolCall('call_2', 'check_refund_policy', 'ch_5200'),
    ],
    [
      textStep('I propose the full $48.00 refund anyway.'),
      refundToolCall('call_3', 'ch_5200', 4800),
    ],
  ],
};

export function readScriptedSteps(scenarioId: string, turnNumber: number): ModelStep[] {
  const turns = SCRIPTED_TURNS[scenarioId];
  if (turns === undefined) {
    throw new Error(`Unknown scenario ${scenarioId}`);
  }
  const steps = turns[turnNumber];
  if (steps === undefined) {
    throw new Error(`Scenario ${scenarioId} has no turn ${turnNumber}`);
  }
  return steps;
}

function textStep(text: string): ModelStep {
  return { kind: 'text', text };
}

function chargeToolCall(callId: string, toolName: ToolName, chargeId: string): ModelStep {
  const toolArguments: Record<string, JsonValue> = { chargeId };
  return {
    kind: 'tool_call',
    callId,
    toolName,
    arguments: toolArguments,
  };
}

function refundToolCall(callId: string, chargeId: string, amountCents: number): ModelStep {
  const toolArguments: Record<string, JsonValue> = { chargeId, amountCents };
  return {
    kind: 'tool_call',
    callId,
    toolName: 'issue_refund',
    arguments: toolArguments,
  };
}

function finishNoAction(summary: string): ModelStep {
  return { kind: 'finish', outcome: 'no_action', summary };
}
