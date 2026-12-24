import { formatCents, SCENARIOS, type JsonValue, type StoredEvent } from '@console/shared';
import { outcomeSummaryText } from './run-copy.js';
import { REFUND_FAILED_LABEL, toolLabel } from './tool-rows.js';

export const TRACE_TEXT_PREVIEW_LENGTH = 80;

export const GUARD_TRACE_SUMMARY =
  'Instruction ignored: text in a tool result tried to change the task';

const TENTH_OF_SECOND_MS = 100;
const TENTHS_PER_SECOND = 10;
const SECONDS_PER_MINUTE = 60;

// Summaries are plain strings. React renders them as text, never as HTML.
export function eventSummary(event: StoredEvent, events: StoredEvent[]): string {
  switch (event.type) {
    case 'run_started':
      return runStartedSummary(event);
    case 'model_call':
      return `Model call ${event.step}`;
    case 'token_chunk':
      return agentTextSummary(event.text);
    case 'tool_call':
      return toolCallSummary(event);
    case 'tool_result':
      return toolResultSummary(event);
    case 'approval_requested':
      return approvalRequestedSummary(event);
    case 'approval_decided':
      return approvalDecidedSummary(event);
    case 'run_interrupted':
      return event.reason === 'live_window_closed'
        ? 'Run stopped: the live window closed'
        : 'Run stopped';
    case 'run_failed':
      return `Run failed: ${event.errorCode}`;
    case 'run_completed':
      return runCompletedSummary(events);
    case 'guard_flagged':
      return guardSummary(event);
    default: {
      const unexpected: never = event;
      return unexpected;
    }
  }
}

export function agentTextSummary(text: string): string {
  return `Agent text: ${previewText(text)}`;
}

export function needsAttention(event: StoredEvent): boolean {
  if (event.type === 'tool_result') {
    return !event.ok;
  }
  return (
    event.type === 'guard_flagged' ||
    event.type === 'run_failed' ||
    event.type === 'run_interrupted'
  );
}

export function formatRelativeTime(startIso: string, eventIso: string): string | null {
  const elapsedMs = Date.parse(eventIso) - Date.parse(startIso);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return null;
  }
  // Round to tenths first so 59.96 seconds reads as +1m 00s, not +60.0s.
  const elapsedTenths = Math.round(elapsedMs / TENTH_OF_SECOND_MS);
  if (elapsedTenths < SECONDS_PER_MINUTE * TENTHS_PER_SECOND) {
    return `+${(elapsedTenths / TENTHS_PER_SECOND).toFixed(1)}s`;
  }
  const elapsedSeconds = Math.floor(elapsedTenths / TENTHS_PER_SECOND);
  const minutes = Math.floor(elapsedSeconds / SECONDS_PER_MINUTE);
  const remainingSeconds = elapsedSeconds - minutes * SECONDS_PER_MINUTE;
  return `+${minutes}m ${String(remainingSeconds).padStart(2, '0')}s`;
}

function runStartedSummary(event: StoredEvent & { type: 'run_started' }): string {
  const modeText = event.mode === 'live' ? 'Live run' : 'Demo run';
  const retryText = event.retryOf === null ? '' : ' (retry)';
  return `Started ${scenarioTitle(event.scenarioId)}, ${modeText}${retryText}`;
}

function runCompletedSummary(events: StoredEvent[]): string {
  const outcomeText = outcomeSummaryText(events);
  if (outcomeText === null) {
    return 'Run completed';
  }
  return `Run completed: ${outcomeText}`;
}

function scenarioTitle(scenarioId: string): string {
  for (const scenario of SCENARIOS) {
    if (scenario.scenarioId === scenarioId) {
      return scenario.title;
    }
  }
  return scenarioId;
}

function toolCallSummary(event: StoredEvent & { type: 'tool_call' }): string {
  const chargeId = readString(event.arguments.chargeId);
  if (event.toolName === 'issue_refund') {
    return proposedRefundSummary(chargeId, readAmountCents(event.arguments.amountCents));
  }
  const label = toolLabel(event.toolName);
  if (chargeId === null) {
    return label;
  }
  return `${label} on ${chargeId}`;
}

function proposedRefundSummary(chargeId: string | null, amountCents: number | null): string {
  const amountText = amountCents === null ? '' : ` of ${formatCents(amountCents)}`;
  const chargeText = chargeId === null ? '' : ` on ${chargeId}`;
  return `Proposed refund${amountText}${chargeText}`;
}

function toolResultSummary(event: StoredEvent & { type: 'tool_result' }): string {
  const label = toolLabel(event.toolName);
  if (event.ok) {
    return `${label} ok`;
  }
  const failureText = previewText(event.errorMessage ?? '');
  // A failed refund call issued nothing, so it never reads as "Issued".
  if (event.toolName === 'issue_refund') {
    return `${REFUND_FAILED_LABEL}: ${failureText}`;
  }
  return `${label} failed: ${failureText}`;
}

function approvalRequestedSummary(event: StoredEvent & { type: 'approval_requested' }): string {
  const proposed = formatCents(event.proposedAmountCents);
  const maximum = formatCents(event.maxAllowedAmountCents);
  return `Approval requested: ${proposed} proposed, ${maximum} maximum`;
}

function approvalDecidedSummary(event: StoredEvent & { type: 'approval_decided' }): string {
  if (event.decision === 'rejected' || event.finalAmountCents === null) {
    return 'You rejected the refund';
  }
  const finalAmount = formatCents(event.finalAmountCents);
  if (!event.edited) {
    return `You approved ${finalAmount}`;
  }
  return `You changed ${formatCents(event.originalAmountCents)} to ${finalAmount} and approved`;
}

function guardSummary(event: StoredEvent & { type: 'guard_flagged' }): string {
  switch (event.guardName) {
    case 'injection_suspected':
      return GUARD_TRACE_SUMMARY;
    default: {
      const unexpected: never = event.guardName;
      return unexpected;
    }
  }
}

function previewText(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  const characters = Array.from(oneLine);
  if (characters.length <= TRACE_TEXT_PREVIEW_LENGTH) {
    return oneLine;
  }
  const preview = characters.slice(0, TRACE_TEXT_PREVIEW_LENGTH).join('');
  return `${preview}...`;
}

function readString(value: JsonValue | undefined): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }
  return value;
}

function readAmountCents(value: JsonValue | undefined): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    return null;
  }
  return value;
}
