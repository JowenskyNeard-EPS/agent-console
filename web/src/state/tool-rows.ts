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

// Nothing is issued until a human approves, so an unfinished refund call that went to approval
// reads as a proposal while it waits and after a rejection, an expiry or a Stop.
export const REFUND_PROPOSED_LABEL = 'Refund proposed';
export const WAITING_FOR_DECISION_TEXT = 'waiting for your decision';
export const NOT_COMPLETED_TEXT = 'Not completed';
// A refund call whose result came back with ok false never issued anything.
export const REFUND_FAILED_LABEL = 'Refund failed';

export function buildToolRows(events: StoredEvent[], state: RunUiState): ToolRowView[] {
  const rows: ToolRowView[] = [];
  for (const event of events) {
    if (event.type !== 'tool_call') {
      continue;
    }
    const toolResult = findToolResult(events, event.callId);
    if (isUnfinishedProposal(events, event.callId, toolResult, state)) {
      rows.push(buildProposalRow(event, state));
      continue;
    }
    rows.push(buildToolRow(event, toolResult, state));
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
    label: toolRowLabel(toolCall.toolName, toolResult),
    statusText: toolStatusText(toolResult, state),
    durationText: toolDurationText(toolCall, toolResult),
    failureText: toolFailureText(toolResult),
    argumentsJson: JSON.stringify(toolCall.arguments, null, 2),
    resultJson: toolResultJson(toolResult),
    arrivedAt: toolCall.at,
  };
}

function toolRowLabel(
  toolName: ToolName,
  toolResult: (StoredEvent & { type: 'tool_result' }) | null,
): string {
  const isRefundFailed = toolName === 'issue_refund' && toolResult !== null && !toolResult.ok;
  if (isRefundFailed) {
    return REFUND_FAILED_LABEL;
  }
  return toolLabel(toolName);
}

// After an approval, the refund call keeps its usual label while the mock refund runs. A rejection
// arrives one event before the run ends, so it reads as a proposal in that moment too.
function isUnfinishedProposal(
  events: StoredEvent[],
  callId: string,
  toolResult: (StoredEvent & { type: 'tool_result' }) | null,
  state: RunUiState,
): boolean {
  const approvalRequest = findApprovalRequest(events, callId);
  if (toolResult !== null || approvalRequest === null) {
    return false;
  }
  if (isTerminalRunState(state)) {
    return true;
  }
  return !hasApprovedDecision(events, approvalRequest.approvalId);
}

function findApprovalRequest(
  events: StoredEvent[],
  callId: string,
): (StoredEvent & { type: 'approval_requested' }) | null {
  for (const event of events) {
    if (event.type === 'approval_requested' && event.callId === callId) {
      return event;
    }
  }
  return null;
}

function hasApprovedDecision(events: StoredEvent[], approvalId: string): boolean {
  return events.some(
    (event) =>
      event.type === 'approval_decided' &&
      event.approvalId === approvalId &&
      event.decision === 'approved',
  );
}

function buildProposalRow(
  toolCall: StoredEvent & { type: 'tool_call' },
  state: RunUiState,
): ToolRowView {
  return {
    callId: toolCall.callId,
    toolName: toolCall.toolName,
    label: REFUND_PROPOSED_LABEL,
    statusText: state === 'awaiting_approval' ? WAITING_FOR_DECISION_TEXT : NOT_COMPLETED_TEXT,
    durationText: null,
    failureText: null,
    argumentsJson: JSON.stringify(toolCall.arguments, null, 2),
    resultJson: null,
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
      return NOT_COMPLETED_TEXT;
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
