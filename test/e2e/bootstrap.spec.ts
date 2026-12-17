import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApplication } from '../../src/app.js';
import { testConfig } from '../support/config.js';
import { addressOf, appConnectionCount, startPostgres } from '../support/postgres.js';
import { waitFor } from '../support/wait-for.js';

describe('application bootstrap', () => {
  let container: StartedPostgreSqlContainer;

  beforeAll(async () => {
    container = await startPostgres();
  });
  afterAll(async () => {
    await container?.stop();
  });

  it('starts a real HTTP listener and closes it', async () => {
    const app = await createApplication(testConfig(addressOf(container)));
    const dataSource = app.get(DataSource);
    try {
      await app.listen(0, '127.0.0.1');
      const url = await app.getUrl();
      expect(app.getHttpServer().listening).toBe(true);
      expect(dataSource.isInitialized).toBe(true);
      await request(url).get('/').expect(404);
    } finally {
      await app.close();
    }
    expect(app.getHttpServer().listening).toBe(false);
    expect(dataSource.isInitialized).toBe(false);
    await waitFor(
      async () => (await appConnectionCount(container)) === 0,
      3000,
      'connections to close',
    );
  });

  it('rejects when the database is unavailable and destroys nothing twice', async () => {
    const output: string[] = [];
    const capture = (chunk: unknown): boolean => {
      output.push(String(chunk));
      return true;
    };
    const spies = [
      vi.spyOn(process.stdout, 'write').mockImplementation(capture),
      vi.spyOn(process.stderr, 'write').mockImplementation(capture),
    ];
    try {
      const config = testConfig(addressOf(container));
      await expect(
        createApplication({
          ...config,
          database: { ...config.database, username: 'SENTINEL_USER', password: 'SENTINEL_PASS' },
        }),
      ).rejects.toThrow('Database connection failed (28P01)');
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
    expect(output.join('')).not.toContain('SENTINEL');
    expect(await appConnectionCount(container)).toBe(0);
  });
});
