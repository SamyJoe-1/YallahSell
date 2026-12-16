import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { PricingModule } from '../pricing/pricing.module';
import { GeoModule } from '../geo/geo.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ActivityModule } from '../activity/activity.module';
import { WalletModule } from '../wallet/wallet.module';
import { TraderWalletModule } from '../trader-wallet/trader-wallet.module';
import { ExportModule } from '../export/export.module';
import { SettingsModule } from '../settings/settings.module';
import { OrdersResolver } from './orders.resolver';
import { OrdersService } from './orders.service';
import { OrderMoneyModule } from './order-money.module';
import { OrdersMapper } from './orders.mappers';
import { OrderApplyService } from './order-apply.service';
import { OrderMutationsService } from './order-mutations.service';
import { OrderItemsService } from './order-items.service';
import { FinalPriceRequestsService } from './final-price-requests.service';
import { OrderClientService } from './order-client.service';
import { OrderPickerService } from './order-picker.service';
import { ActorLabelService } from './actor-label.service';
import { OrderIntakeResolver } from './order-intake.resolver';
import { OrderCreateService } from './order-create.service';
import { FeeWaiverModule } from './fee-waiver.module';
import { OrderImportService } from './order-import.service';
import { OrderIngestService } from './order-ingest.service';
import { OrderSheetService } from './order-sheet.service';
import { OrderImportController } from './order-import.controller';
import { DispatchGateRegistry } from './dispatch-gate';

/**
 * Orders (016).
 *
 * Five providers, split along the line between "reads that must be fast" and
 * "writes that must be atomic":
 *
 *   OrdersService         the queue and one order. Cache-first, no joins.
 *   OrderApplyService     stock, fees, money, Reset. THE transactional core —
 *                         every method demands a transaction client and none of
 *                         them opens its own, so a caller cannot accidentally
 *                         move stock outside the transaction that guards it.
 *   OrderMutationsService status transitions and the call flow. Owns the
 *                         transactions; delegates every side effect to Apply.
 *   OrderItemsService     the product lines and the eligibility rules.
 *   OrderClientService    the client form. Writes the ORDER's frozen address
 *                         and the CUSTOMER's latest-known one in one
 *                         transaction, and owns phone normalisation — the only
 *                         thing that may produce `clients.phone_e164`.
 *   (What a line COSTS moved out in 035 — see PricingModule. The picker and
 *    the mutation still both ask SellPriceService, so they cannot drift apart;
 *    it simply no longer lives here, because the admin screen that configures
 *    those prices needed the same rule and importing OrdersModule to price a
 *    product is backwards.)
 *
 *   OrderPickerService    the product picker. Its scope filters MIRROR
 *                         OrderItemsService.resolveSku, so it can never offer a
 *                         row the add mutation would then refuse.
 *   OrdersMapper          BigInt/Decimal → wire.
 *
 * INTAKE (029) — the two doors an order comes in through, kept apart from the
 * seven services above, which all operate on an order that already exists:
 *
 *   OrderCreateService    the single-order form. Also owns `resolveContext`,
 *                         the one place country + merchant + fee profile are
 *                         vetted, which the importer calls ONCE per sheet.
 *   OrderImportService    the bulk importer. EIGHT statements per chunk however
 *                         many rows it holds, and its duplicate checkpoint is a
 *                         single covered probe thanks to `open_phone_key` (029).
 *   OrderSheetService     workbook ↔ JSON, proxied to `excel-exporter/`. The API
 *                         process never allocates a spreadsheet — which is also
 *                         why this whole feature adds no dependency to either
 *                         `backend/` or `frontend/`.
 *
 * `OrderApplyService` is exported because the inbound-lead pipeline
 * (IntegrationIngestService) will create orders directly from webhook payloads,
 * and a lead that arrives already confirmed must move stock through the SAME
 * guarded path a human click does. A second, private copy of that logic in the
 * ingest handler is exactly how the two drift.
 *
 * PrismaModule is @Global, so CatalogPrismaService is injectable without being
 * listed here.
 */
@Module({
  imports: [
    CacheModule,
    // Pre-summed money for the /orders cards; every order write touches it.
    OrderMoneyModule,
    AuthModule,
    AuthzModule,
    ActivityModule,
    FeeWaiverModule,
    GeoModule,
    // OrderApplyService writes the wallet projection (wallet_txn + wallet_rollup)
    // inside its own settlement transaction — see WalletWriteService.
    WalletModule,
    // 140: same idea for the traders' wallet (TraderWalletWriteService).
    TraderWalletModule,
    // The Redis-backed export job engine, shared with AdminModule. Drives
    // `ordersStartExport` — the queue, as the caller sees it, to xlsx.
    ExportModule,
    // Sell pricing (035). The picker, `addItem` and the order document all ask
    // SellPriceService what a line costs and whether it is offered; the admin
    // dialog that CONFIGURES those answers lives in the same module, which is
    // why it is not a provider here any more. One copy of the rule, and the
    // dependency points one way only — see PricingModule.
    PricingModule,
    // The "YallahSell Merchants" list (Cold Orders partition), cache-first.
    SettingsModule,
  ],
  controllers: [OrderImportController],
  providers: [
    OrdersResolver,
    OrderIntakeResolver,
    OrderCreateService,
    OrderImportService,
    OrderIngestService,
    OrderSheetService,
    OrdersService,
    OrdersMapper,
    OrderApplyService,
    OrderMutationsService,
    OrderItemsService,
    FinalPriceRequestsService,
    OrderClientService,
    OrderPickerService,
    ActorLabelService,
    DispatchGateRegistry,
  ],
  // OrderCreateService + OrderItemsService are exported for the LANDING PAGE
  // order door (041): a guest submitting the COD form on `/lp/<slug>` creates
  // an order through exactly these two, so that the public path cannot drift
  // from the form and the importer. A second implementation of intake on the
  // one door nobody is signed in to would be the worst place to have one.
  exports: [
    OrdersService,
    OrderApplyService,
    OrderCreateService,
    OrderItemsService,
    // The inbound-order door (047). IntegrationsModule imports OrdersModule and
    // its queue consumer drives this — one write path for form, importer and
    // every integration.
    OrderIngestService,
    // QS Integration (066) registers its carrier gate here and drives transitions
    // through the SAME mutation path a human's button uses.
    OrderMutationsService,
    DispatchGateRegistry,
    // Reused by Products ▸ Bulk actions for its sheet upload.
    OrderSheetService,
    // Reused, unchanged, by API Access ▸ POST /v1/orders/bulk/import — same
    // validation, skip reasons and write path as the Import Orders page.
    OrderImportService,
  ],
})
export class OrdersModule {}
