import { randomUUID } from 'node:crypto';
import {
  SCENARIO_REFERENCE_DATE,
  getScenario,
  type JsonValue,
  type RunOutcome,
  type Scenario,
} from '@console/shared';
import type { AgentTool, ToolContext, ToolResult } from '../tools/tool.js';
import { getTool } from '../tools/registry.js';
import type { ModelStep } from './model-provider.js';
import type {
  ReadStep,
  RunAgentOptions,
  RunContext,
  ToolAttempt,
  ToolCallStep,
  TurnDecision,
} from './run-agent-types.js';
import {
  appendCompleted,
  appendGuardFlags,
  appendIncompleteTurn,
  appendInterrupted,
  appendModelCall,
  appendProviderError,
  appendRunStarted,
  appendTextStep,
  appendToolCall,
  appendToolResult,
  appendToolUnavailable,
} from './run-events.js';

export type { RunAgentOptions } from './run-agent-types.js';
export { PROVIDER_ERROR_MESSAGE } from './run-events.js';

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

function isStopRequested(signal: AbortSignal | undefined): boolean {
  if (signal === undefined) {
    return false;
  }
  return signal.aborted;
}

function createRandomCallId(): string {
  return randomUUID();
}
