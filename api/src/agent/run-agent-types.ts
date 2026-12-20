import type { JsonValue, ToolName } from '@console/shared';
import type { EventStore } from '../events/event-store.js';
import type { ToolResult } from '../tools/tool.js';
import type { ConversationMessage, ModelProvider, ModelStep } from './model-provider.js';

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

export type RunContext = {
  options: RunAgentOptions;
  messages: ConversationMessage[];
  now: string;
  chargeId: string;
};

export type ToolCallStep = {
  callId: string;
  toolName: ToolName;
  arguments: Record<string, JsonValue>;
};

export type TurnDecision = 'stop' | 'next_turn' | 'keep_reading';

export type ReadStep =
  { kind: 'step'; step: ModelStep } | { kind: 'end' } | { kind: 'error'; error: unknown };

export type ToolAttempt =
  { isThrown: false; result: ToolResult } | { isThrown: true; error: unknown };
