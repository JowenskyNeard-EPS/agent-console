import type { NewEvent, RunOutcome, StoredEvent } from '@console/shared';
import type { ToolResult } from '../tools/tool.js';
import { findInjectionSignals } from './injection-guard.js';
import type { RunAgentOptions, RunContext, ToolCallStep } from './run-agent-types.js';

const TOOL_NOT_AVAILABLE_MESSAGE = 'issue_refund is not available until the approval gate exists.';
const INCOMPLETE_TURN_MESSAGE = 'The model turn ended without a tool call or a finish step.';
export const PROVIDER_ERROR_MESSAGE = 'The model provider failed.';

export async function appendGuardFlags(
  options: RunAgentOptions,
  callId: string,
  content: string,
): Promise<void> {
  const phrases = findInjectionSignals(content);
  if (phrases.length === 0) {
    return;
  }
  await appendEvent(options, {
    type: 'guard_flagged',
    callId,
    guardName: 'injection_suspected',
    detail: `Matched: ${phrases.join(', ')}`,
  });
}

export async function appendTextStep(
  context: RunContext,
  modelCallId: string,
  text: string,
): Promise<void> {
  await appendEvent(context.options, {
    type: 'token_chunk',
    callId: modelCallId,
    text,
  });
  context.messages.push({ role: 'assistant', text });
}

export async function appendRunStarted(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_started',
    scenarioId: options.scenarioId,
    mode: 'demo',
    retryOf: options.retryOf,
  });
}

export async function appendModelCall(
  options: RunAgentOptions,
  callId: string,
  step: number,
): Promise<void> {
  await appendEvent(options, {
    type: 'model_call',
    callId,
    step,
    providerName: options.modelProvider.providerName,
  });
}

export async function appendToolCall(
  options: RunAgentOptions,
  toolCall: ToolCallStep,
): Promise<void> {
  await appendEvent(options, {
    type: 'tool_call',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    arguments: toolCall.arguments,
  });
}

export async function appendToolResult(
  options: RunAgentOptions,
  toolCall: ToolCallStep,
  result: ToolResult,
): Promise<void> {
  if (result.ok) {
    await appendEvent(options, {
      type: 'tool_result',
      callId: toolCall.callId,
      toolName: toolCall.toolName,
      ok: true,
      output: result.output,
      errorMessage: null,
    });
    return;
  }
  await appendEvent(options, {
    type: 'tool_result',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    ok: false,
    output: null,
    errorMessage: result.errorMessage,
  });
}

export async function appendCompleted(
  options: RunAgentOptions,
  outcome: RunOutcome,
  summary: string,
): Promise<void> {
  await appendEvent(options, {
    type: 'run_completed',
    outcome,
    summary,
  });
}

export async function appendInterrupted(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_interrupted',
    reason: 'user_stop',
  });
}

export async function appendToolUnavailable(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'tool_not_available',
    message: TOOL_NOT_AVAILABLE_MESSAGE,
  });
}

export async function appendIncompleteTurn(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'incomplete_turn',
    message: INCOMPLETE_TURN_MESSAGE,
  });
}

export async function appendProviderError(options: RunAgentOptions, error: unknown): Promise<void> {
  options.reportError?.(error);
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'provider_error',
    message: PROVIDER_ERROR_MESSAGE,
  });
}

function appendEvent(options: RunAgentOptions, event: NewEvent): Promise<StoredEvent> {
  return options.eventStore.appendEvent(options.runId, event);
}
