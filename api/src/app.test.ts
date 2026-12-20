import { HealthResponseSchema, type HealthResponse, type ReadEventResult } from '@console/shared';
import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createScriptedProvider } from './agent/scripted-provider.js';
import { ROUTE_PARAM_LIMIT, buildApp } from './app.js';
import type { EventStore, RefundRecord } from './events/event-store.js';

const SECRET_STORE_ERROR = 'secret path /var/db.sqlite';

describe('api', () => {
  let app: FastifyInstance;

  beforeEach(() => {
    app = buildApp({
      logger: false,
      eventStore: createIdleEventStore(),
      modelProvider: createScriptedProvider(),
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/health returns 200 and a shared health body', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(200);
    const payload: unknown = response.json();
    const body: HealthResponse = HealthResponseSchema.parse(payload);
    expect(body.status).toBe('ok');
  });

  it('returns not_found for an unknown route', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('returns invalid_request for malformed JSON', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
  });

  it('rejects an over-long run id', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/runs/${'r'.repeat(101)}/stop`,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
  });

  it('returns invalid_request when a route param exceeds the router limit', async () => {
    const response = await app.inject({
      method: 'POST',
      url: `/api/runs/${'r'.repeat(ROUTE_PARAM_LIMIT + 1)}/stop`,
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
    expect(response.body).not.toContain('FST_ERR');
  });

  it('rejects an unknown events query field', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/runs/run-1/events?after=0&extra=1',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_request' });
  });
});

describe('store failures stay off the client', () => {
  it('returns internal_error and logs the original error', async () => {
    const lines: string[] = [];
    const app = buildApp({
      logger: {
        level: 'error',
        stream: {
          write(message: string): void {
            lines.push(message);
          },
        },
      },
      eventStore: createSecretThrowingStore(),
      modelProvider: createScriptedProvider(),
    });
    try {
      const eventsResponse = await app.inject({ method: 'GET', url: '/api/runs/run-1/events' });
      const stopResponse = await app.inject({ method: 'POST', url: '/api/runs/run-1/stop' });
      const retryResponse = await app.inject({
        method: 'POST',
        url: '/api/runs',
        payload: { scenarioId: 'duplicate_charge', retryOf: 'run-1' },
      });
      expectInternalError(eventsResponse);
      expectInternalError(stopResponse);
      expectInternalError(retryResponse);
      const loggedErrors = lines.filter((line) => line.includes(SECRET_STORE_ERROR));
      expect(loggedErrors.length).toBeGreaterThanOrEqual(3);
    } finally {
      await app.close();
    }
  });
});

function expectInternalError(response: { statusCode: number; body: string }): void {
  expect(response.statusCode).toBe(500);
  expect(response.body).not.toContain('secret');
  expect(JSON.parse(response.body)).toEqual({ error: 'internal_error' });
}

function createSecretThrowingStore(): EventStore {
  const failure = (): Promise<never> => Promise.reject(new Error(SECRET_STORE_ERROR));
  return {
    appendEvent: failure,
    readEvents: failure,
    runExists: failure,
    countRuns: failure,
    listOpenRunIds: failure,
    recordRefund: failure,
    close(): Promise<void> {
      return Promise.resolve();
    },
  };
}

function createIdleEventStore(): EventStore {
  return {
    appendEvent(): Promise<never> {
      return Promise.reject(new Error('unused'));
    },
    readEvents(): Promise<ReadEventResult[]> {
      return Promise.resolve([]);
    },
    runExists(): Promise<boolean> {
      return Promise.resolve(false);
    },
    countRuns(): Promise<number> {
      return Promise.resolve(0);
    },
    listOpenRunIds(): Promise<string[]> {
      return Promise.resolve([]);
    },
    recordRefund(): Promise<RefundRecord> {
      return Promise.reject(new Error('recordRefund is not used in this test'));
    },
    close(): Promise<void> {
      return Promise.resolve();
    },
  };
}
