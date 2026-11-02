import { Injectable } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';

/** One fixed key (no version namespace): invalidation is a plain `del`. */
export const REFERRAL_INDEX_KEY = 'aff:referrals';
/** Long on purpose — freshness comes from invalidation on write (§5.1). */
const REDIS_TTL_SEC = 30 * 24 * 60 * 60;
/**
 * In-process copy of the Redis document. It makes the per-order check a Map
 * lookup — no Redis round trip, no SQL — which is what keeps settlement of an
 * UNREFERRED merchant (every merchant that existed before 099) identical in cost
 * to what it was. Bounds how stale another pod can be after an invalidation.
 */
const LOCAL_TTL_MS = 60_000;

type Index = ReadonlyMap<string, bigint>;

/**
 * merchant id → his referrer's id, for REFERRED merchants only.
 *
 * Absent from the map = organic signup = nothing to do. The document is as big as
 * the number of referred merchants (a small fraction of users), never the whole
 * table; it is loaded with one indexed scan (`users_referred_by_idx`) and then
 * served from memory.
 *
 * This only decides WHETHER the settlement transaction looks further. The rate
 * and the credit are still read and written inside that transaction — the cache
 * never decides an amount (§5.1 "hard limit"). The one way it can be wrong is a
 * referred merchant missing from a stale document, so every writer of
 * `users.referred_by` (registration) calls {@link invalidate}, and a hand edit of
 * that column needs the `aff.referrals` flush group.
 */
@Injectable()
export class ReferralIndexService {
  private local: { at: number; index: Promise<Index> } | null = null;

  constructor(
    private readonly cache: CacheService,
    private readonly db: CatalogPrismaService,
  ) {}

  /** The merchant's referrer, or null for an organic merchant. */
  async referrerOf(merchantId: bigint): Promise<bigint | null> {
    const index = await this.load();
    return index.get(merchantId.toString()) ?? null;
  }

  /** Drop the Redis document and this pod's copy. Call after writing `referred_by`. */
  async invalidate(): Promise<void> {
    this.local = null;
    await this.cache.del(REFERRAL_INDEX_KEY);
  }

  private load(): Promise<Index> {
    const now = Date.now();
    if (this.local && now - this.local.at < LOCAL_TTL_MS) {
      return this.local.index;
    }
    const index = this.cache
      .getOrLoad<Record<string, string>>(
        REFERRAL_INDEX_KEY,
        REDIS_TTL_SEC,
        async () => {
          const rows = await this.db.$queryRaw<
            Array<{ id: bigint; referred_by: bigint }>
          >`SELECT id, referred_by FROM users WHERE referred_by IS NOT NULL`;
          return Object.fromEntries(
            rows.map((r) => [r.id.toString(), r.referred_by.toString()]),
          );
        },
      )
      .then(
        (doc) =>
          new Map(Object.entries(doc).map(([k, v]) => [k, BigInt(v)])) as Index,
      );
    this.local = { at: now, index };
    // A failed load must not be remembered for a minute.
    index.catch(() => {
      if (this.local?.index === index) this.local = null;
    });
    return index;
  }
}
