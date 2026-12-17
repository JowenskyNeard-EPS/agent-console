import type { EventStore } from '../events/event-store.js';

export const SERVER_RESTARTED_ERROR_CODE = 'server_restarted';
export const SERVER_RESTARTED_MESSAGE = 'The server restarted before this run finished.';

const APPEND_FAILED_MESSAGE = 'Could not close an open run after restart.';

export async function closeOpenRunsAfterRestart(eventStore: EventStore): Promise<void> {
  const openRunIds = await eventStore.listOpenRunIds();
  for (const runId of openRunIds) {
    await appendRestartFailure(eventStore, runId);
  }
}

async function appendRestartFailure(eventStore: EventStore, runId: string): Promise<void> {
  try {
    await eventStore.appendEvent(runId, {
      type: 'run_failed',
      errorCode: SERVER_RESTARTED_ERROR_CODE,
      message: SERVER_RESTARTED_MESSAGE,
    });
  } catch {
    // The exception stays off the log and out of the event list.
    console.error(runId, APPEND_FAILED_MESSAGE);
  }
}
