import { findCharge, formatCents, getScenario, hasScenario } from '@console/shared';
import { formatDaysAgo } from '../state/days-ago.js';

export type ChargeFacts = {
  customerMessage: string;
  chargeLabel: string;
};

export function chargeFacts(scenarioId: string): ChargeFacts {
  if (!hasScenario(scenarioId)) {
    return { customerMessage: '', chargeLabel: '' };
  }
  const scenario = getScenario(scenarioId);
  const charge = findCharge(scenario.chargeId);
  if (charge === undefined) {
    return { customerMessage: scenario.customerMessage, chargeLabel: scenario.chargeId };
  }
  const chargeLabel = `${formatCents(charge.totalCents)}, ${formatDaysAgo(charge.chargedAt)}, ID ${charge.chargeId}`;
  return { customerMessage: charge.customerMessage, chargeLabel };
}
