import { describe, expect, it } from 'vitest';
import { LIMIT_DEFAULTS, LimitsConfigError, readLimitsConfig } from './limits-config.js';
import { startServer } from './server.js';

const VARIABLE_NAMES = [
  'TRUST_PROXY_HOPS',
  'RATE_LIMIT_RUNS_PER_MINUTE',
  'RATE_LIMIT_RUNS_PER_HOUR',
  'MAX_ACTIVE_RUNS_PER_VISITOR',
  'MAX_OPEN_STREAMS_PER_VISITOR',
  'MAX_ACTIVE_RUNS',
  'MAX_OPEN_STREAMS',
  'APPROVAL_TIMEOUT_MS',
];

function readConfigError(env: NodeJS.ProcessEnv): LimitsConfigError {
  try {
    readLimitsConfig(env);
  } catch (error: unknown) {
    if (error instanceof LimitsConfigError) {
      return error;
    }
    throw error;
  }
  throw new Error('expected readLimitsConfig to throw');
}

describe('limits config', () => {
  it('uses the documented defaults when nothing is set or a value is blank', () => {
    expect(readLimitsConfig({})).toEqual({
      trustProxyHops: 0,
      runsPerMinute: 6,
      runsPerHour: 60,
      maxActiveRunsPerVisitor: 2,
      maxOpenStreamsPerVisitor: 4,
      maxActiveRuns: 5,
      maxOpenStreams: 20,
      approvalTimeoutMs: 600000,
    });
    expect(readLimitsConfig({ RATE_LIMIT_RUNS_PER_MINUTE: '  ' })).toEqual(LIMIT_DEFAULTS);
  });

  it('reads every setting', () => {
    expect(
      readLimitsConfig({
        TRUST_PROXY_HOPS: '1',
        RATE_LIMIT_RUNS_PER_MINUTE: '3',
        RATE_LIMIT_RUNS_PER_HOUR: '30',
        MAX_ACTIVE_RUNS_PER_VISITOR: '1',
        MAX_OPEN_STREAMS_PER_VISITOR: '2',
        MAX_ACTIVE_RUNS: '4',
        MAX_OPEN_STREAMS: '12',
        APPROVAL_TIMEOUT_MS: '120000',
      }),
    ).toEqual({
      trustProxyHops: 1,
      runsPerMinute: 3,
      runsPerHour: 30,
      maxActiveRunsPerVisitor: 1,
      maxOpenStreamsPerVisitor: 2,
      maxActiveRuns: 4,
      maxOpenStreams: 12,
      approvalTimeoutMs: 120000,
    });
  });

  it.each(
    VARIABLE_NAMES.flatMap((name) => ['-1', '2.5', 'lots', '99999999'].map((bad) => [name, bad])),
  )('rejects %s=%s with a message that names the variable', (name, badValue) => {
    const error = readConfigError({ [name]: badValue });
    expect(error.message).toContain(name);
    expect(error.message).not.toContain(badValue);
  });

  it.each([
    ['RATE_LIMIT_RUNS_PER_MINUTE', '0'],
    ['MAX_ACTIVE_RUNS_PER_VISITOR', '0'],
    ['MAX_OPEN_STREAMS', '0'],
    ['TRUST_PROXY_HOPS', '11'],
    ['APPROVAL_TIMEOUT_MS', '9999'],
    ['APPROVAL_TIMEOUT_MS', '3600001'],
  ])('rejects %s=%s as out of range', (name, badValue) => {
    expect(readConfigError({ [name]: badValue }).message).toContain(name);
  });

  it('accepts the edges of the approval timeout range', () => {
    expect(readLimitsConfig({ APPROVAL_TIMEOUT_MS: '10000' }).approvalTimeoutMs).toBe(10000);
    expect(readLimitsConfig({ APPROVAL_TIMEOUT_MS: '3600000' }).approvalTimeoutMs).toBe(3600000);
  });

  it('names every bad variable in one message', () => {
    const error = readConfigError({ TRUST_PROXY_HOPS: 'x', MAX_OPEN_STREAMS: '0' });
    expect(error.message).toContain('TRUST_PROXY_HOPS');
    expect(error.message).toContain('MAX_OPEN_STREAMS');
  });

  it('stops server startup on an invalid setting', async () => {
    await expect(
      startServer({ PORT: '0', DATABASE_PATH: ':memory:', MAX_ACTIVE_RUNS_PER_VISITOR: 'many' }),
    ).rejects.toThrow(/MAX_ACTIVE_RUNS_PER_VISITOR/);
  });
});
