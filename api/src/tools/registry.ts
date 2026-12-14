import type { ToolName } from '@console/shared';
import { checkRefundPolicyTool } from './check-refund-policy.js';
import { lookupChargeTool } from './lookup-charge.js';
import type { AgentTool } from './tool.js';

const tools: readonly AgentTool[] = [lookupChargeTool, checkRefundPolicyTool];

export function getTool(toolName: ToolName): AgentTool | undefined {
  for (const tool of tools) {
    if (tool.toolName === toolName) {
      return tool;
    }
  }
  return undefined;
}
