const TOOL_NOT_AVAILABLE_CAUSE = 'The refund tool is not available yet, so no refund was sent.';
const INCOMPLETE_TURN_CAUSE = 'The agent stopped before finishing its turn.';
const PROVIDER_ERROR_CAUSE = 'The model could not complete the run.';
const SERVER_RESTARTED_CAUSE = 'The server restarted before this run finished.';
const APPROVAL_EXPIRED_CAUSE = 'No decision was made in time, so no refund was sent.';
const REFUND_BLOCKED_CAUSE = 'The refund was blocked because no matching approval was found.';
const STEP_LIMIT_CAUSE = 'The agent reached its step limit, so the run stopped.';
const DAILY_BUDGET_CAUSE = "Today's model budget is used up. Try again tomorrow.";
const UNKNOWN_FAILURE_CAUSE = 'The run failed.';

export function failureCauseText(errorCode: string): string {
  if (errorCode === 'tool_not_available') {
    return TOOL_NOT_AVAILABLE_CAUSE;
  }
  if (errorCode === 'incomplete_turn') {
    return INCOMPLETE_TURN_CAUSE;
  }
  if (errorCode === 'provider_error') {
    return PROVIDER_ERROR_CAUSE;
  }
  if (errorCode === 'server_restarted') {
    return SERVER_RESTARTED_CAUSE;
  }
  if (errorCode === 'approval_expired') {
    return APPROVAL_EXPIRED_CAUSE;
  }
  if (errorCode === 'refund_blocked') {
    return REFUND_BLOCKED_CAUSE;
  }
  if (errorCode === 'step_limit_reached') {
    return STEP_LIMIT_CAUSE;
  }
  if (errorCode === 'daily_budget_exhausted') {
    return DAILY_BUDGET_CAUSE;
  }
  return UNKNOWN_FAILURE_CAUSE;
}
