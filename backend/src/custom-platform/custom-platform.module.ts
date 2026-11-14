import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CustomPlatformCron } from './custom-platform.cron';
import { CustomPlatformPayloadController } from './custom-platform.payload.controller';
import { CustomPlatformHooks } from './custom-platform.hooks';
import { CustomPlatformResolver } from './custom-platform.resolver';
import { CustomPlatformService } from './custom-platform.service';
import { CustomPlatformSource } from './custom-platform.source';

/**
 * Website Integration → Custom Platform (082). Push-only: we send all
 * drop-shipping products to an outside API once a day at 06:00 Cairo. Reads
 * catalog tables, writes only its own three tables.
 */
@Module({
  imports: [AuthModule, AuthzModule],
  controllers: [CustomPlatformPayloadController],
  providers: [CustomPlatformSource, CustomPlatformService, CustomPlatformCron, CustomPlatformHooks, CustomPlatformResolver],
  exports: [CustomPlatformService, CustomPlatformHooks],
})
export class CustomPlatformModule {}
