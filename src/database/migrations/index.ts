import type { MigrationInterface } from 'typeorm';

/** Explicit, ordered list of schema migrations. Phase 00.1 intentionally has none. */
export const migrations: (new () => MigrationInterface)[] = [];
