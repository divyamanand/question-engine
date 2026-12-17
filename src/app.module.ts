import type { Server } from 'node:http';
import { Inject, Module, type BeforeApplicationShutdown, type DynamicModule } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { RuntimeConfig } from './config/runtime.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';

const HTTP_CLOSE_TIMEOUT_MS = 3000;

@Module({})
export class AppModule implements BeforeApplicationShutdown {
  constructor(@Inject(HttpAdapterHost) private readonly adapterHost: HttpAdapterHost) {}

  static register(config: RuntimeConfig): DynamicModule {
    const database = DatabaseModule.register(config.database);
    return {
      module: AppModule,
      imports: [database, HealthModule.register(database, config.database)],
    };
  }

  // The server otherwise waits forever for clients that connect without completing a request.
  beforeApplicationShutdown(): void {
    const server = this.adapterHost.httpAdapter.getHttpServer() as Server;
    setTimeout(() => server.closeAllConnections(), HTTP_CLOSE_TIMEOUT_MS).unref();
  }
}
