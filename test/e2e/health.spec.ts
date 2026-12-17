import type { INestApplication } from '@nestjs/common';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApplication } from '../../src/app.js';
import { freePort } from '../support/app-process.js';
import { testConfig } from '../support/config.js';
import { control } from '../support/container-control.js';
import {
  addressOf,
  adminQuery,
  appConnectionCount,
  credentials,
  startPostgres,
} from '../support/postgres.js';
import { TcpProxy } from '../support/tcp-proxy.js';
import { elapsed, waitFor } from '../support/wait-for.js';

const UP = { status: 'ok', database: 'up' };
const DOWN = { status: 'error', database: 'down' };
const READY_TIMEOUT_MS = 500;
// Event-loop and HTTP overhead on a busy CI runner.
const TOLERANCE_MS = 700;

describe('health endpoints', () => {
  let container: StartedPostgreSqlContainer;
  let app: INestApplication;
  let url: string;
  const output: string[] = [];

  async function start(target: { host: string; port: number }): Promise<void> {
    app = await createApplication(
      testConfig(target, {
        DB_READY_TIMEOUT_MS: String(READY_TIMEOUT_MS),
        DB_CONNECT_TIMEOUT_MS: '1000',
        DB_QUERY_TIMEOUT_MS: '1000',
      }),
    );
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  }

  const live = () => request(url).get('/health/live');
  const ready = () => request(url).get('/health/ready');

  async function expectDown(): Promise<void> {
    const duration = await elapsed(async () => {
      const response = await ready();
      expect(response.status).toBe(503);
      expect(response.text).toBe(JSON.stringify(DOWN));
      expect(response.headers['cache-control']).toBe('no-store');
    });
    expect(duration).toBeLessThan(READY_TIMEOUT_MS + TOLERANCE_MS);
  }

  async function expectRecovery(): Promise<void> {
    await waitFor(async () => (await ready()).status === 200, 15_000, 'readiness to recover');
    await ready().expect(200, UP);
  }

  beforeAll(async () => {
    const capture = (chunk: unknown): boolean => {
      output.push(String(chunk));
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(capture);
    vi.spyOn(process.stderr, 'write').mockImplementation(capture);
    // A fixed host port survives the stop/start cycle; a random one is reassigned.
    container = await startPostgres(await freePort());
  });
  afterEach(async () => {
    await app?.close();
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await container?.stop();
  });

  it('returns the exact liveness and readiness contracts', async () => {
    await start(addressOf(container));
    const liveness = await live();
    expect([liveness.status, liveness.text]).toEqual([200, '{"status":"ok"}']);
    const readiness = await ready();
    expect([readiness.status, readiness.text]).toEqual([200, '{"status":"ok","database":"up"}']);
    for (const response of [liveness, readiness]) {
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.headers['cache-control']).toBe('no-store');
    }
  });

  it('does not touch the database for liveness', async () => {
    await start(addressOf(container));
    const lastQuery = async (): Promise<unknown> =>
      adminQuery(
        container,
        `SELECT pid, query_start FROM pg_stat_activity WHERE application_name = 'question-engine'`,
      );
    const before = await lastQuery();
    await live().expect(200);
    expect(await lastQuery()).toEqual(before);
  });

  it('reports a stopped database and recovers without restarting the application', async () => {
    await start(addressOf(container));
    const server = app.getHttpServer();
    await ready().expect(200, UP);
    await control(container, 'stop');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        await expectDown();
        await live().expect(200, { status: 'ok' });
      }
    } finally {
      await control(container, 'start');
    }
    await expectRecovery();
    expect(app.getHttpServer()).toBe(server);
    expect(server.listening).toBe(true);
  });

  it('bounds readiness and resource use while the database is frozen', async () => {
    await start(addressOf(container));
    await ready().expect(200, UP);
    await control(container, 'pause');
    try {
      for (let round = 0; round < 3; round++) {
        await Promise.all(Array.from({ length: 30 }, expectDown));
        await live().expect(200, { status: 'ok' });
      }
    } finally {
      await control(container, 'unpause');
    }
    await expectRecovery();
    await waitFor(
      async () => (await appConnectionCount(container)) <= 2,
      5000,
      'abandoned connections to close',
    );
  });

  it('replaces connections lost to a network partition', async () => {
    const proxy = new TcpProxy(addressOf(container));
    await start(await proxy.start());
    try {
      await ready().expect(200, UP);
      proxy.stallEstablished();
      await expectDown();
      await expectRecovery();
    } finally {
      await app.close();
      await proxy.stop();
    }
  });

  it('serves concurrent readiness requests from a single connection', async () => {
    await start(addressOf(container));
    const responses = await Promise.all(Array.from({ length: 100 }, () => ready()));
    expect(new Set(responses.map((response) => response.status))).toEqual(new Set([200]));
    expect(await appConnectionCount(container)).toBe(1);
  });

  it('never logs credentials or driver errors during the outages above', () => {
    const log = output.join('');
    expect(log).toContain('Nest application successfully started');
    expect(log).not.toContain(credentials.username);
    expect(log).not.toContain(credentials.password);
    expect(log).not.toMatch(/ECONNREFUSED|terminating connection|timeout/i);
  });
});
