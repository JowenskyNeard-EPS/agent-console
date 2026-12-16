import { describe, expect, it } from 'vitest';
import { ApiErrorSchema, StartRunRequestSchema, StartRunResponseSchema } from './runs-api.js';

describe('StartRunRequestSchema', () => {
  it('accepts a scenario id without retryOf', () => {
    expect(StartRunRequestSchema.parse({ scenarioId: 'duplicate_charge' })).toEqual({
      scenarioId: 'duplicate_charge',
    });
  });

  it('accepts a null retryOf', () => {
    expect(StartRunRequestSchema.parse({ scenarioId: 'duplicate_charge', retryOf: null })).toEqual({
      scenarioId: 'duplicate_charge',
      retryOf: null,
    });
  });

  it('rejects an unknown field', () => {
    const body = { scenarioId: 'duplicate_charge', mode: 'live' };
    expect(() => StartRunRequestSchema.parse(body)).toThrow();
  });
});

describe('StartRunResponseSchema', () => {
  it('accepts a run id', () => {
    expect(StartRunResponseSchema.parse({ runId: 'run-1' })).toEqual({ runId: 'run-1' });
  });

  it('rejects an unknown field', () => {
    expect(() => StartRunResponseSchema.parse({ runId: 'run-1', extra: true })).toThrow();
  });
});

describe('ApiErrorSchema', () => {
  it('accepts a known error code', () => {
    expect(ApiErrorSchema.parse({ error: 'demo_busy' })).toEqual({ error: 'demo_busy' });
  });

  it('rejects an unknown error code', () => {
    expect(() => ApiErrorSchema.parse({ error: 'nope' })).toThrow();
  });

  it('rejects an unknown field', () => {
    expect(() => ApiErrorSchema.parse({ error: 'invalid_request', detail: 'x' })).toThrow();
  });
});
