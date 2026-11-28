import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataStoreService } from '../../data/data-store.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly store: DataStoreService) {}

  @Get()
  @ApiOperation({ summary: 'API health check' })
  async check() {
    return {
      status: 'ok',
      service: 'isusu-api',
      version: '1.0.0',
      platform: 'NestJS',
      timestamp: new Date().toISOString(),
      stats: await this.store.counts(),
    };
  }
}
