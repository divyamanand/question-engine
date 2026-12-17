import { Logger } from '@nestjs/common';
import type { Client } from 'pg';
import type { DataSource } from 'typeorm';

const DISCONNECT_TIMEOUT_MS = 5000;

/** Carries only a fixed code: driver errors contain user names, hosts and database names. */
export class DatabaseConnectionError extends Error {
  constructor(code: string) {
    super(`Database connection failed (${code})`);
    this.name = 'DatabaseConnectionError';
  }
}

function classify(error: unknown): string {
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && /^[A-Z0-9_]{5,40}$/.test(code)) return code;
  return /timeout/i.test(String(message)) ? 'TIMEOUT' : 'UNCLASSIFIED';
}

export async function connectDataSource(dataSource: DataSource): Promise<void> {
  try {
    await dataSource.initialize();
  } catch (error) {
    // TypeORM leaves the pool open if its own version query fails after connecting.
    // Without a pool this rejects, which is fine: there is nothing to release.
    await dataSource.driver.disconnect().catch(() => undefined);
    throw new DatabaseConnectionError(classify(error));
  }
}

/** Waits for the pool to drain, but not forever: an unresponsive server never acknowledges the close. */
export async function disconnectDataSource(
  dataSource: DataSource,
  timeoutMs = DISCONNECT_TIMEOUT_MS,
): Promise<void> {
  if (!dataSource.isInitialized) return;
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });
  const closed = dataSource.destroy().then(
    () => 'closed' as const,
    () => 'failed' as const,
  );
  const outcome = await Promise.race([closed, deadline]);
  clearTimeout(timer);
  if (outcome !== 'closed') Logger.warn(`Database disconnect ${outcome}`, 'Database');
}

/**
 * Runs a real query and discards the connection if it fails. `dataSource.query` would return a
 * timed-out, still-busy connection to the pool, where later queries queue behind it indefinitely.
 */
export async function pingDatabase(dataSource: DataSource): Promise<void> {
  const queryRunner = dataSource.createQueryRunner();
  try {
    const client = (await queryRunner.connect()) as Client;
    try {
      await queryRunner.query('SELECT 1');
    } catch (error) {
      void client.end().catch(() => undefined);
      throw error;
    }
  } finally {
    await queryRunner.release();
  }
}
