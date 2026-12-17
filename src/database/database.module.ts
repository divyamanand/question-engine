import {
  Inject,
  Module,
  type DynamicModule,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { DatabaseConfig } from '../config/database.js';
import { connectDataSource, disconnectDataSource } from './connection.js';
import { createDataSourceOptions } from './database.options.js';

/** Owns the single DataSource, and therefore the single connection pool, of this process. */
@Module({})
export class DatabaseModule implements OnModuleInit, OnApplicationShutdown {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  static register(config: DatabaseConfig): DynamicModule {
    return {
      module: DatabaseModule,
      providers: [
        {
          provide: DataSource,
          useFactory: () => new DataSource(createDataSourceOptions(config)),
        },
      ],
      exports: [DataSource],
    };
  }

  onModuleInit(): Promise<void> {
    return connectDataSource(this.dataSource);
  }

  onApplicationShutdown(): Promise<void> {
    return disconnectDataSource(this.dataSource);
  }
}
