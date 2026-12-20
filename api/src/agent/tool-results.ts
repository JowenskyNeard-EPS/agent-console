import type { ToolResult } from '../tools/tool.js';
import type { RunContext, ToolCallStep } from './run-agent-types.js';
import { appendGuardFlags, appendToolResult } from './run-events.js';

export async function recordToolResult(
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
