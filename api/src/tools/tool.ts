import { JsonValueSchema, type JsonValue, type ToolName } from '@console/shared';
import type { ZodError } from 'zod';

export type ToolResult = { ok: true; output: JsonValue } | { ok: false; errorMessage: string };

export type ToolContext = {
  now: string;
  chargeId: string;
};

export type AgentTool = {
  toolName: ToolName;
  execute(toolArguments: unknown, context: ToolContext): ToolResult;
};

export function toJsonValue(value: unknown): JsonValue {
  return JsonValueSchema.parse(value);
}

export function invalidArguments(error: ZodError): ToolResult {
  const issue = error.issues[0];
  const reason = issue === undefined ? 'rejected' : issue.message;
  return { ok: false, errorMessage: `Invalid arguments: ${reason}` };
}
