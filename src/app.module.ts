import { Module, type DynamicModule } from '@nestjs/common';
import type { RuntimeConfig } from './config/runtime.js';
import { DatabaseModule } from './database/database.module.js';

@Module({})
export class AppModule {
  static register(config: RuntimeConfig): DynamicModule {
    return { module: AppModule, imports: [DatabaseModule.register(config.database)] };
  }
}
