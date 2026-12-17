import { describe, expect, it } from 'vitest';
import { parseDatabaseConfig } from '../../src/config/database.js';
import { parseRuntimeConfig } from '../../src/config/runtime.js';

const valid = {
  NODE_ENV: 'development',
  PORT: '3000',
  DATABASE_URL: 'postgresql://user:secret@127.0.0.1:15432/question_engine',
  DB_SSL_MODE: 'disable',
} as const;

describe('database configuration contract', () => {
  it('parses the URL into discrete fields and applies documented defaults', () => {
    const config = parseDatabaseConfig(valid);
    expect(config).toEqual({
      host: '127.0.0.1',
      port: 15432,
      username: 'user',
      password: 'secret',
      database: 'question_engine',
      sslMode: 'disable',
      poolMax: 5,
      connectTimeoutMs: 3000,
      queryTimeoutMs: 2000,
      idleTimeoutMs: 30000,
      readyTimeoutMs: 1500,
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('decodes percent-encoded credentials and defaults the PostgreSQL port', () => {
    const DATABASE_URL = 'postgres://us%40er:p%40ss%2Fw%3Ard%25%23@db.example.com/my%20db';
    expect(
      parseDatabaseConfig({ ...valid, DATABASE_URL, DB_SSL_MODE: 'verify-full' }),
    ).toMatchObject({
      host: 'db.example.com',
      port: 5432,
      username: 'us@er',
      password: 'p@ss/w:rd%#',
      database: 'my db',
      sslMode: 'verify-full',
    });
  });

  it('unwraps an IPv6 host', () => {
    const DATABASE_URL = 'postgresql://u:p@[::1]:5432/db';
    expect(parseDatabaseConfig({ ...valid, DATABASE_URL }).host).toBe('::1');
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not a URL', 'SENTINEL'],
    ['wrong scheme', 'mysql://SENTINEL:p@host/db'],
    ['missing host', 'postgresql:///db'],
    ['missing database', 'postgresql://SENTINEL:p@host'],
    ['root-only database', 'postgresql://SENTINEL:p@host/'],
    ['nested database path', 'postgresql://SENTINEL:p@host/db/other'],
    ['missing user', 'postgresql://:SENTINEL@host/db'],
    ['missing password', 'postgresql://SENTINEL@host/db'],
    ['port zero', 'postgresql://SENTINEL:p@host:0/db'],
    ['port out of range', 'postgresql://SENTINEL:p@host:65536/db'],
    ['malformed percent encoding', 'postgresql://SENTINEL:%zz@host/db'],
    ['encoded NUL', 'postgresql://SENTINEL%00x:p@host/db'],
    ['encoded socket host', 'postgresql://SENTINEL:p@%2Fvar%2Frun/db'],
    ['surrounding whitespace', ' postgresql://SENTINEL:p@host/db'],
    ['fragment', 'postgresql://SENTINEL:p@host/db#x'],
    ['TLS parameter', 'postgresql://SENTINEL:p@host/db?sslmode=require'],
    ['TLS file parameter', 'postgresql://SENTINEL:p@host/db?sslrootcert=/etc/passwd'],
    ['host override parameter', 'postgresql://SENTINEL:p@host/db?host=evil'],
  ])('rejects DATABASE_URL: %s', (_name, DATABASE_URL) => {
    expect(() => parseDatabaseConfig({ ...valid, DATABASE_URL })).toThrow(
      /^Invalid environment configuration: DATABASE_URL$/,
    );
  });

  it.each([undefined, '', 'require', 'DISABLE', 'no-verify'])(
    'rejects DB_SSL_MODE %j',
    (DB_SSL_MODE) => {
      expect(() => parseDatabaseConfig({ ...valid, DB_SSL_MODE })).toThrow(
        /^Invalid environment configuration: DB_SSL_MODE$/,
      );
    },
  );

  const bounds = [
    ['DB_POOL_MAX', 'poolMax', 1, 20],
    ['DB_CONNECT_TIMEOUT_MS', 'connectTimeoutMs', 100, 30_000],
    ['DB_QUERY_TIMEOUT_MS', 'queryTimeoutMs', 100, 60_000],
    ['DB_IDLE_TIMEOUT_MS', 'idleTimeoutMs', 1_000, 600_000],
    ['DB_READY_TIMEOUT_MS', 'readyTimeoutMs', 100, 30_000],
  ] as const;

  it.each(bounds)('accepts only canonical integers in range for %s', (key, field, min, max) => {
    for (const value of [min, max]) {
      expect(parseDatabaseConfig({ ...valid, [key]: String(value) })[field]).toBe(value);
    }
    for (const value of ['', '0', '-1', '1.5', '1e3', '0x10', ' 5', '0500', 'abc']) {
      expect(() => parseDatabaseConfig({ ...valid, [key]: value }), value).toThrow(key);
    }
    for (const value of [min - 1, max + 1]) {
      expect(() => parseDatabaseConfig({ ...valid, [key]: String(value) })).toThrow(key);
    }
  });

  it.each(['localhost', '127.0.0.1', '[::1]', 'db', 'dpg-abc123-a'])(
    'allows plaintext in production for private host %s',
    (host) => {
      const DATABASE_URL = `postgresql://u:p@${host}:5432/db`;
      expect(parseDatabaseConfig({ ...valid, NODE_ENV: 'production', DATABASE_URL }).sslMode).toBe(
        'disable',
      );
    },
  );

  it.each(['db.example.com', '10.0.0.5', '[2001:db8::1]', '134744072', '0x08080808', 'db.'])(
    'rejects plaintext in production for %s',
    (host) => {
      const DATABASE_URL = `postgresql://u:p@${host}:5432/db`;
      const env = { ...valid, NODE_ENV: 'production', DATABASE_URL };
      expect(() => parseDatabaseConfig(env)).toThrow(
        /^Invalid environment configuration: DB_SSL_MODE$/,
      );
      expect(parseDatabaseConfig({ ...env, DB_SSL_MODE: 'verify-full' }).sslMode).toBe(
        'verify-full',
      );
    },
  );
});

describe('plaintext rule outside production', () => {
  const DATABASE_URL = 'postgresql://u:p@db.example.com/db';

  it.each([undefined, '', 'prod', 'PRODUCTION'])('fails closed for NODE_ENV %j', (NODE_ENV) => {
    expect(() => parseDatabaseConfig({ ...valid, NODE_ENV, DATABASE_URL })).toThrow('DB_SSL_MODE');
  });

  it.each(['development', 'test'])('permits a remote host for NODE_ENV %s', (NODE_ENV) => {
    expect(parseDatabaseConfig({ ...valid, NODE_ENV, DATABASE_URL }).sslMode).toBe('disable');
  });
});

describe('runtime configuration', () => {
  it('composes application and database configuration', () => {
    const config = parseRuntimeConfig(valid);
    expect(config).toEqual({
      nodeEnv: 'development',
      port: 3000,
      database: parseDatabaseConfig(valid),
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it.each([
    ['0de7268df9358e61d16386b4593de6435c2f9894', '0de7268df9358e61d16386b4593de6435c2f9894'],
    [undefined, undefined],
    ['bad\r\nvalue', undefined],
  ])('reads the deployed revision %j as %j', (RENDER_GIT_COMMIT, revision) => {
    expect(parseRuntimeConfig({ ...valid, RENDER_GIT_COMMIT }).revision).toBe(revision);
  });

  it('reports every invalid field once and never a value', () => {
    expect(() =>
      parseRuntimeConfig({
        NODE_ENV: 'SENTINEL_MODE',
        PORT: 'SENTINEL_PORT',
        DATABASE_URL: 'SENTINEL_URL',
        DB_SSL_MODE: 'SENTINEL_TLS',
        DB_POOL_MAX: 'SENTINEL_POOL',
      }),
    ).toThrow(
      /^Invalid environment configuration: NODE_ENV, PORT, DATABASE_URL, DB_SSL_MODE, DB_POOL_MAX$/,
    );
  });
});
