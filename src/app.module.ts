import { Module, type DynamicModule } from '@nestjs/common';
import type { RuntimeConfig } from './config/runtime.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';

@Module({})
export class AppModule {
  static register(config: RuntimeConfig): DynamicModule {
    const database = DatabaseModule.register(config.database);
    return {
      module: AppModule,
      imports: [database, HealthModule.register(database, config.database)],
    };
  }
}
