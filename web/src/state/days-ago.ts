import { MILLISECONDS_PER_DAY, SCENARIO_REFERENCE_DATE } from '@console/shared';

export function formatDaysAgo(chargedAt: string): string {
  const referenceMs = Date.parse(SCENARIO_REFERENCE_DATE);
  const chargedMs = Date.parse(chargedAt);
  const days = Math.round((referenceMs - chargedMs) / MILLISECONDS_PER_DAY);
  if (days === 1) {
    return '1 day ago';
  }
  return `${days} days ago`;
}
