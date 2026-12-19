import { isIPv6 } from 'node:net';
import { z } from 'zod';
import { EnvironmentConfigurationError } from './environment.js';

export type DatabaseConfig = Readonly<{
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  sslMode: 'disable' | 'verify-full';
  poolMax: number;
  connectTimeoutMs: number;
  queryTimeoutMs: number;
  idleTimeoutMs: number;
  readyTimeoutMs: number;
}>;

type ConnectionTarget = Pick<
  DatabaseConfig,
  'host' | 'port' | 'username' | 'password' | 'database'
>;

const boundedInteger = (min: number, max: number, initial: number) =>
  z
    .string()
    .regex(/^[1-9][0-9]{0,6}$/)
    .transform(Number)
    .pipe(z.number().min(min).max(max))
    .prefault(String(initial));

const databaseSchema = z.object({
  DATABASE_URL: z.string().transform((value, context) => {
    const target = parseConnectionUrl(value);
    if (target) return target;
    context.addIssue({ code: z.ZodIssueCode.custom });
    return z.NEVER;
  }),
  DB_SSL_MODE: z.enum(['disable', 'verify-full']),
  DB_POOL_MAX: boundedInteger(1, 20, 5),
  DB_CONNECT_TIMEOUT_MS: boundedInteger(100, 30_000, 3000),
  DB_QUERY_TIMEOUT_MS: boundedInteger(100, 60_000, 2000),
  DB_IDLE_TIMEOUT_MS: boundedInteger(1000, 600_000, 30_000),
  DB_READY_TIMEOUT_MS: boundedInteger(100, 30_000, 1500),
});

// Query parameters are rejected because pg lets them override host, credentials and TLS.
function parseConnectionUrl(value: string): ConnectionTarget | undefined {
  if (!/^postgres(ql)?:\/\/[^\s?#]+$/.test(value)) return undefined;
  try {
    const url = new URL(value);
    const target = {
      host: url.hostname.replace(/^\[(.+)\]$/, '$1'),
      port: url.port === '' ? 5432 : Number(url.port),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
    };
    const complete = target.host && target.username && target.password && target.database;
    const wellFormed =
      target.port > 0 &&
      !target.host.includes('%') &&
      !url.pathname.slice(1).includes('/') &&
      !/[\x00-\x1f\x7f]/.test(target.username + target.password + target.database);
    return complete && wellFormed ? target : undefined;
  } catch {
    return undefined;
  }
}

// Numeric forms such as 134744072 or 0x08080808 resolve to public addresses, hence the leading letter.
function isPrivateHost(host: string): boolean {
  if (isIPv6(host)) return host === '::1';
  return host === '127.0.0.1' || /^[a-z][a-z0-9_-]*$/i.test(host);
}

export function parseDatabaseConfig(
  env: Readonly<Record<string, string | undefined>>,
): DatabaseConfig {
  const result = databaseSchema.safeParse(env);
  if (!result.success) {
    const invalid = new Set(result.error.issues.map((issue) => issue.path[0]));
    throw new EnvironmentConfigurationError(
      Object.keys(databaseSchema.shape).filter((field) => invalid.has(field)),
    );
  }

  const { DATABASE_URL: target, DB_SSL_MODE: sslMode, ...limits } = result.data;
  const local = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
  if (!local && sslMode === 'disable' && !isPrivateHost(target.host)) {
    throw new EnvironmentConfigurationError(['DB_SSL_MODE']);
  }

  return Object.freeze({
    ...target,
    sslMode,
    poolMax: limits.DB_POOL_MAX,
    connectTimeoutMs: limits.DB_CONNECT_TIMEOUT_MS,
    queryTimeoutMs: limits.DB_QUERY_TIMEOUT_MS,
    idleTimeoutMs: limits.DB_IDLE_TIMEOUT_MS,
    readyTimeoutMs: limits.DB_READY_TIMEOUT_MS,
  });
}
