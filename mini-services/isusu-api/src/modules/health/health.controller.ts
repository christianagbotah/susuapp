import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { prisma } from '../../data/persistence';

/** A readiness probe must not disclose balances, customer counts or DB connection details. */
export async function readiness(check:()=>Promise<unknown>,now:()=>Date=()=>new Date()) {
  try { await check(); } catch { throw new ServiceUnavailableException('Database readiness check failed'); }
  return {status:'ok',service:'isusu-api',version:'1.0.0',platform:'NestJS',timestamp:now().toISOString(),database:'reachable'};
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
  @Get()
  @Header('Cache-Control','no-store')
  @ApiOperation({ summary: 'API and database readiness, without business data' })
  async check() {
    return readiness(()=>prisma.$queryRaw`SELECT 1`);
  }
}
