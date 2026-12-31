import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CacheModule } from '../cache/cache.module';
import { ExportModule } from '../export/export.module';
import { WalletModule } from '../wallet/wallet.module';
import { CompanyWalletFilesService } from './company-wallet.files';
import { CompanyWalletResolver } from './company-wallet.resolver';
import { CompanyWalletService } from './company-wallet.service';

/** Yallahsell Wallet: a read-only view over every merchant's wallet. */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule, WalletModule],
  providers: [
    CompanyWalletResolver,
    CompanyWalletService,
    CompanyWalletFilesService,
  ],
})
export class CompanyWalletModule {}
