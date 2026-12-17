import { Logger } from '@nestjs/common';
import { createApplication } from './app.js';
import { EnvironmentConfigurationError, parseEnvironment } from './config/environment.js';

async function bootstrap(): Promise<void> {
  const config = parseEnvironment(process.env);
  const app = await createApplication();
  try {
    app.enableShutdownHooks();
    await app.listen(config.port, '0.0.0.0');
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch((error: unknown) => {
  const message =
    error instanceof EnvironmentConfigurationError ? error.message : 'Application startup failed';
  Logger.error(message, 'Bootstrap');
  process.exitCode = 1;
});
