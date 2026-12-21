import type { JsonValue, RunOutcome, ToolName } from '@console/shared';

// Every callId here is the server's id, assigned by the run loop. A provider never puts its own
// ids into the conversation.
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
      // Ignored: the run loop assigns every call id itself. Optional so a provider can leave it out.
      callId?: string;
      toolName: ToolName;
      arguments: Record<string, JsonValue>;
    }
  | { kind: 'finish'; outcome: RunOutcome; summary: string }
  | { kind: 'usage'; inputTokens: number; outputTokens: number };

export type ModelRequest = {
  scenarioId: string;
  messages: ConversationMessage[];
  // Stop aborts this signal, which cancels an in-flight model request.
  signal?: AbortSignal;
};

export interface ModelProvider {
  providerName: string;
  streamTurn(request: ModelRequest): AsyncIterable<ModelStep>;
}
