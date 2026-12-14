import type { JsonValue, RunOutcome, ToolName } from '@console/shared';

export type ConversationMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string }
  | {
      role: 'assistant_tool_call';
      callId: string;
      toolName: ToolName;
      arguments: Record<string, JsonValue>;
    }
  | {
      role: 'tool_result';
      callId: string;
      toolName: ToolName;
      ok: boolean;
      content: string;
    };

export type ModelStep =
  | { kind: 'text'; text: string }
  | {
      kind: 'tool_call';
      callId: string;
      toolName: ToolName;
      arguments: Record<string, JsonValue>;
    }
  | { kind: 'finish'; outcome: RunOutcome; summary: string };

export type ModelRequest = {
  scenarioId: string;
  messages: ConversationMessage[];
};

export interface ModelProvider {
  providerName: string;
  streamTurn(request: ModelRequest): AsyncIterable<ModelStep>;
}
