import { HealthResponseSchema, type HealthResponse, type ReadEventResult } from '@console/shared';
import { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createScriptedProvider } from './agent/scripted-provider.js';
import { buildApp } from './app.js';
import type { EventStore } from './events/event-store.js';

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

  it('returns 404 for an unknown route', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing' });

    expect(response.statusCode).toBe(404);
  });
});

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
    close(): Promise<void> {
      return Promise.resolve();
    },
  };
}
