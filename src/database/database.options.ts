import { Logger } from '@nestjs/common';
import type { Client } from 'pg';
import type { DataSourceOptions } from 'typeorm';
import type { DatabaseConfig } from '../config/database.js';
import { migrations } from './migrations/index.js';

// Lets the server's own cancellation arrive first, which leaves the connection reusable.
const CLIENT_TIMEOUT_GRACE_MS = 500;

/** The only place connection options are built; shared by the application and the migration CLI. */
export function createDataSourceOptions(config: DatabaseConfig) {
  return {
    type: 'postgres',
    host: config.host,
    port: config.port,
    username: config.username,
    password: config.password,
    database: config.database,
    ssl: config.sslMode === 'verify-full' ? { rejectUnauthorized: true } : false,
    applicationName: 'question-engine',
    poolSize: config.poolMax,
    connectTimeoutMS: config.connectTimeoutMs,
    extra: {
      idleTimeoutMillis: config.idleTimeoutMs,
      statement_timeout: config.queryTimeoutMs,
      query_timeout: config.queryTimeoutMs + CLIENT_TIMEOUT_GRACE_MS,
      keepAlive: true,
      // Between checkout and TypeORM attaching its listener a client has none, and an
      // 'error' event in that gap would terminate the process.
      onConnect: (client: Client) => void client.on('error', () => undefined),
    },
    // The default handler prints the raw driver error.
    poolErrorHandler: () => Logger.warn('An idle database connection was lost', 'Database'),
    logging: false,
    entities: [],
    migrations,
    // Use PostgreSQL's built-in gen_random_uuid(); the application role may not create extensions.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    synchronize: false,
    dropSchema: false,
    migrationsRun: false,
  } satisfies DataSourceOptions;
}
