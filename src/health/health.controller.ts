import { Controller, Get, Header, Inject, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseProbe } from './database-probe.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(DatabaseProbe) private readonly database: DatabaseProbe) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    if (await this.database.isUp()) return { status: 'ok', database: 'up' };
    throw new ServiceUnavailableException({ status: 'error', database: 'down' });
  }
}
