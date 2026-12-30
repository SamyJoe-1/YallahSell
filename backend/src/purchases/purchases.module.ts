import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { ExportModule } from '../export/export.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PerishableModule } from '../perishable/perishable.module';
import { SettingsModule } from '../settings/settings.module';
import { PurchaseBulkService } from './purchase-bulk.service';
import { PurchasePapers } from './paper/purchase-papers';
import { PurchaseContacts } from './purchase-contacts';
import { PurchaseExportService } from './purchase-export.service';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseOrdersWriteService } from './purchase-orders-write.service';
import { PurchasePaymentsService } from './purchase-payments.service';
import { PurchaseProductsService } from './purchase-products.service';
import { PurchaseReceivingService } from './purchase-receiving.service';
import { PurchaseReportsService } from './purchase-reports.service';
import { PurchaseStockMoves } from './purchase-stock-moves';
import { PurchaseStockService } from './purchase-stock.service';
import { PurchaseSuppliersService } from './purchase-suppliers.service';
import { PurchaseAccess } from './purchases.access';
import { PurchasesCache } from './purchases.cache';
import { PurchasesMoneyResolver } from './purchases-money.resolver';
import { PurchasesResolver } from './purchases.resolver';

/**
 * Order Purchases (145): buying stock from suppliers. Own tables, own cache, no
 * hook in any existing flow. `PurchaseStockMoves` is the only part that writes
 * existing data: it raises the stock of existing SKUs, and takes it back.
 */
@Module({
  imports: [
    ActivityModule,
    AuthModule,
    AuthzModule,
    ExportModule,
    NotificationsModule,
    PerishableModule,
    SettingsModule,
    StorefrontModule,
  ],
  providers: [
    PurchasesResolver,
    PurchasesMoneyResolver,
    PurchaseAccess,
    PurchaseContacts,
    PurchasesCache,
    PurchaseSuppliersService,
    PurchaseProductsService,
    PurchaseOrdersService,
    PurchaseOrdersWriteService,
    PurchasePaymentsService,
    PurchaseReceivingService,
    PurchaseStockMoves,
    PurchaseStockService,
    PurchaseReportsService,
    PurchaseBulkService,
    PurchaseExportService,
    PurchasePapers,
  ],
})
export class PurchasesModule {}
