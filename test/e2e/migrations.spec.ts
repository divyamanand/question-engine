import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrations } from '../../src/database/migrations/index.js';
import { NodeProcess } from '../support/app-process.js';
import { testEnvironment } from '../support/config.js';
import { addressOf, adminQuery, databaseUrl, startPostgres } from '../support/postgres.js';

const CLI = 'node_modules/typeorm/cli.js';
const DATA_SOURCE = 'dist/database/data-source.js';

describe('migration tooling', () => {
  let container: StartedPostgreSqlContainer;

  beforeAll(async () => {
    container = await startPostgres();
  });
  afterAll(async () => {
    await container?.stop();
  });

  async function migrate(
    command: string,
    dataSource = DATA_SOURCE,
    overrides: Record<string, string> = {},
    extra: string[] = [],
  ): Promise<{ code: unknown; output: string }> {
    const cli = new NodeProcess(
      [CLI, `migration:${command}`, '-d', dataSource, ...extra],
      testEnvironment(addressOf(container), overrides),
    );
    const code = await cli.exitWithin(15_000);
    return { code, output: cli.output };
  }

  async function tables(): Promise<string[]> {
    const rows = await adminQuery<{ tablename: string }>(
      container,
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    return rows.map((row) => row.tablename);
  }

  it('applies every migration once and leaves no difference from the entities', async () => {
    expect((await migrate('show')).code).toBe(0);
    expect((await migrate('run')).code).toBe(0);
    expect((await migrate('run')).output).toContain('No migrations are pending');
    const drift = await migrate('generate', DATA_SOURCE, {}, ['--check', 'drift']);
    expect(drift.code, drift.output).toBe(0);
  });

  it('reverts every migration', async () => {
    for (let count = migrations.length; count > 0; count--) {
      expect((await migrate('revert')).code).toBe(0);
    }
    expect(await tables()).toEqual(['migrations']);
  });

  it('applies and reverts a disposable test-only migration', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'qe-migration-'));
    const dataSource = join(directory, 'data-source.mjs');
    const moduleUrl = (path: string): string => pathToFileURL(resolve(path)).href;
    writeFileSync(
      dataSource,
      `import { DataSource } from ${JSON.stringify(moduleUrl('node_modules/typeorm/index.mjs'))};
import { createDataSourceOptions } from ${JSON.stringify(moduleUrl('dist/database/database.options.js'))};
import { parseDatabaseConfig } from ${JSON.stringify(moduleUrl('dist/config/database.js'))};
class Disposable1700000000000 {
  name = 'Disposable1700000000000';
  up(runner) { return runner.query('CREATE TABLE disposable_probe (id int)'); }
  down(runner) { return runner.query('DROP TABLE disposable_probe'); }
}
export default new DataSource({
  ...createDataSourceOptions(parseDatabaseConfig(process.env)),
  migrations: [Disposable1700000000000],
});
`,
    );
    try {
      expect((await migrate('run', dataSource)).code).toBe(0);
      expect(await tables()).toEqual(['disposable_probe', 'migrations']);
      expect((await migrate('revert', dataSource)).code).toBe(0);
      expect(await tables()).toEqual(['migrations']);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('fails without printing the password', async () => {
    const DATABASE_URL = databaseUrl(addressOf(container), { password: 'SENTINEL_PASSWORD' });
    const failed = await migrate('show', DATA_SOURCE, { DATABASE_URL });
    expect(failed.code).toBe(1);
    expect(failed.output).not.toContain('SENTINEL_PASSWORD');
    const invalid = await migrate('show', DATA_SOURCE, { DATABASE_URL: 'SENTINEL_URL' });
    expect(invalid.code).toBe(1);
    expect(invalid.output).toContain('Invalid environment configuration: DATABASE_URL');
    expect(invalid.output).not.toContain('SENTINEL_URL');
  });
});
