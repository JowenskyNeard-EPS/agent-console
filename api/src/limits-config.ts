import { z } from 'zod';

export type LimitsConfig = {
  trustProxyHops: number;
  runsPerMinute: number;
  runsPerHour: number;
  maxActiveRunsPerVisitor: number;
  maxOpenStreamsPerVisitor: number;
  maxActiveRuns: number;
  maxOpenStreams: number;
  approvalTimeoutMs: number;
};

// The message names variables and allowed ranges only, never a value.
export class LimitsConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LimitsConfigError';
  }
}

type LimitSpec = {
  name: string;
  fallback: number;
  minimum: number;
  maximum: number;
};

const LARGEST_COUNT = 1_000_000;

export const LIMIT_DEFAULTS = {
  trustProxyHops: 0,
  runsPerMinute: 6,
  runsPerHour: 60,
  maxActiveRunsPerVisitor: 2,
  maxOpenStreamsPerVisitor: 4,
  maxActiveRuns: 5,
  maxOpenStreams: 20,
  // A pending approval holds an active-run slot, so an abandoned one must not hold it forever.
  approvalTimeoutMs: 10 * 60 * 1000,
} satisfies LimitsConfig;

const LIMIT_SPECS = {
  trustProxyHops: {
    name: 'TRUST_PROXY_HOPS',
    fallback: LIMIT_DEFAULTS.trustProxyHops,
    minimum: 0,
    maximum: 10,
  },
  runsPerMinute: countSpec('RATE_LIMIT_RUNS_PER_MINUTE', LIMIT_DEFAULTS.runsPerMinute),
  runsPerHour: countSpec('RATE_LIMIT_RUNS_PER_HOUR', LIMIT_DEFAULTS.runsPerHour),
  maxActiveRunsPerVisitor: countSpec(
    'MAX_ACTIVE_RUNS_PER_VISITOR',
    LIMIT_DEFAULTS.maxActiveRunsPerVisitor,
  ),
  maxOpenStreamsPerVisitor: countSpec(
    'MAX_OPEN_STREAMS_PER_VISITOR',
    LIMIT_DEFAULTS.maxOpenStreamsPerVisitor,
  ),
  maxActiveRuns: countSpec('MAX_ACTIVE_RUNS', LIMIT_DEFAULTS.maxActiveRuns),
  maxOpenStreams: countSpec('MAX_OPEN_STREAMS', LIMIT_DEFAULTS.maxOpenStreams),
  approvalTimeoutMs: {
    name: 'APPROVAL_TIMEOUT_MS',
    fallback: LIMIT_DEFAULTS.approvalTimeoutMs,
    minimum: 10_000,
    maximum: 3_600_000,
  },
} satisfies Record<keyof LimitsConfig, LimitSpec>;

export function readLimitsConfig(env: NodeJS.ProcessEnv): LimitsConfig {
  const problems: string[] = [];
  const readValue = (spec: LimitSpec): number => {
    const result = readLimit(env[spec.name], spec);
    if (!result.ok) {
      problems.push(result.problem);
      return spec.fallback;
    }
    return result.value;
  };
  const config: LimitsConfig = {
    trustProxyHops: readValue(LIMIT_SPECS.trustProxyHops),
    runsPerMinute: readValue(LIMIT_SPECS.runsPerMinute),
    runsPerHour: readValue(LIMIT_SPECS.runsPerHour),
    maxActiveRunsPerVisitor: readValue(LIMIT_SPECS.maxActiveRunsPerVisitor),
    maxOpenStreamsPerVisitor: readValue(LIMIT_SPECS.maxOpenStreamsPerVisitor),
    maxActiveRuns: readValue(LIMIT_SPECS.maxActiveRuns),
    maxOpenStreams: readValue(LIMIT_SPECS.maxOpenStreams),
    approvalTimeoutMs: readValue(LIMIT_SPECS.approvalTimeoutMs),
  };
  // Every bad value is reported at once, and startup stops instead of using a default.
  if (problems.length > 0) {
    throw new LimitsConfigError(`Invalid demo limit settings. ${problems.join(' ')}`);
  }
  return config;
}

function countSpec(name: string, fallback: number): LimitSpec {
  return { name, fallback, minimum: 1, maximum: LARGEST_COUNT };
}

type LimitReadResult = { ok: true; value: number } | { ok: false; problem: string };

// A missing or blank value means the default. Anything else must be a whole number in range.
function readLimit(rawValue: string | undefined, spec: LimitSpec): LimitReadResult {
  if (rawValue === undefined || rawValue.trim().length === 0) {
    return { ok: true, value: spec.fallback };
  }
  const schema = z.coerce.number().int().min(spec.minimum).max(spec.maximum);
  const parsed = schema.safeParse(rawValue.trim());
  if (!parsed.success) {
    return {
      ok: false,
      problem: `${spec.name} must be a whole number from ${spec.minimum} to ${spec.maximum}.`,
    };
  }
  return { ok: true, value: parsed.data };
}
