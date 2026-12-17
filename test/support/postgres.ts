import { readFileSync } from 'node:fs';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';

/** The Compose file is the single source of the pinned PostgreSQL image. */
const image = /^ *image: *(postgres:\S+)$/m.exec(readFileSync('docker-compose.yml', 'utf8'))?.[1];
if (!image) throw new Error('No PostgreSQL image found in docker-compose.yml');
export const POSTGRES_IMAGE = image;

export const credentials = {
  username: 'qe_test_user',
  password: 'p@ss/w:rd%#?sentinel',
  database: 'qe_test',
} as const;

export function startPostgres(hostPort?: number): Promise<StartedPostgreSqlContainer> {
  const container = new PostgreSqlContainer(POSTGRES_IMAGE)
    .withUsername(credentials.username)
    .withPassword(credentials.password)
    .withDatabase(credentials.database);
  return (
    hostPort ? container.withExposedPorts({ container: 5432, host: hostPort }) : container
  ).start();
}

export function databaseUrl(
  target: { host: string; port: number },
  overrides: Partial<Record<keyof typeof credentials, string>> = {},
): string {
  const { username, password, database } = { ...credentials, ...overrides };
  return `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${target.host}:${target.port}/${encodeURIComponent(database)}`;
}

export function addressOf(container: StartedPostgreSqlContainer): { host: string; port: number } {
  return { host: container.getHost(), port: container.getPort() };
}

/** Runs one query on a separate connection that is not part of the pool under test. */
export async function adminQuery<T extends object>(
  container: StartedPostgreSqlContainer,
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = new Client({
    ...addressOf(container),
    user: credentials.username,
    password: credentials.password,
    database: credentials.database,
  });
  await client.connect();
  try {
    return (await client.query<T>(text, values)).rows;
  } finally {
    await client.end();
  }
}

export async function appConnectionCount(container: StartedPostgreSqlContainer): Promise<number> {
  const rows = await adminQuery<{ count: number }>(
    container,
    `SELECT count(*)::int AS count FROM pg_stat_activity WHERE application_name = 'question-engine'`,
  );
  return rows[0]!.count;
}
