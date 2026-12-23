// Set once when this module loads, which is the page open. Replay and resume send events
// stored before that moment, so those rows stay still.
const PAGE_OPENED_AT_MS = Date.now();

export function shouldAnimateArrival(hasPainted: boolean, arrivedAt: string | null): boolean {
  if (!hasPainted || arrivedAt === null) {
    return false;
  }
  const arrivedAtMs = Date.parse(arrivedAt);
  if (!Number.isFinite(arrivedAtMs)) {
    return false;
  }
  return arrivedAtMs >= PAGE_OPENED_AT_MS;
}
