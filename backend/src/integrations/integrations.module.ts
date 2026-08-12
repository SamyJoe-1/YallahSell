import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { IntegrationsResolver } from './integrations.resolver';
import { IntegrationsService } from './integrations.service';
import { IntegrationVerifyService } from './integration-verify.service';
import { IntegrationIngestService } from './integration-ingest.service';
import { WebhookController } from './webhook.controller';

/**
 * Stores → Integrations (015).
 *
 * Its own module rather than another service inside AdminModule, for the same
 * reason FinanceModule is separate: the ingest half is read by the ORDER
 * pipeline, not by a dashboard list, and it must be injectable without dragging
 * in the whole admin read surface.
 *
 * `IntegrationIngestService` is exported because the Orders section will
 * consume it directly — the four handlers there are where an inbound payload
 * becomes a lead, and that code belongs to Orders even though the parsing
 * belongs here.
 *
 * PrismaModule is @Global, so both CatalogPrismaService (the integration tables
 * live beside the countries and SKUs they reference) and PrismaService (the
 * owner lookup, which crosses into the auth tables) are injectable here.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule],
  controllers: [WebhookController],
  providers: [
    IntegrationsResolver,
    IntegrationsService,
    IntegrationVerifyService,
    IntegrationIngestService,
  ],
  exports: [IntegrationsService, IntegrationIngestService],
})
export class IntegrationsModule {}
