import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { WalletResolver } from './wallet.resolver';
import { WalletService } from './wallet.service';
import { WalletWriteService } from './wallet-write.service';
import { WalletHoldService } from './wallet-hold.service';
import { WalletCorrectionService } from './wallet-correction.service';
import { WalletPurgeService } from './wallet-purge.service';
import { WalletStatementService } from './wallet-statement.service';
import { ReferralIndexService } from './referral-index.service';
import { ExportModule } from '../export/export.module';

/**
 * Wallet (031).
 *
 * Two services, split on the doctrine's read/write line:
 *
 *   WalletService       the three cards, the transaction grid, the detail
 *                       drawer. Cache-first, scope-gated, never sums history.
 *   WalletWriteService  projections of `order_ledger` into the payable layer —
 *                       `wallet_txn` + `wallet_rollup`. Its settlement hooks
 *                       (`onSettled` / `onReversed`) run INSIDE
 *                       `OrderApplyService`'s transaction, which is why it is
 *                       exported: the alternative is a second copy of the
 *                       rollup maths living in the orders module.
 *
 * `WalletWriteService` owns no money — `order_ledger` (016) is still the only
 * place money exists. Everything here is a projection of it or an accountant
 * flag on top of it.
 *
 * PrismaModule is @Global (CatalogPrismaService injectable without listing it);
 * ActivityModule is @Global (ActivityService likewise).
 */
@Module({
  // ExportModule: the statement PDF rides the export job runner + PDF builder.
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule],
  providers: [
    WalletResolver,
    WalletService,
    WalletWriteService,
    WalletPurgeService,
    WalletStatementService,
    WalletCorrectionService,
    WalletHoldService,
    ReferralIndexService,
  ],
  // WalletWriteService → OrderApplyService (settlement hooks).
  // WalletService     → AdminResolver (the wallet-txn export fetcher).
  exports: [WalletWriteService, WalletService, ReferralIndexService],
})
export class WalletModule {}
