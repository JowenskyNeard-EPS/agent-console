import { LookupChargeArgumentsSchema, findCharge } from '@console/shared';
import {
  invalidArguments,
  toJsonValue,
  type AgentTool,
  type ToolContext,
  type ToolResult,
} from './tool.js';

export const SIMULATED_BILLING_TIMEOUT_CHARGE_ID = 'ch_3000';

const BILLING_TIMEOUT_MESSAGE = 'Billing system timed out (simulated)';

export const lookupChargeTool: AgentTool = {
  toolName: 'lookup_charge',
  execute(toolArguments: unknown, context: ToolContext): ToolResult {
    const parsed = LookupChargeArgumentsSchema.safeParse(toolArguments);
    if (!parsed.success) {
      return invalidArguments(parsed.error);
    }
    if (parsed.data.chargeId !== context.chargeId) {
      return { ok: false, errorMessage: 'Charge not found' };
    }
    if (parsed.data.chargeId === SIMULATED_BILLING_TIMEOUT_CHARGE_ID) {
      return { ok: false, errorMessage: BILLING_TIMEOUT_MESSAGE };
    }
    const charge = findCharge(parsed.data.chargeId);
    if (charge === undefined) {
      return { ok: false, errorMessage: 'Charge not found' };
    }
    return { ok: true, output: toJsonValue(charge) };
  },
};
