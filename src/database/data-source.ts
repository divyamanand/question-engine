import { DataSource } from 'typeorm';
import { parseDatabaseConfig } from '../config/database.js';
import { createDataSourceOptions } from './database.options.js';

/** Entry point for the TypeORM CLI only. The application never imports this file. */
export default new DataSource(createDataSourceOptions(parseDatabaseConfig(process.env)));
