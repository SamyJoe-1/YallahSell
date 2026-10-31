import { Controller, Get } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from './security/api-key.guard';
import { RedisService } from './security/redis.service';
import { Errors } from './security/errors';

/** Liveness/readiness for the load balancer. No data, no key. */
@ApiExcludeController()
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly redis: RedisService) {}

  @Get()
  async health(): Promise<{ ok: true }> {
    if (!(await this.redis.ping())) throw Errors.unavailable();
    return { ok: true };
  }
}
