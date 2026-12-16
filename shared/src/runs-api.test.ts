import { describe, expect, it } from 'vitest';
import {
  ApiErrorSchema,
  StartRunRequestSchema,
  StartRunResponseSchema,
  StopRunResponseSchema,
} from './runs-api.js';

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

  it('limits scenarioId and retryOf to 100 characters', () => {
    const maxId = 'x'.repeat(100);
    const overLongId = 'x'.repeat(101);
    expect(StartRunRequestSchema.parse({ scenarioId: maxId })).toEqual({ scenarioId: maxId });
    expect(() => StartRunRequestSchema.parse({ scenarioId: overLongId })).toThrow();
    expect(() =>
      StartRunRequestSchema.parse({ scenarioId: 'duplicate_charge', retryOf: overLongId }),
    ).toThrow();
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

describe('StopRunResponseSchema', () => {
  it('accepts a run id and rejects an unknown field', () => {
    expect(StopRunResponseSchema.parse({ runId: 'run-1' })).toEqual({ runId: 'run-1' });
    expect(() => StopRunResponseSchema.parse({ runId: 'run-1', extra: true })).toThrow();
  });
});

describe('ApiErrorSchema', () => {
  it('accepts a known error code', () => {
    expect(ApiErrorSchema.parse({ error: 'demo_busy' })).toEqual({ error: 'demo_busy' });
    expect(ApiErrorSchema.parse({ error: 'internal_error' })).toEqual({ error: 'internal_error' });
    expect(ApiErrorSchema.parse({ error: 'not_found' })).toEqual({ error: 'not_found' });
  });

  it('rejects an unknown error code', () => {
    expect(() => ApiErrorSchema.parse({ error: 'nope' })).toThrow();
  });

  it('rejects an unknown field', () => {
    expect(() => ApiErrorSchema.parse({ error: 'invalid_request', detail: 'x' })).toThrow();
  });
});
