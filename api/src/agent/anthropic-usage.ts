import type Anthropic from '@anthropic-ai/sdk';
import type { ModelStep } from './model-provider.js';

// Only anthropic-provider.ts imports this file, so SDK types still go no further than the provider.

// Token counts the API has reported so far for one call. The stream reports input tokens when the
// reply starts and the output total near its end, so a call cut off part-way still has a count.
export type ReportedUsage = {
  hasReport: boolean;
  inputTokens: number;
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  outputTokens: number;
};

export function createReportedUsage(): ReportedUsage {
  return {
    hasReport: false,
    inputTokens: 0,
    cacheCreationInputTokens: 0,
    cacheReadInputTokens: 0,
    outputTokens: 0,
  };
}

export function trackStreamUsage(
  reportedUsage: ReportedUsage,
  event: Anthropic.MessageStreamEvent,
): void {
  if (event.type === 'message_start') {
    copyMessageUsage(reportedUsage, event.message.usage);
    return;
  }
  if (event.type === 'message_delta') {
    copyDeltaUsage(reportedUsage, event.usage);
  }
}

function copyMessageUsage(reportedUsage: ReportedUsage, usage: Anthropic.Usage): void {
  reportedUsage.hasReport = true;
  reportedUsage.inputTokens = usage.input_tokens;
  reportedUsage.cacheCreationInputTokens = usage.cache_creation_input_tokens ?? 0;
  reportedUsage.cacheReadInputTokens = usage.cache_read_input_tokens ?? 0;
  reportedUsage.outputTokens = usage.output_tokens;
}

// Counts in a delta are running totals for the whole reply, so they replace the earlier values. An
// input count can be missing or null in a delta, which means it did not change.
function copyDeltaUsage(reportedUsage: ReportedUsage, usage: Anthropic.MessageDeltaUsage): void {
  reportedUsage.hasReport = true;
  reportedUsage.outputTokens = usage.output_tokens;
  if (typeof usage.input_tokens === 'number') {
    reportedUsage.inputTokens = usage.input_tokens;
  }
  if (typeof usage.cache_creation_input_tokens === 'number') {
    reportedUsage.cacheCreationInputTokens = usage.cache_creation_input_tokens;
  }
  if (typeof usage.cache_read_input_tokens === 'number') {
    reportedUsage.cacheReadInputTokens = usage.cache_read_input_tokens;
  }
}

// Cache writes and cache reads are input the model processed, so they count as input tokens.
export function buildUsageStep(reportedUsage: ReportedUsage): ModelStep {
  const cachedInputTokens =
    reportedUsage.cacheCreationInputTokens + reportedUsage.cacheReadInputTokens;
  return {
    kind: 'usage',
    inputTokens: reportedUsage.inputTokens + cachedInputTokens,
    outputTokens: reportedUsage.outputTokens,
  };
}

// Builds the usage step from a finished reply's own usage.
export function buildMessageUsageStep(usage: Anthropic.Usage): ModelStep {
  const reportedUsage = createReportedUsage();
  copyMessageUsage(reportedUsage, usage);
  return buildUsageStep(reportedUsage);
}

// A reply cut off part-way has reported its input but not its real output total, which the API
// sends only near the end. The output cap is the most it could have produced, so the budget counts
// that rather than undercount.
export function buildCutOffUsageStep(
  reportedUsage: ReportedUsage,
  maxOutputTokens: number,
): ModelStep {
  const cachedInputTokens =
    reportedUsage.cacheCreationInputTokens + reportedUsage.cacheReadInputTokens;
  return {
    kind: 'usage',
    inputTokens: reportedUsage.inputTokens + cachedInputTokens,
    outputTokens: maxOutputTokens,
  };
}
