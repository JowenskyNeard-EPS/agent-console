import { join, resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

const ASSET_MAX_AGE = '365d';

export function registerWebDist(app: FastifyInstance, webDistPath: string): void {
  const distPath = resolve(webDistPath);
  app.register(fastifyStatic, {
    root: join(distPath, 'assets'),
    prefix: '/assets/',
    index: false,
    cacheControl: true,
    immutable: true,
    maxAge: ASSET_MAX_AGE,
  });
  app.get('/', (_request, reply) => {
    return reply
      .header('Cache-Control', 'no-cache')
      .sendFile('index.html', distPath, { cacheControl: false });
  });
}
