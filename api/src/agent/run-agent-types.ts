import type { JsonValue, ToolName } from '@console/shared';
import type { EventStore } from '../events/event-store.js';
import type { ApprovalDesk } from '../runs/approval-desk.js';
import type { ToolResult } from '../tools/tool.js';
import type { ConversationMessage, ModelProvider, ModelStep } from './model-provider.js';
import type { SpendLimits } from './spend-limits.js';

export type RunAgentOptions = {
  runId: string;
  scenarioId: string;
  retryOf: string | null;
  eventStore: EventStore;
  modelProvider: ModelProvider;
  // Without a desk, issue_refund fails closed: no approval can be asked for, so no refund runs.
  approvalDesk?: ApprovalDesk;
  // Present only for the live provider: it caps model calls and the day's token spend.
  spendLimits?: SpendLimits;
  mode?: 'demo' | 'live';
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
  // Tool call ids come from this counter (call_1, call_2, ...), never from the model.
  toolCallCount: number;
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
