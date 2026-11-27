import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { SubscriptionsJob } from './subscriptions.job';
import { SubscriptionsResolver } from './subscriptions.resolver';
import { SubscriptionsService } from './subscriptions.service';

/** Agency subscriptions (131). Prisma / Cache / Activity / Notifications modules are global. */
@Module({
  imports: [AuthModule, AuthzModule],
  providers: [SubscriptionsService, SubscriptionsResolver, SubscriptionsJob],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
