import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { AffiliateResolver } from './affiliate.resolver';
import { AffiliateService } from './affiliate.service';

/** Affiliate (099). PrismaModule and ActivityModule are @Global. */
@Module({
  imports: [AuthModule, AuthzModule],
  providers: [AffiliateResolver, AffiliateService],
})
export class AffiliateModule {}
