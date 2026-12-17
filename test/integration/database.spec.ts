import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  connectDataSource,
  disconnectDataSource,
  pingDatabase,
} from '../../src/database/connection.js';
import { createDataSourceOptions } from '../../src/database/database.options.js';
import { testConfig } from '../support/config.js';
import {
  addressOf,
  adminQuery,
  appConnectionCount,
  credentials,
  databaseUrl,
  startPostgres,
} from '../support/postgres.js';
import { fatalError, READY_FOR_QUERY, TcpProxy } from '../support/tcp-proxy.js';
import { elapsed, waitFor } from '../support/wait-for.js';

describe('PostgreSQL connectivity', () => {
  let container: StartedPostgreSqlContainer;
  const cleanups: (() => Promise<unknown>)[] = [];

  beforeAll(async () => {
    container = await startPostgres();
  });
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });
  afterAll(async () => {
    await container?.stop();
  });

  function dataSource(
    target = addressOf(container),
    overrides: Record<string, string> = {},
  ): DataSource {
    const source = new DataSource(createDataSourceOptions(testConfig(target, overrides).database));
    cleanups.push(() => disconnectDataSource(source));
    return source;
  }

  async function proxy(): Promise<{ proxy: TcpProxy; target: { host: string; port: number } }> {
    const instance = new TcpProxy(addressOf(container));
    const target = await instance.start();
    cleanups.push(() => instance.stop());
    return { proxy: instance, target };
  }

  it('answers a real query on PostgreSQL 18 without changing the schema', async () => {
    const source = dataSource();
    await connectDataSource(source);
    expect(await source.query('SELECT 1 AS value')).toEqual([{ value: 1 }]);
    expect((await source.query('SHOW server_version'))[0].server_version).toMatch(/^18\./);
    expect(
      await source.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`),
    ).toEqual([]);
    expect(source.options).toMatchObject({
      synchronize: false,
      dropSchema: false,
      migrationsRun: false,
      installExtensions: false,
    });
  });

  it.each([
    ['wrong password', { password: 'SENTINEL_PASSWORD' }, '28P01'],
    ['unknown user', { username: 'SENTINEL_USER' }, '28P01'],
    ['unknown database', { database: 'SENTINEL_DB' }, '3D000'],
  ])('rejects %s quickly with a sanitized error', async (_name, override, code) => {
    const source = dataSource(undefined, {
      DATABASE_URL: databaseUrl(addressOf(container), override),
    });
    let failure: unknown;
    const duration = await elapsed(async () => {
      failure = await connectDataSource(source).catch((error: unknown) => error);
    });
    expect(failure).toMatchObject({
      name: 'DatabaseConnectionError',
      message: `Database connection failed (${code})`,
    });
    expect((failure as Error).cause).toBeUndefined();
    expect(`${(failure as Error).stack}`).not.toContain('SENTINEL');
    expect(duration).toBeLessThan(3000);
    expect(source.isInitialized).toBe(false);
  });

  it('rejects a refused connection without exposing the address', async () => {
    const { proxy: closed, target } = await proxy();
    await closed.stop();
    cleanups.pop();
    await expect(connectDataSource(dataSource(target))).rejects.toThrow(
      /^Database connection failed \(ECONNREFUSED\)$/,
    );
  });

  it('bounds startup against an endpoint that accepts but never answers', async () => {
    const { proxy: silent, target } = await proxy();
    silent.stallNewConnections = true;
    const source = dataSource(target, { DB_CONNECT_TIMEOUT_MS: '400' });
    const duration = await elapsed(() =>
      expect(connectDataSource(source)).rejects.toThrow(/^Database connection failed \(TIMEOUT\)$/),
    );
    expect(duration).toBeGreaterThan(300);
    expect(duration).toBeLessThan(1500);
  });

  it('releases the pool when initialization fails after the first connection', async () => {
    const { proxy: flaky, target } = await proxy();
    flaky.stallAfter = READY_FOR_QUERY;
    const source = dataSource(target, { DB_QUERY_TIMEOUT_MS: '200' });
    await expect(connectDataSource(source)).rejects.toThrow('Database connection failed');
    await waitFor(() => flaky.clients.size === 0, 1000, 'sockets to close');
  });

  it('refuses a server that cannot provide verified TLS', async () => {
    const source = dataSource(undefined, { DB_SSL_MODE: 'verify-full' });
    await expect(connectDataSource(source)).rejects.toThrow(/^Database connection failed \(/);
    expect(await appConnectionCount(container)).toBe(0);
  });

  it('bounds the pool size and the wait for a free connection', async () => {
    const source = dataSource(undefined, { DB_POOL_MAX: '2', DB_CONNECT_TIMEOUT_MS: '400' });
    await connectDataSource(source);
    const busy = [source.query('SELECT pg_sleep(1)'), source.query('SELECT pg_sleep(1)')];
    const duration = await elapsed(() =>
      expect(source.query('SELECT 1')).rejects.toThrow('timeout exceeded'),
    );
    expect(duration).toBeLessThan(900);
    expect(await appConnectionCount(container)).toBe(2);
    await Promise.all(busy);
  });

  it('cancels a slow query on the server and keeps the connection usable', async () => {
    const source = dataSource(undefined, { DB_POOL_MAX: '1', DB_QUERY_TIMEOUT_MS: '300' });
    await connectDataSource(source);
    const duration = await elapsed(() =>
      expect(source.query('SELECT pg_sleep(10)')).rejects.toMatchObject({ code: '57014' }),
    );
    expect(duration).toBeLessThan(1000);
    expect(await source.query('SELECT 1 AS value')).toEqual([{ value: 1 }]);
    expect(
      await adminQuery(
        container,
        `SELECT pid FROM pg_stat_activity WHERE state = 'active' AND query LIKE '%pg_sleep(10)%' AND pid <> pg_backend_pid()`,
      ),
    ).toEqual([]);
  });

  it('times out on the client when the server cannot respond at all', async () => {
    const { proxy: partition, target } = await proxy();
    const source = dataSource(target, { DB_QUERY_TIMEOUT_MS: '300' });
    await connectDataSource(source);
    partition.stallEstablished();
    const duration = await elapsed(() =>
      expect(source.query('SELECT 1')).rejects.toThrow('Query read timeout'),
    );
    expect(duration).toBeLessThan(1500);
  });

  it('survives termination of idle pooled connections', async () => {
    const source = dataSource();
    await connectDataSource(source);
    await adminQuery(
      container,
      `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'question-engine'`,
    );
    await waitFor(
      async () => (await appConnectionCount(container)) === 0,
      3000,
      'terminated connections',
    );
    expect(await source.query('SELECT 1 AS value')).toEqual([{ value: 1 }]);
  });

  it('survives a session that is terminated as soon as it becomes ready', async () => {
    const { proxy: terminating, target } = await proxy();
    const source = dataSource(target, { DB_POOL_MAX: '2' });
    await connectDataSource(source);
    const busy = source.query('SELECT pg_sleep(0.5)');
    terminating.appendToReady = fatalError();
    await expect(pingDatabase(source)).rejects.toThrow();
    terminating.appendToReady = undefined;
    await busy;
    await pingDatabase(source);
  });

  it('closes every connection on disconnect and tolerates a repeated call', async () => {
    const source = dataSource();
    await connectDataSource(source);
    expect(await appConnectionCount(container)).toBeGreaterThan(0);
    await disconnectDataSource(source);
    expect(source.isInitialized).toBe(false);
    await waitFor(
      async () => (await appConnectionCount(container)) === 0,
      3000,
      'connections to close',
    );
    await disconnectDataSource(source);
  });

  it('bounds disconnect when the server has stopped responding', async () => {
    const { proxy: partition, target } = await proxy();
    const source = dataSource(target);
    await connectDataSource(source);
    partition.stallEstablished();
    expect(await elapsed(() => disconnectDataSource(source, 300))).toBeLessThan(1000);
  });

  it('uses the configured test credentials, including reserved URL characters', async () => {
    const source = dataSource();
    await connectDataSource(source);
    expect((await source.query('SELECT current_user AS name'))[0].name).toBe(credentials.username);
  });
});
