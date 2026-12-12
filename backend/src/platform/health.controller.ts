import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Database } from './database';
import { QueueService } from './queue';
import { Public } from './access/decorators';

@ApiExcludeController()
@Controller('health')
export class HealthController {
  constructor(private readonly db: Database, private readonly queue: QueueService) {}

  @Public()
  @Get()
  async check(): Promise<{ status: 'ok' }> {
    try {
      await this.db.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException();
    }
    if (!this.queue.isReady()) throw new ServiceUnavailableException();
    return { status: 'ok' };
  }
}
