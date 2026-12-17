import { Logger } from '@nestjs/common';
import { createApplication } from './app.js';

async function bootstrap(): Promise<void> {
  const app = await createApplication();
  try {
    app.enableShutdownHooks();
    await app.listen(3000, '0.0.0.0');
  } catch (error) {
    await app.close();
    throw error;
  }
}

void bootstrap().catch(() => {
  Logger.error('Application startup failed', 'Bootstrap');
  process.exitCode = 1;
});
