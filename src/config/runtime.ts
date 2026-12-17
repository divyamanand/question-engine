import { parseDatabaseConfig, type DatabaseConfig } from './database.js';
import {
  EnvironmentConfigurationError,
  parseEnvironment,
  type EnvironmentConfig,
} from './environment.js';

export type RuntimeConfig = EnvironmentConfig &
  Readonly<{ database: DatabaseConfig; revision?: string }>;

export function parseRuntimeConfig(
  env: Readonly<Record<string, string | undefined>>,
): RuntimeConfig {
  const invalidFields: string[] = [];
  const collect = <T>(parse: () => T): T | undefined => {
    try {
      return parse();
    } catch (error) {
      if (!(error instanceof EnvironmentConfigurationError)) throw error;
      invalidFields.push(...error.fields);
      return undefined;
    }
  };

  const environment = collect(() => parseEnvironment(env));
  const database = collect(() => parseDatabaseConfig(env));
  if (!environment || !database) throw new EnvironmentConfigurationError(invalidFields);

  // Set by Render; lets a deployment be matched to a commit. Never required to start.
  const commit = env.RENDER_GIT_COMMIT;
  const revision = commit && /^[0-9a-f]{7,40}$/.test(commit) ? commit : undefined;
  return Object.freeze({ ...environment, database, revision });
}
