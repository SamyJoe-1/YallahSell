import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { AgencyAdminResolver } from './agency-admin.resolver';
import { AgencyAdminService } from './agency-admin.service';
import { AgencyPublicService } from './agency-public.service';

/** Agencies (127). Prisma/Cache/Activity/Scope modules are @Global. */
@Module({
  imports: [AuthModule, AuthzModule],
  providers: [AgencyAdminResolver, AgencyAdminService, AgencyPublicService],
  exports: [AgencyPublicService],
})
export class AgencyModule {}
