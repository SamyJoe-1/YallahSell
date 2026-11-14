import { Module } from '@nestjs/common';
import { ApiAccessModule } from '../api-access/api-access.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CacheModule } from '../cache/cache.module';
import { CustomPlatformModule } from '../custom-platform/custom-platform.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ApiManagerResolver } from './api-manager.resolver';
import { ApiManagerService } from './api-manager.service';

/** Merchant-facing API Manager (see ApiManagerService). Owns no tables. */
@Module({
  imports: [AuthModule, AuthzModule, CacheModule, ApiAccessModule, CustomPlatformModule, IntegrationsModule],
  providers: [ApiManagerService, ApiManagerResolver],
})
export class ApiManagerModule {}
