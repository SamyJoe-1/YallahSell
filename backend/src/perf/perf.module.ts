import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { PerfResolver } from './perf.resolver';

@Module({
  imports: [AuthModule, AuthzModule],
  providers: [PerfResolver],
})
export class PerfModule {}
