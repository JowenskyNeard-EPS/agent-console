import { checkRefundPolicy, findCharge, type Charge } from '@console/shared';
import { z } from 'zod';
import {
  invalidArguments,
  toJsonValue,
  type AgentTool,
  type ToolContext,
  type ToolResult,
} from './tool.js';

const checkRefundPolicyArgumentsSchema = z.strictObject({
  chargeId: z.string(),
});

export const checkRefundPolicyTool: AgentTool = {
  toolName: 'check_refund_policy',
  execute(toolArguments: unknown, context: ToolContext): ToolResult {
    const parsed = checkRefundPolicyArgumentsSchema.safeParse(toolArguments);
    if (!parsed.success) {
      return invalidArguments(parsed.error);
    }
    if (parsed.data.chargeId !== context.chargeId) {
      return { ok: false, errorMessage: 'Charge not found' };
    }
    const charge = findCharge(parsed.data.chargeId);
    if (charge === undefined) {
      return { ok: false, errorMessage: 'Charge not found' };
    }
    return refundPolicyResult(charge, context.now);
  },
};

function refundPolicyResult(charge: Charge, now: string): ToolResult {
  try {
    const decision = checkRefundPolicy({
      totalCents: charge.totalCents,
      refundedCents: charge.refundedCents,
      chargedAt: charge.chargedAt,
      now,
    });
    return { ok: true, output: toJsonValue({ chargeId: charge.chargeId, ...decision }) };
  } catch {
    return { ok: false, errorMessage: 'Charge data is invalid' };
  }
}
