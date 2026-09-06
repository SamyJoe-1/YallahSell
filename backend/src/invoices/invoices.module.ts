import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { WalletModule } from '../wallet/wallet.module';
import { InvoicesResolver } from './invoices.resolver';
import { InvoicesService } from './invoices.service';
import { InvoicesWriteService } from './invoices-write.service';

/**
 * Finance → Invoices & Bank Accounts (046).
 *
 * Its own module, beside FinanceModule and WalletModule rather than inside
 * either: it READS `wallet_rollup` / `wallet_txn` (031) and WRITES the payout
 * row through `WalletWriteService` — so it imports WalletModule for that one
 * hook — but it owns two tables of its own (`merchant_bank_account`,
 * `wallet_invoice_payment`) and a distinct grant set.
 *
 * PrismaModule, ActivityModule and NotificationsModule are @Global.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, WalletModule],
  providers: [InvoicesResolver, InvoicesService, InvoicesWriteService],
  exports: [InvoicesService],
})
export class InvoicesModule {}
