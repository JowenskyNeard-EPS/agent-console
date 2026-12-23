import type { StoredEvent, ToolName } from '@console/shared';
import { isTerminalRunState, type RunUiState } from './run-state.js';

export type ToolRowView = {
  callId: string;
  toolName: ToolName;
  label: string;
  statusText: string;
  durationText: string | null;
  failureText: string | null;
  argumentsJson: string;
  resultJson: string | null;
  arrivedAt: string;
};

const TOOL_LABELS: Record<ToolName, string> = {
  lookup_charge: 'Looked up charge',
  check_refund_policy: 'Checked refund policy',
  issue_refund: 'Issued refund (mock)',
};

export function buildToolRows(events: StoredEvent[], state: RunUiState): ToolRowView[] {
  const rows: ToolRowView[] = [];
  for (const event of events) {
    if (event.type !== 'tool_call') {
      continue;
    }
    rows.push(buildToolRow(event, findToolResult(events, event.callId), state));
  }
  return rows;
}

export function toolLabel(toolName: ToolName): string {
  return TOOL_LABELS[toolName];
}

function buildToolRow(
  toolCall: StoredEvent & { type: 'tool_call' },
  toolResult: (StoredEvent & { type: 'tool_result' }) | null,
  state: RunUiState,
): ToolRowView {
  return {
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    label: toolLabel(toolCall.toolName),
    statusText: toolStatusText(toolResult, state),
    durationText: toolDurationText(toolCall, toolResult),
    failureText: toolFailureText(toolResult),
    argumentsJson: JSON.stringify(toolCall.arguments, null, 2),
    resultJson: toolResultJson(toolResult),
    arrivedAt: toolCall.at,
  };
}

function findToolResult(
  events: StoredEvent[],
  callId: string,
): (StoredEvent & { type: 'tool_result' }) | null {
  for (const event of events) {
    if (event.type === 'tool_result' && event.callId === callId) {
      return event;
    }
  }
  return null;
}

function toolStatusText(
  toolResult: (StoredEvent & { type: 'tool_result' }) | null,
  state: RunUiState,
): string {
  if (toolResult === null) {
    if (isTerminalRunState(state)) {
      return 'Not completed';
    }
    return 'running';
  }
  if (toolResult.ok) {
    return 'ok';
  }
  return 'failed';
}

function toolDurationText(
  toolCall: StoredEvent & { type: 'tool_call' },
  toolResult: (StoredEvent & { type: 'tool_result' }) | null,
): string | null {
  if (toolResult === null) {
    return null;
  }
  return formatDuration(toolCall.at, toolResult.at);
}

function toolFailureText(
  toolResult: (StoredEvent & { type: 'tool_result' }) | null,
): string | null {
  if (toolResult === null || toolResult.ok || toolResult.errorMessage === null) {
    return null;
  }
  return `Tool failed: ${toolResult.errorMessage}`;
}

function toolResultJson(toolResult: (StoredEvent & { type: 'tool_result' }) | null): string | null {
  if (toolResult === null) {
    return null;
  }
  return JSON.stringify(
    { ok: toolResult.ok, output: toolResult.output, errorMessage: toolResult.errorMessage },
    null,
    2,
  );
}

function formatDuration(startIso: string, endIso: string): string {
  const durationMs = Date.parse(endIso) - Date.parse(startIso);
  if (!Number.isFinite(durationMs) || durationMs < 100) {
    const rounded = Number.isFinite(durationMs) && durationMs > 0 ? Math.round(durationMs) : 0;
    return `${rounded} ms`;
  }
  const seconds = durationMs / 1000;
  return `${seconds.toFixed(1)}s`;
}
