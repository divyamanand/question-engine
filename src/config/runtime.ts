import { parseDatabaseConfig, type DatabaseConfig } from './database.js';
import {
  EnvironmentConfigurationError,
  parseEnvironment,
  type EnvironmentConfig,
} from './environment.js';

export type RuntimeConfig = EnvironmentConfig & Readonly<{ database: DatabaseConfig }>;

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

  return Object.freeze({ ...environment, database });
}
