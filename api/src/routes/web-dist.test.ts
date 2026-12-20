import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ReadEventResult } from '@console/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createScriptedProvider } from '../agent/scripted-provider.js';
import { buildApp } from '../app.js';
import type { EventStore, RefundRecord } from '../events/event-store.js';

const INDEX_MARKER = 'console-index';
const ASSET_MARKER = 'console-asset';

describe('web dist', () => {
  let app: FastifyInstance | undefined;
  let directoryPath: string | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    if (directoryPath !== undefined) {
      await rm(directoryPath, { recursive: true, force: true });
      directoryPath = undefined;
    }
  });

  it('serves the index and assets and keeps unknown /api routes as JSON', async () => {
    directoryPath = await createDist();
    app = buildApp({
      logger: false,
      eventStore: createIdleEventStore(),
      modelProvider: createScriptedProvider(),
      webDistPath: directoryPath,
    });

    const index = await app.inject({ method: 'GET', url: '/' });
    expect(index.statusCode).toBe(200);
    expect(index.body).toContain(INDEX_MARKER);
    expect(index.headers['cache-control']).toBe('no-cache');

    const asset = await app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.body).toContain(ASSET_MARKER);
    expect(headerValue(asset.headers['cache-control'])).toContain('immutable');

    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ status: 'ok' });

    const missingApi = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(missingApi.statusCode).toBe(404);
    expect(missingApi.json()).toEqual({ error: 'not_found' });
    expect(missingApi.body).not.toContain(INDEX_MARKER);

    const missingPage = await app.inject({ method: 'GET', url: '/missing' });
    expect(missingPage.statusCode).toBe(404);
    expect(missingPage.json()).toEqual({ error: 'not_found' });
  });

  it('returns JSON not_found for GET / when no dist path is set', async () => {
    app = buildApp({
      logger: false,
      eventStore: createIdleEventStore(),
      modelProvider: createScriptedProvider(),
    });
    const response = await app.inject({ method: 'GET', url: '/' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });
});

async function createDist(): Promise<string> {
  const directoryPath = await mkdtemp(path.join(tmpdir(), 'agent-console-dist-'));
  await mkdir(path.join(directoryPath, 'assets'));
  await writeFile(
    path.join(directoryPath, 'index.html'),
    `<!doctype html><title>${INDEX_MARKER}</title>`,
  );
  await writeFile(path.join(directoryPath, 'assets', 'app.js'), `console.log("${ASSET_MARKER}");`);
  return directoryPath;
}

function headerValue(value: string | number | string[] | undefined): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (value === undefined) {
    return '';
  }
  return value.join(',');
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
