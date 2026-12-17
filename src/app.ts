import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { RuntimeConfig } from './config/runtime.js';

/** Resolves only once the database is connected; releases everything if that fails. */
export async function createApplication(config: RuntimeConfig): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(config), { abortOnError: false });
  try {
    return await app.init();
  } catch (error) {
    await app.close();
    throw error;
  }
}
