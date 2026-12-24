import type { StoredEvent } from '@console/shared';
import type { EventStore } from '../events/event-store.js';

export const NO_LOOKUP_MESSAGE =
  'Refund not proposed: the charge has not been looked up successfully in this run.';

// A refund may only be proposed for a charge the agent has read. The evidence is a stored
// lookup_charge call for this charge whose stored result is ok. Model text never counts.
export function hasSuccessfulChargeLookup(events: StoredEvent[], chargeId: string): boolean {
  const lookupCallIds = new Set<string>();
  for (const event of events) {
    if (isLookupCallForCharge(event, chargeId)) {
      lookupCallIds.add(event.callId);
    }
    if (isOkLookupResult(event) && lookupCallIds.has(event.callId)) {
      return true;
    }
  }
  return false;
}

export async function readSuccessfulChargeLookup(
  eventStore: EventStore,
  runId: string,
  chargeId: string,
): Promise<boolean> {
  const results = await eventStore.readEvents(runId, 0);
  const events: StoredEvent[] = [];
  for (const result of results) {
    if (result.kind === 'event') {
      events.push(result.event);
    }
  }
  return hasSuccessfulChargeLookup(events, chargeId);
}

function isLookupCallForCharge(
  event: StoredEvent,
  chargeId: string,
): event is StoredEvent & { type: 'tool_call' } {
  return (
    event.type === 'tool_call' &&
    event.toolName === 'lookup_charge' &&
    event.arguments['chargeId'] === chargeId
  );
}

function isOkLookupResult(event: StoredEvent): event is StoredEvent & { type: 'tool_result' } {
  return event.type === 'tool_result' && event.toolName === 'lookup_charge' && event.ok;
}
