import { Logger } from '@nestjs/common';
import { createApplication } from './app.js';
import { EnvironmentConfigurationError } from './config/environment.js';
import { parseRuntimeConfig } from './config/runtime.js';
import { DatabaseConnectionError } from './database/connection.js';

const SIGNALS = ['SIGTERM', 'SIGINT'] as const;
const abortStartup = (): never => process.exit(0);

async function bootstrap(): Promise<void> {
  // PID 1 in a container ignores signals without a handler, so startup needs one as well,
  // and shutdown must exit explicitly instead of re-raising the signal.
  SIGNALS.forEach((signal) => process.on(signal, abortStartup));
  const config = parseRuntimeConfig(process.env);
  const app = await createApplication(config);
  try {
    app.enableShutdownHooks([...SIGNALS], { useProcessExit: true });
    SIGNALS.forEach((signal) => process.off(signal, abortStartup));
    await app.listen(config.port, '0.0.0.0');
    Logger.log(`Listening on port ${config.port}`, 'Bootstrap');
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  const safe =
    error instanceof EnvironmentConfigurationError || error instanceof DatabaseConnectionError;
  Logger.error(safe ? error.message : 'Application startup failed', 'Bootstrap');
  process.exit(1);
});
