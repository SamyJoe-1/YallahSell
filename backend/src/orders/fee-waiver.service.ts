import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';

type Tx = Prisma.TransactionClient;

/** Cache key of the "is this account's waiver on?" flag (a bare boolean). */
const flagKey = (userId: bigint): string => `feewaiver:on:${userId}`;
/** Reference tier (changes only on an admin save or when the grant is spent). */
const FLAG_TTL_SEC = 24 * 60 * 60;

export interface FeeWaiverState {
  enabled: boolean;
  freeLeft: number;
  granted: number;
}

/**
 * 122 — per-account "free of fees" orders.
 *
 * Cache policy: key `feewaiver:on:<userId>` (boolean), TTL 24h (identity tier),
 * invalidated by `set` (admin save) and by `grant` the moment the last slot is
 * used. The cache only gates whether we TRY to grant; the decision itself is
 * always made under a row lock inside the order's own transaction, so a stale
 * `true` costs one cheap locked read and never an over-grant.
 */
@Injectable()
export class FeeWaiverService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
  ) {}

  private async isOn(userId: bigint): Promise<boolean> {
    return this.cache.getOrLoad(flagKey(userId), FLAG_TTL_SEC, async () => {
      const r = await this.db.userFeeWaiver.findUnique({
        where: { userId },
        select: { enabled: true, freeLeft: true },
      });
      return !!r && r.enabled && r.freeLeft > 0;
    });
  }

  /**
   * How many of `n` orders about to be created for `userId` are free. MUST be
   * called inside the creating transaction so a rollback returns the slots.
   * Off accounts (everyone by default) cost one Redis GET and no SQL.
   * The first `result` orders of the batch are the free ones.
   */
  async grant(tx: Tx, userId: bigint, n: number): Promise<number> {
    if (n <= 0 || !(await this.isOn(userId))) return 0;

    const rows = await tx.$queryRaw<Array<{ enabled: number; free_left: number }>>`
      SELECT enabled, free_left FROM user_fee_waiver
      WHERE user_id = ${userId} FOR UPDATE
    `;
    const row = rows[0];
    if (!row || !row.enabled || row.free_left <= 0) {
      await this.cache.del(flagKey(userId));
      return 0;
    }
    const take = Math.min(Number(row.free_left), n);
    const left = Number(row.free_left) - take;
    await tx.$executeRaw`
      UPDATE user_fee_waiver
      SET free_left = ${left}, enabled = ${left > 0 ? 1 : 0}
      WHERE user_id = ${userId}
    `;
    if (left === 0) await this.cache.del(flagKey(userId));
    return take;
  }

  async get(userId: bigint): Promise<FeeWaiverState> {
    const r = await this.db.userFeeWaiver.findUnique({ where: { userId } });
    return {
      enabled: r?.enabled ?? false,
      freeLeft: r?.freeLeft ?? 0,
      granted: r?.granted ?? 0,
    };
  }

  /**
   * Admin save. `limit` is the TOTAL free orders the account may ever get;
   * orders already used (granted − free_left) stay used, so left = limit − used
   * (never below 0). Raising the limit extends it, lowering it never "refunds".
   * One atomic upsert: MySQL evaluates the assignments left to right, so
   * `free_left` reads the OLD granted/free_left, then `granted` is overwritten,
   * then `enabled` reads the NEW free_left (a spent grant switches itself off).
   */
  async set(
    userId: bigint,
    enabled: boolean,
    limit: number,
    actorId: bigint,
  ): Promise<FeeWaiverState> {
    if (!Number.isInteger(limit) || limit < 0 || limit > 1_000_000) {
      throw AppException.validation('The limit must be a whole number from 0 to 1,000,000.');
    }
    const en = enabled ? 1 : 0;
    await this.db.$executeRaw`
      INSERT INTO user_fee_waiver (user_id, enabled, free_left, granted)
      VALUES (${userId}, ${limit > 0 ? en : 0}, ${limit}, ${limit})
      ON DUPLICATE KEY UPDATE
        free_left = GREATEST(${limit} - CAST(granted AS SIGNED) + CAST(free_left AS SIGNED), 0),
        granted = ${limit},
        enabled = IF(free_left > 0, ${en}, 0)
    `;
    await this.cache.del(flagKey(userId));
    const now = await this.get(userId);
    this.activity.record({
      action: 'user.feeWaiver.updated',
      entityType: 'user',
      entityId: userId,
      entityLabel: `#${userId}`,
      summary: `${now.enabled ? 'Enabled' : 'Disabled'} free-of-fees orders for user #${userId} (limit ${now.granted}, ${now.freeLeft} left)`,
      actorId,
    });
    return now;
  }
}
