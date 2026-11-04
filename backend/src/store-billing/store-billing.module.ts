import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { WalletModule } from '../wallet/wallet.module';
import { StoreBillingService } from './store-billing.service';
import { StoreBillingResolver } from './store-billing.resolver';
import { StoreBillingJob } from './store-billing.job';

/** Store subscriptions + per-order fees (105). */
@Module({
  imports: [AuthModule, AuthzModule, WalletModule],
  providers: [StoreBillingService, StoreBillingResolver, StoreBillingJob],
  exports: [StoreBillingService],
})
export class StoreBillingModule {}
