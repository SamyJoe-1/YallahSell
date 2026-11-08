import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { WebhookShield } from './webhook.shield';

export type BlockReason = 'manual' | 'failures' | 'flood';

/**
 * DISABLE / ENABLE of an integration (112).
 *
 * "Disabled" is enforced where it is cheapest and hardest to get around: the webhook token's SHA-256 is
 * written to Redis as dead (`int:dead:<hash>` = 'blocked') and `WebhookShield` destroys the socket of
 * any request carrying it — before the body parser, before MySQL, with no log line and no strike.
 * The database column (`blocked_at`) is the source of truth; Redis is a projection that is re-seeded at
 * boot and re-warmed by the controller if it is ever flushed.
 *
 * Why the TOKEN is the thing blocked, not an IP / hostname / device: the token is the integration's
 * identity. IPs are spoofable and shared (Shopify's egress IPs serve thousands of stores — blocking one
 * would cut off innocent merchants), a Host header is whatever the sender writes, and there is no
 * "device" on an HTTP webhook. Whoever holds the token is the caller we mean.
 */
@Injectable()
export class IntegrationBlockService implements OnApplicationBootstrap {
  private static readonly logger = new Logger(IntegrationBlockService.name);
  /** 15+ intake jobs `dead`/`retrying` inside 48h ⇒ auto-disable. */
  static readonly FAIL_LIMIT = 15;
  static readonly FAIL_WINDOW_MS = 48 * 3_600_000;
  static readonly NS = 'integrations';
  private static readonly BLOCK_TTL_SEC = 90 * 86_400;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly shield: WebhookShield,
    private readonly activity: ActivityService,
  ) {}

  /** Re-seed the door from the database, and let the shield report floods back to us. */
  async onApplicationBootstrap(): Promise<void> {
    this.shield.onFlood = (hash) => this.disableByHash(hash, 'flood');
    try {
      const rows = await this.db.integration.findMany({
        where: { OR: [{ blockedAt: { not: null } }, { deletedAt: { not: null } }], secretHash: { not: null } },
        select: { secretHash: true },
      });
      for (const r of rows)
        if (r.secretHash) await this.shield.markDead(r.secretHash, 'blocked', IntegrationBlockService.BLOCK_TTL_SEC);
      if (rows.length) IntegrationBlockService.logger.log(`re-seeded ${rows.length} blocked/archived webhook token(s)`);
    } catch (e) {
      IntegrationBlockService.logger.error(`could not re-seed blocked tokens: ${(e as Error).message}`);
    }
  }

  /**
   * Disable. Idempotent and race-safe: the UPDATE only matches a row that is not already blocked, so two
   * simultaneous triggers (e.g. the 15th and 16th failure) produce exactly one block and one audit entry.
   */
  async disable(id: string, reason: BlockReason, actorId: bigint | null): Promise<boolean> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, label: true, secretHash: true },
    });
    if (!row) return false;
    const res = await this.db.integration.updateMany({
      where: { id, deletedAt: null, blockedAt: null },
      data: { blockedAt: new Date(), blockedReason: reason, blockedBy: actorId, status: false },
    });
    if (res.count === 0) return false; // already blocked
    if (row.secretHash)
      await this.shield.markDead(row.secretHash, 'blocked', IntegrationBlockService.BLOCK_TTL_SEC);
    await this.cache.bumpVersion(IntegrationBlockService.NS);
    this.activity.record({
      action: 'integration.disabled',
      entityType: 'integration',
      entityId: id,
      entityLabel: row.label ?? id,
      summary: `Integration ${id} DISABLED (${reason}) — its webhook is now blocked at the door`,
      actorId: actorId ?? undefined,
    });
    IntegrationBlockService.logger.warn(`integration ${id} disabled: ${reason}`);
    return true;
  }

  async disableByHash(hash: string, reason: BlockReason): Promise<void> {
    const row = await this.db.integration.findFirst({
      where: { secretHash: hash, deletedAt: null },
      select: { id: true },
    });
    if (row) await this.disable(row.id, reason, null);
  }

  /**
   * Enable = lift the block AND drop back to unverified. The sender must deliver a fresh, valid request
   * (or Test Connection must succeed) before it is live again — nothing is trusted from before the block.
   */
  async enable(id: string, actorId: bigint): Promise<void> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, label: true, secretHash: true, blockedAt: true },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    if (!row.blockedAt) throw AppException.validation('This integration is not disabled.');
    await this.db.integration.update({
      where: { id },
      data: { blockedAt: null, blockedReason: null, blockedBy: null, verifiedAt: null, status: false },
    });
    await this.shield.clearDead(row.secretHash);
    await this.cache.bumpVersion(IntegrationBlockService.NS);
    this.activity.record({
      action: 'integration.enabled',
      entityType: 'integration',
      entityId: id,
      entityLabel: row.label ?? id,
      summary: `Integration ${id} re-enabled — back to unverified; it must send a fresh valid request`,
      actorId,
    });
  }

  /** Called after every recorded failure. Cheap: one indexed count, only when the cap could be reached. */
  async checkFailures(integrationId: string): Promise<void> {
    try {
      const n = await this.db.integrationIntakeJob.count({
        where: {
          integrationId,
          status: { in: ['dead', 'retrying'] as never },
          createdAt: { gte: new Date(Date.now() - IntegrationBlockService.FAIL_WINDOW_MS) },
        },
      });
      if (n >= IntegrationBlockService.FAIL_LIMIT) await this.disable(integrationId, 'failures', null);
    } catch (e) {
      IntegrationBlockService.logger.error(`failure check failed for ${integrationId}: ${(e as Error).message}`);
    }
  }
}
