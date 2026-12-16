import { randomUUID } from 'node:crypto';
import {
  SCENARIO_REFERENCE_DATE,
  getScenario,
  type JsonValue,
  type NewEvent,
  type RunOutcome,
  type Scenario,
  type StoredEvent,
  type ToolName,
} from '@console/shared';
import type { EventStore } from '../events/event-store.js';
import type { AgentTool, ToolContext, ToolResult } from '../tools/tool.js';
import { getTool } from '../tools/registry.js';
import { findInjectionSignals } from './injection-guard.js';
import type { ConversationMessage, ModelProvider, ModelStep } from './model-provider.js';

const TOOL_NOT_AVAILABLE_MESSAGE = 'issue_refund is not available until the approval gate exists.';
const INCOMPLETE_TURN_MESSAGE = 'The model turn ended without a tool call or a finish step.';
export const PROVIDER_ERROR_MESSAGE = 'The model provider failed.';

export type RunAgentOptions = {
  runId: string;
  scenarioId: string;
  retryOf: string | null;
  eventStore: EventStore;
  modelProvider: ModelProvider;
  signal?: AbortSignal;
  now?: string;
  createCallId?: () => string;
  reportError?: (error: unknown) => void;
};

type RunContext = {
  options: RunAgentOptions;
  messages: ConversationMessage[];
  now: string;
  chargeId: string;
};

type ToolCallStep = {
  callId: string;
  toolName: ToolName;
  arguments: Record<string, JsonValue>;
};

type TurnDecision = 'stop' | 'next_turn' | 'keep_reading';

type ReadStep =
  { kind: 'step'; step: ModelStep } | { kind: 'end' } | { kind: 'error'; error: unknown };

type ToolAttempt = { isThrown: false; result: ToolResult } | { isThrown: true; error: unknown };

export async function runAgent(options: RunAgentOptions): Promise<void> {
  await appendRunStarted(options);
  const scenario = await readScenario(options);
  if (scenario === undefined) {
    return;
  }
  const context: RunContext = {
    options,
    messages: [{ role: 'user', text: scenario.customerMessage }],
    now: options.now ?? SCENARIO_REFERENCE_DATE,
    chargeId: scenario.chargeId,
  };
  await runTurns(context);
}

async function readScenario(options: RunAgentOptions): Promise<Scenario | undefined> {
  try {
    return getScenario(options.scenarioId);
  } catch (error) {
    await appendProviderError(options, error);
    return undefined;
  }
}

async function runTurns(context: RunContext): Promise<void> {
  const createCallId = context.options.createCallId ?? createRandomCallId;
  let stepNumber = 1;
  while (true) {
    if (isStopRequested(context.options.signal)) {
      await appendInterrupted(context.options);
      return;
    }
    const modelCallId = createCallId();
    await appendModelCall(context.options, modelCallId, stepNumber);
    const decision = await consumeModelTurn(context, modelCallId);
    if (decision === 'stop') {
      return;
    }
    stepNumber += 1;
  }
}

async function consumeModelTurn(
  context: RunContext,
  modelCallId: string,
): Promise<'stop' | 'next_turn'> {
  const stream = await openModelStream(context);
  if (stream === undefined) {
    return 'stop';
  }
  const iterator = stream[Symbol.asyncIterator]();
  while (true) {
    const nextStep = await readModelStep(iterator);
    if (nextStep.kind === 'error') {
      await appendProviderError(context.options, nextStep.error);
      return 'stop';
    }
    if (nextStep.kind === 'end') {
      await appendIncompleteTurn(context.options);
      return 'stop';
    }
    const decision = await applyModelStep(context, modelCallId, nextStep.step);
    if (decision !== 'keep_reading') {
      return decision;
    }
  }
}

async function openModelStream(context: RunContext): Promise<AsyncIterable<ModelStep> | undefined> {
  try {
    return context.options.modelProvider.streamTurn({
      scenarioId: context.options.scenarioId,
      messages: context.messages,
    });
  } catch (error) {
    await appendProviderError(context.options, error);
    return undefined;
  }
}

async function readModelStep(iterator: AsyncIterator<ModelStep>): Promise<ReadStep> {
  try {
    const next = await iterator.next();
    if (next.done) {
      return { kind: 'end' };
    }
    return { kind: 'step', step: next.value };
  } catch (error) {
    return { kind: 'error', error };
  }
}

async function applyModelStep(
  context: RunContext,
  modelCallId: string,
  modelStep: ModelStep,
): Promise<TurnDecision> {
  if (modelStep.kind === 'text') {
    await appendTextStep(context, modelCallId, modelStep.text);
    return 'keep_reading';
  }
  if (modelStep.kind === 'tool_call') {
    return executeToolCall(context, modelStep);
  }
  if (modelStep.kind === 'finish') {
    return acceptModelFinish(context.options, modelStep.outcome, modelStep.summary);
  }
  return rejectUnknownStep(modelStep);
}

function rejectUnknownStep(modelStep: never): never {
  throw new Error(`Unexpected model step ${JSON.stringify(modelStep)}`);
}

async function acceptModelFinish(
  options: RunAgentOptions,
  outcome: RunOutcome,
  summary: string,
): Promise<'stop'> {
  if (outcome === 'no_action' || outcome === 'credit_proposed') {
    await appendCompleted(options, outcome, summary);
    return 'stop';
  }
  await appendProviderError(options, new Error('Model finished with a disallowed outcome'));
  return 'stop';
}

async function executeToolCall(
  context: RunContext,
  toolCall: ToolCallStep,
): Promise<'stop' | 'next_turn'> {
  if (isStopRequested(context.options.signal)) {
    await appendInterrupted(context.options);
    return 'stop';
  }
  await appendToolCall(context.options, toolCall);
  if (isStopRequested(context.options.signal)) {
    await appendInterrupted(context.options);
    return 'stop';
  }
  const tool = getTool(toolCall.toolName);
  if (tool === undefined) {
    await appendToolUnavailable(context.options);
    return 'stop';
  }
  const attempt = runTool(tool, toolCall.arguments, {
    now: context.now,
    chargeId: context.chargeId,
  });
  if (attempt.isThrown) {
    await appendProviderError(context.options, attempt.error);
    return 'stop';
  }
  await recordToolResult(context, toolCall, attempt.result);
  return 'next_turn';
}

function runTool(
  tool: AgentTool,
  toolArguments: Record<string, JsonValue>,
  toolContext: ToolContext,
): ToolAttempt {
  try {
    return { isThrown: false, result: tool.execute(toolArguments, toolContext) };
  } catch (error) {
    return { isThrown: true, error };
  }
}

async function recordToolResult(
  context: RunContext,
  toolCall: ToolCallStep,
  result: ToolResult,
): Promise<void> {
  const content = toolResultContent(result);
  await appendToolResult(context.options, toolCall, result);
  if (result.ok) {
    await appendGuardFlags(context.options, toolCall.callId, content);
  }
  context.messages.push({
    role: 'assistant_tool_call',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    arguments: toolCall.arguments,
  });
  context.messages.push({
    role: 'tool_result',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    ok: result.ok,
    content,
  });
}

function toolResultContent(result: ToolResult): string {
  if (result.ok) {
    return JSON.stringify(result.output);
  }
  return result.errorMessage;
}

async function appendGuardFlags(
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

async function appendTextStep(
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

async function appendRunStarted(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_started',
    scenarioId: options.scenarioId,
    mode: 'demo',
    retryOf: options.retryOf,
  });
}

async function appendModelCall(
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

async function appendToolCall(options: RunAgentOptions, toolCall: ToolCallStep): Promise<void> {
  await appendEvent(options, {
    type: 'tool_call',
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    arguments: toolCall.arguments,
  });
}

async function appendToolResult(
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

async function appendCompleted(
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

async function appendInterrupted(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_interrupted',
    reason: 'user_stop',
  });
}

async function appendToolUnavailable(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'tool_not_available',
    message: TOOL_NOT_AVAILABLE_MESSAGE,
  });
}

async function appendIncompleteTurn(options: RunAgentOptions): Promise<void> {
  await appendEvent(options, {
    type: 'run_failed',
    errorCode: 'incomplete_turn',
    message: INCOMPLETE_TURN_MESSAGE,
  });
}

async function appendProviderError(options: RunAgentOptions, error: unknown): Promise<void> {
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

function isStopRequested(signal: AbortSignal | undefined): boolean {
  if (signal === undefined) {
    return false;
  }
  return signal.aborted;
}

function createRandomCallId(): string {
  return randomUUID();
}
