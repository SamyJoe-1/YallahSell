import { Module } from '@nestjs/common';
import { IntegrationBlockService } from './integration-block.service';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { OrdersModule } from '../orders/orders.module';
import { AutoDispatchService } from './auto-dispatch.service';
import { IntegrationsResolver } from './integrations.resolver';
import { IntegrationsService } from './integrations.service';
import { IntegrationVerifyService } from './integration-verify.service';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
import { IntakeQueueResolver } from './intake-queue.resolver';
import { IntakePurgeService } from './intake-purge.service';
import { GoogleOAuthService } from './google-oauth.service';
import { GoogleOAuthResolver } from './google-oauth.resolver';
import { GoogleOAuthController } from './google-oauth.controller';
import { GoogleSheetPollerService } from './google-sheet-poller.service';
import { GoogleSheetsWriterService } from './google-sheets-writer.service';
import { LightfunnelsService } from './lightfunnels.service';
import { LightfunnelsController } from './lightfunnels.controller';
import { LightfunnelsResolver } from './lightfunnels.resolver';
import { ShopifyAppService } from './shopify-app.service';
import { ShopifyAppController } from './shopify-app.controller';
import { ShopifyAppResolver } from './shopify-app.resolver';
import { WebhookController } from './webhook.controller';
import { WebhookShield } from './webhook.shield';

/**
 * Stores → Integrations (015) + the inbound-order queue (047) + Google Sheets
 * OAuth & polling (048).
 *
 * Its own module rather than another service inside AdminModule, for the same
 * reason FinanceModule is separate: the intake half is read by the ORDER
 * pipeline, not by a dashboard list, and it must be injectable without dragging
 * in the whole admin read surface.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE INTAKE PIPELINE (047)
 * ─────────────────────────────────────────────────────────────────────────────
 *   WebhookController   authenticates + HMAC-verifies + de-dupes, then ENQUEUES
 *                       one `integration_intake_job` row and returns 200.
 *   GoogleSheetPoller   the PULL door: reads each linked sheet forward from its
 *                       row cursor and enqueues the same kind of row (048).
 *   IntakeQueueService  every read/write of that table — enqueue, claim,
 *                       record outcome, and the admin page's list / re-queue /
 *                       delete.
 *   IntakeQueueConsumer an interval worker (no `@nestjs/schedule`, doctrine
 *                       §2.4) that claims due jobs and hands each to
 *                       `OrderIngestService`. `kick()` lets the webhook trigger
 *                       an immediate pass.
 *   IntakePurgeService  weekly sweep of `done` / `dead` jobs older than 7 days.
 *   OrderIngestService  lives in OrdersModule — it writes an order through the
 *                       SAME `OrderCreateService` path the form and importer
 *                       use. Imported here, exported there.
 *
 * The per-source adapters (`./adapters`) are plain functions, not providers.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * GOOGLE SHEETS OAUTH (048)
 * ─────────────────────────────────────────────────────────────────────────────
 *   GoogleOAuthService   builds the consent URL, handles the callback, stores
 *                        one reusable refresh token per (user, Google account),
 *                        and mints access tokens for the poller.
 *   GoogleOAuthResolver  the account picker: `googleAccounts`,
 *                        `googleAuthorizeUrl`, `disconnectGoogleAccount`.
 *   GoogleOAuthController `GET /integrations/google/callback` — unauthenticated,
 *                        identified by a signed `state`.
 *
 * PrismaModule is @Global, so both CatalogPrismaService and PrismaService are
 * injectable here without being listed.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, OrdersModule],
  controllers: [WebhookController, GoogleOAuthController, LightfunnelsController, ShopifyAppController],
  providers: [
    IntegrationsResolver,
    IntegrationsService,
    IntegrationVerifyService,
    IntakeQueueService,
    IntakeQueueConsumer,
    IntakeQueueResolver,
    IntakePurgeService,
    GoogleOAuthService,
    GoogleOAuthResolver,
    LightfunnelsService,
    LightfunnelsResolver,
    ShopifyAppService,
    ShopifyAppResolver,
    GoogleSheetsWriterService,
    GoogleSheetPollerService,
    AutoDispatchService,
    WebhookShield,
    IntegrationBlockService,
  ],
  exports: [IntegrationsService, IntakeQueueService, WebhookShield, IntegrationBlockService],
})
export class IntegrationsModule {}
