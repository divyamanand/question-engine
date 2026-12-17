import { Module, type DynamicModule } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { DatabaseConfig } from '../config/database.js';
import { pingDatabase } from '../database/connection.js';
import { DatabaseProbe } from './database-probe.js';
import { HealthController } from './health.controller.js';

@Module({})
export class HealthModule {
  static register(database: DynamicModule, config: DatabaseConfig): DynamicModule {
    return {
      module: HealthModule,
      imports: [database],
      controllers: [HealthController],
      providers: [
        {
          provide: DatabaseProbe,
          inject: [DataSource],
          useFactory: (dataSource: DataSource) =>
            new DatabaseProbe(() => pingDatabase(dataSource), config.readyTimeoutMs),
        },
      ],
    };
  }
}
