import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freePort, NodeProcess } from '../support/app-process.js';
import { testEnvironment } from '../support/config.js';
import {
  addressOf,
  adminQuery,
  appConnectionCount,
  databaseUrl,
  startPostgres,
} from '../support/postgres.js';

const STARTED = 'Nest application successfully started';

describe('compiled process', () => {
  let container: StartedPostgreSqlContainer;

  beforeAll(async () => {
    container = await startPostgres();
  });
  afterAll(async () => {
    await container?.stop();
  });

  async function environment(
    overrides: Record<string, string> = {},
  ): Promise<Record<string, string>> {
    return testEnvironment(addressOf(container), {
      NODE_ENV: 'production',
      PORT: String(await freePort()),
      ...overrides,
    });
  }

  it.each(['SIGTERM', 'SIGINT'] as const)(
    'serves HTTP, then exits 0 on %s and releases its connections',
    async (signal) => {
      const env = await environment();
      const app = new NodeProcess(['dist/main.js'], env);
      try {
        await app.waitForOutput(STARTED);
        expect((await fetch(`http://127.0.0.1:${env.PORT}/`)).status).toBe(404);
        expect(await appConnectionCount(container)).toBeGreaterThan(0);
      } finally {
        app.signal(signal);
      }
      expect(await app.exitWithin(8000)).toBe(0);
      expect(await appConnectionCount(container)).toBe(0);
    },
  );

  it('exits 1 naming every missing field without starting', async () => {
    const app = new NodeProcess(['dist/main.js'], {});
    expect(await app.exitWithin(8000)).toBe(1);
    expect(app.output).toContain(
      'Invalid environment configuration: NODE_ENV, PORT, DATABASE_URL, DB_SSL_MODE',
    );
    expect(app.output).not.toMatch(/Starting Nest|successfully started/);
  });

  it('exits 1 on invalid values without printing them', async () => {
    const app = new NodeProcess(['dist/main.js'], {
      NODE_ENV: 'SENTINEL_MODE',
      PORT: 'SENTINEL_PORT',
      DATABASE_URL: 'postgresql://SENTINEL_USER:SENTINEL_PASS@SENTINEL_HOST/db?sslmode=disable',
      DB_SSL_MODE: 'SENTINEL_TLS',
    });
    expect(await app.exitWithin(8000)).toBe(1);
    expect(app.output).toContain('Invalid environment configuration');
    expect(app.output).not.toContain('SENTINEL');
  });

  it('exits 1 within the startup budget on invalid credentials, without a listener', async () => {
    const env = await environment({
      DATABASE_URL: databaseUrl(addressOf(container), {
        username: 'SENTINEL_USER',
        password: 'SENTINEL_PASS',
        database: 'SENTINEL_DB',
      }),
    });
    const app = new NodeProcess(['dist/main.js'], env);
    expect(await app.exitWithin(8000)).toBe(1);
    expect(app.output).toContain('Database connection failed (28P01)');
    expect(app.output).not.toMatch(/SENTINEL|successfully started/);
    await expect(fetch(`http://127.0.0.1:${env.PORT}/`)).rejects.toThrow();
  });

  it('exits 1 and releases the pool when the port is already in use', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '0.0.0.0', resolve));
    const { port } = blocker.address() as AddressInfo;
    try {
      const app = new NodeProcess(
        ['dist/main.js'],
        await environment({ PORT: String(port), DB_IDLE_TIMEOUT_MS: '600000' }),
      );
      expect(await app.exitWithin(8000)).toBe(1);
      expect(app.output).toContain('Application startup failed');
      expect(await appConnectionCount(container)).toBe(0);
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
  });

  it('accepts verified TLS only when the server certificate is trusted', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'qe-tls-'));
    const key = join(directory, 'server.key');
    const certificate = join(directory, 'server.crt');
    try {
      execFileSync(
        'openssl',
        // prettier-ignore
        ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
          '-addext', 'subjectAltName=DNS:localhost', '-keyout', key, '-out', certificate],
        { stdio: 'ignore' },
      );
      await container.copyContentToContainer([
        { content: readFileSync(key, 'utf8'), target: '/tmp/server.key' },
        { content: readFileSync(certificate, 'utf8'), target: '/tmp/server.crt' },
      ]);
      const install = await container.exec(
        [
          'sh',
          '-c',
          'install -o postgres -m 600 /tmp/server.key "$PGDATA/server.key" && install -o postgres -m 644 /tmp/server.crt "$PGDATA/server.crt"',
        ],
        { user: 'root' },
      );
      expect(install.exitCode).toBe(0);
      await adminQuery(container, 'ALTER SYSTEM SET ssl = on');
      await adminQuery(container, 'SELECT pg_reload_conf()');

      const { port } = addressOf(container);
      const tls = async (host: string): Promise<Record<string, string>> =>
        environment({ DATABASE_URL: databaseUrl({ host, port }), DB_SSL_MODE: 'verify-full' });

      const untrusted = new NodeProcess(['dist/main.js'], await tls('localhost'));
      expect(await untrusted.exitWithin(8000)).toBe(1);
      expect(untrusted.output).toContain(
        'Database connection failed (DEPTH_ZERO_SELF_SIGNED_CERT)',
      );

      const wrongHost = new NodeProcess(['dist/main.js'], {
        ...(await tls('127.0.0.1')),
        NODE_EXTRA_CA_CERTS: certificate,
      });
      expect(await wrongHost.exitWithin(8000)).toBe(1);
      expect(wrongHost.output).toContain(
        'Database connection failed (ERR_TLS_CERT_ALTNAME_INVALID)',
      );

      const trusted = new NodeProcess(['dist/main.js'], {
        ...(await tls('localhost')),
        NODE_EXTRA_CA_CERTS: certificate,
      });
      try {
        await trusted.waitForOutput(STARTED);
        expect(
          await adminQuery(
            container,
            `SELECT DISTINCT ssl FROM pg_stat_ssl JOIN pg_stat_activity USING (pid) WHERE application_name = 'question-engine'`,
          ),
        ).toEqual([{ ssl: true }]);
      } finally {
        trusted.signal('SIGTERM');
      }
      expect(await trusted.exitWithin(8000)).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
