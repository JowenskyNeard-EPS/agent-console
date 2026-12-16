import { hasScenario, type StoredEvent } from '@console/shared';

export function appendStoredEvent(events: StoredEvent[], event: StoredEvent): StoredEvent[] {
  for (const existing of events) {
    if (existing.id === event.id) {
      return events;
    }
  }
  const next = events.slice();
  next.push(event);
  return next;
}

export function appendEventId(eventIds: number[], eventId: number): number[] {
  for (const existing of eventIds) {
    if (existing === eventId) {
      return eventIds;
    }
  }
  const next = eventIds.slice();
  next.push(eventId);
  return next;
}

export function readScenarioId(events: StoredEvent[]): string | null {
  for (const event of events) {
    if (event.type === 'run_started' && hasScenario(event.scenarioId)) {
      return event.scenarioId;
    }
  }
  return null;
}
