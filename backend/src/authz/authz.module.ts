import { Global, Module } from '@nestjs/common';
import { AuthzService } from './authz.service';
import { PermissionsGuard } from './permissions.guard';

@Global()
@Module({
  providers: [AuthzService, PermissionsGuard],
  exports: [AuthzService, PermissionsGuard],
})
export class AuthzModule {}
