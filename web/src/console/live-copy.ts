import type { LiveError } from './useLiveSession.js';

export const LIVE_BANNER = 'Live mode: runs you start call a real AI model. No real refunds.';
export const LIVE_HEADING = 'Live model';
export const LIVE_DISCLOSURE_SUMMARY = 'Live model (needs passcode)';
export const LIVE_CLOSED_TEXT = 'Live model: closed.';
export const LIVE_ENDED_ANNOUNCEMENT =
  'The live model closed on its own. Runs you start now use the scripted agent.';
export const LIVE_ENDED_TEXT =
  'Live model: closed on its own. Runs you start now use the scripted agent.';
export const LIVE_PASSCODE_LABEL = 'Live passcode';
export const LIVE_PASSCODE_HELP =
  'Opens the live model for this browser only. It closes on its own.';
export const LIVE_OPEN_LABEL = 'Open live model';
export const LIVE_CLOSE_LABEL = 'Close live model';
export const LIVE_OPEN_HELP = 'Runs you start now call a real AI model. Closing stops a live run.';

export function liveOpenText(secondsLeft: number): string {
  return `Live model: open in this browser. Closes in ${formatTimeLeft(secondsLeft)}.`;
}

// "14m 32s", or "45s" under a minute, matching the trace's time format.
export function formatTimeLeft(secondsLeft: number): string {
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  if (minutes === 0) {
    return `${seconds}s`;
  }
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

export function liveErrorText(error: Exclude<LiveError, null>): string {
  if (typeof error === 'object') {
    const unit = error.retryAfterSeconds === 1 ? 'second' : 'seconds';
    return `Too many tries. Try again in ${error.retryAfterSeconds} ${unit}.`;
  }
  switch (error) {
    case 'passcode_incorrect':
      return 'Not allowed: that passcode is not right.';
    case 'open_failed':
      return 'The live model could not be opened. Try again.';
    case 'close_failed':
      return 'The live model could not be closed. Try again.';
    default: {
      const unexpected: never = error;
      return unexpected;
    }
  }
}
