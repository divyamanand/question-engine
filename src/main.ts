import { Logger } from '@nestjs/common';
import { createApplication } from './app.js';
import { EnvironmentConfigurationError } from './config/environment.js';
import { parseRuntimeConfig } from './config/runtime.js';
import { DatabaseConnectionError } from './database/connection.js';

async function bootstrap(): Promise<void> {
  const config = parseRuntimeConfig(process.env);
  const app = await createApplication(config);
  try {
    // Exiting explicitly matters in a container: PID 1 ignores a re-raised SIGTERM.
    app.enableShutdownHooks(undefined, { useProcessExit: true });
    await app.listen(config.port, '0.0.0.0');
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  const safe =
    error instanceof EnvironmentConfigurationError || error instanceof DatabaseConnectionError;
  Logger.error(safe ? error.message : 'Application startup failed', 'Bootstrap');
  process.exitCode = 1;
});
