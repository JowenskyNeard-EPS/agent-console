import { HealthResponseSchema, type HealthResponse } from '@console/shared';
import Fastify, { type FastifyInstance } from 'fastify';

export interface BuildAppOptions {
  logger: boolean;
}

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger });

  app.register(
    (routes) => {
      routes.get('/health', () => {
        const body = { status: 'ok' } satisfies HealthResponse;
        return HealthResponseSchema.parse(body);
      });
    },
    { prefix: '/api' },
  );

  return app;
}
