import { parseRuntimeConfig, type RuntimeConfig } from '../../src/config/runtime.js';
import { databaseUrl } from './postgres.js';

export function testEnvironment(
  target: { host: string; port: number },
  overrides: Record<string, string> = {},
): Record<string, string> {
  return {
    NODE_ENV: 'test',
    PORT: '3000',
    DATABASE_URL: databaseUrl(target),
    DB_SSL_MODE: 'disable',
    ...overrides,
  };
}

export function testConfig(
  target: { host: string; port: number },
  overrides: Record<string, string> = {},
): RuntimeConfig {
  return parseRuntimeConfig(testEnvironment(target, overrides));
}
