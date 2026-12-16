import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CacheModule } from '../cache/cache.module';
import { ExportModule } from '../export/export.module';
import { TraderDueService } from './trader-due.service';
import { TraderWalletStatementService } from './trader-wallet-statement.service';
import { TraderWalletWriteService } from './trader-wallet-write.service';
import { TraderWalletResolver } from './trader-wallet.resolver';
import { TraderWalletService } from './trader-wallet.service';

/**
 * Trader wallet (140): the money we owe the traders who supply products. Its own
 * tables and services; the merchant wallet (`src/wallet`) is never touched.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule],
  providers: [
    TraderWalletResolver,
    TraderWalletService,
    TraderWalletWriteService,
    TraderWalletStatementService,
    TraderDueService,
  ],
  // Write → OrderApplyService (order hooks). Read → AdminResolver (the export).
  exports: [TraderWalletWriteService, TraderWalletService],
})
export class TraderWalletModule {}
