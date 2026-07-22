import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';

/**
 * No providers: PrismaModule and CacheModule are @Global, so the controller's
 * dependencies resolve without re-importing them.
 */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}
