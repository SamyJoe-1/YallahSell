import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';

/**
 * "YallahSell Merchants" — the handful of merchant accounts that ARE the
 * company. Their orders are ours (cold sales), so the Orders section keeps them
 * out of the normal queue and shows them under "Cold Orders" instead.
 *
 * STORAGE: one `app_settings` row, JSON array of user ids. Three-ish ids,
 * written a few times a year by a super-admin — a dedicated table would buy a
 * migration on two databases and nothing else. The key is deliberately NOT in
 * `SETTING_KEYS`: that whitelist is the boolean-flag surface the generic
 * `updateAppSetting` mutation (and the flag poller) operate on, and this row
 * must only ever be written through `set()`, which validates.
 *
 * CACHE (doctrine §5.1, reference tier): every Orders list/counts/money/export
 * read asks for these ids, so they are read cache-first and held for 30 days.
 * Freshness is invalidation — `set()` DELs the key in the same flow — and the
 * TTL only reclaims it. Order caches need no bump when the set changes: the
 * ids are part of their signature (see `OrdersService.signature`), so a new set
 * is simply a new key.
 *
 * Redis down ⇒ `getOrLoad` falls through to MySQL (one primary-key lookup).
 */
export const IN_HOUSE_MERCHANTS_SETTING = 'yallahsell_merchant_ids';
export const IN_HOUSE_MERCHANTS_CACHE_KEY = 'cfg:yallahsell-merchants';
const IN_HOUSE_TTL = 30 * 24 * 60 * 60;
/** Far more than the company will ever need; bounds the `IN (…)` it feeds. */
const MAX_IDS = 50;

@Injectable()
export class InHouseMerchantsService {
  private readonly logger = new Logger(InHouseMerchantsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /** The in-house merchant ids, ascending. Cache-first. */
  async ids(): Promise<bigint[]> {
    const raw = await this.cache.getOrLoad<string[]>(
      IN_HOUSE_MERCHANTS_CACHE_KEY,
      IN_HOUSE_TTL,
      async () => {
        const row = await this.prisma.appSetting.findUnique({
          where: { key: IN_HOUSE_MERCHANTS_SETTING },
          select: { value: true },
        });
        return InHouseMerchantsService.fromJson(row?.value);
      },
    );
    return raw.map((s) => BigInt(s));
  }

  /** True when `userId` is one of the company's own accounts. */
  async includes(userId: bigint): Promise<boolean> {
    return (await this.ids()).includes(userId);
  }

  /**
   * Replace the set from the settings field's text ("5212,5921,5485").
   * Returns the canonical list. Throws a validation error naming the bad token
   * or the ids that are not users — nothing is written on any failure.
   */
  async set(text: string, updatedById: bigint): Promise<bigint[]> {
    const ids = InHouseMerchantsService.parse(text);

    if (ids.length) {
      const found = await this.prisma.user.findMany({
        where: { id: { in: ids }, deletedAt: null },
        select: { id: true },
      });
      const have = new Set(found.map((u) => u.id.toString()));
      const missing = ids.filter((id) => !have.has(id.toString()));
      if (missing.length) {
        throw AppException.validation(
          `No such user: ${missing.join(', ')}`,
          { field: 'ids' },
        );
      }
    }

    const value = ids.map((id) => id.toString());
    await this.prisma.appSetting.upsert({
      where: { key: IN_HOUSE_MERCHANTS_SETTING },
      update: { value, updatedById },
      create: {
        key: IN_HOUSE_MERCHANTS_SETTING,
        value,
        updatedById,
        description:
          'User ids of the company’s own merchant accounts ("YallahSell Merchants"). Their orders are hidden from the normal Orders queue and shown under Cold Orders.',
      },
    });
    await this.cache.del(IN_HOUSE_MERCHANTS_CACHE_KEY);
    this.logger.log(
      `In-house merchants set to [${value.join(',')}] by user ${updatedById}`,
    );
    return ids;
  }

  /**
   * "5212, 5921,5485" → [5212n, 5921n, 5485n]. Comma/semicolon/whitespace
   * separated, de-duplicated, sorted. Empty text clears the set.
   */
  static parse(text: string): bigint[] {
    const tokens = text
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const out = new Set<string>();
    for (const t of tokens) {
      if (!/^\d{1,15}$/.test(t) || /^0+$/.test(t)) {
        throw AppException.validation(
          `"${t}" is not a user id. Use numbers separated by commas, e.g. 5212,5921,5485`,
          { field: 'ids' },
        );
      }
      out.add(BigInt(t).toString());
    }
    if (out.size > MAX_IDS) {
      throw AppException.validation(`At most ${MAX_IDS} accounts.`, {
        field: 'ids',
      });
    }
    return [...out].map((s) => BigInt(s)).sort((a, b) => (a < b ? -1 : 1));
  }

  /** Tolerant read of the stored JSON — anything malformed reads as empty. */
  private static fromJson(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((v) => String(v))
      .filter((s) => /^\d{1,15}$/.test(s));
  }
}
