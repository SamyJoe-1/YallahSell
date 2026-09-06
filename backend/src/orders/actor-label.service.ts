/**
 * Resolves a user id to a display name, for the activity timeline.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS EXISTS
 * ═════════════════════════════════════════════════════════════════════════════
 * `ActivityService.record` writes `actorLabel` exactly as given and defaults it
 * to NULL when the caller does not supply one — which the timeline then renders
 * as "System". Every order mutation in this module acts on behalf of a real,
 * signed-in person, so leaving `actorLabel` unset here does not mean "the
 * system did this", it means "we forgot to look up who did this" — and the
 * agent reading the timeline cannot tell the two apart. This service is the ONE
 * place that lookup happens, so every mutation gets it the same way.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHED AT THE IDENTITY TIER (§5.1: 24h)
 * ═════════════════════════════════════════════════════════════════════════════
 * A name changes when someone edits their profile — a handful of times a year
 * per account — and this is read on every single order mutation: a status
 * move, a call log, a line edit. Without a cache, adding one product to an
 * order costs a second query purely to label the audit row. 24h matches the
 * identity tier used for `me()` and effective permissions elsewhere in the
 * codebase; a rename shows up in the timeline within a day, which is exactly
 * as stale as this class of data is allowed to be.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { merchantRef } from '../common/merchant-ref';

@Injectable()
export class ActorLabelService {
  /** Identity tier. §5.1. */
  private static readonly TTL = 24 * 60 * 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private static key(userId: bigint): string {
    return `user:label:${userId}`;
  }

  async labelFor(userId: bigint): Promise<string | null> {
    return this.cache.getOrLoad(ActorLabelService.key(userId), ActorLabelService.TTL, async () => {
      const u = await this.db.users.findUnique({
        where: { id: userId },
        select: { first_name: true, last_name: true, username: true },
      });
      if (!u) return null;
      return `${u.first_name} ${u.last_name}`.trim() || u.username;
    });
  }

  /**
   * Many ids → id-string → label, for the export fetcher (merchant + operator
   * columns on a drained page). Each id rides the same 24h-cached single-id
   * path, so a chunk of 500 orders owned by ~30 merchants costs ~30 misses
   * once and nothing thereafter. `null` ids are skipped, not looked up.
   */
  async labelForMany(
    ids: Array<bigint | null | undefined>,
  ): Promise<Map<string, string | null>> {
    const uniq = [
      ...new Set(
        ids.filter((v): v is bigint => v !== null && v !== undefined).map(String),
      ),
    ];
    const pairs = await Promise.all(
      uniq.map(async (s) => [s, await this.labelFor(BigInt(s))] as const),
    );
    return new Map(pairs);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // MERCHANT identity — the uniform `#<id> <username>` / `#<id>` label
  //
  // Separate from `labelFor` above: that one names the ACTOR of an audit row
  // (always the plain name, the timeline is not a PII surface), this one names
  // the wholesale merchant / order owner and gates the username on the
  // caller's `users.viewPii`. `#<id>` alone needs no query; only the username
  // half is looked up, and it rides its own 24h identity-tier key.
  // ───────────────────────────────────────────────────────────────────────────

  private static unameKey(userId: bigint): string {
    return `user:uname:${userId}`;
  }

  private async username(userId: bigint): Promise<string | null> {
    return this.cache.getOrLoad(
      ActorLabelService.unameKey(userId),
      ActorLabelService.TTL,
      async () => {
        const u = await this.db.users.findUnique({
          where: { id: userId },
          select: { username: true },
        });
        return u?.username ?? null;
      },
    );
  }

  /** One merchant → `#<id> <username>` (with `users.viewPii`) or `#<id>`. */
  async merchantRefFor(userId: bigint, canViewPii: boolean): Promise<string> {
    if (!canViewPii) return merchantRef(userId, null, false);
    return merchantRef(userId, await this.username(userId), true);
  }

  /**
   * Many merchant ids → id-string → the same label, for the export fetcher's
   * merchant column. `null` ids are skipped. Each username rides the shared
   * 24h key, so a drained page of orders owned by ~30 merchants is ~30 misses
   * once and nothing thereafter — and zero queries at all for a caller
   * without `users.viewPii`.
   */
  async merchantRefForMany(
    ids: Array<bigint | null | undefined>,
    canViewPii: boolean,
  ): Promise<Map<string, string>> {
    const uniq = [
      ...new Set(
        ids.filter((v): v is bigint => v !== null && v !== undefined).map(String),
      ),
    ];
    const pairs = await Promise.all(
      uniq.map(
        async (s) =>
          [s, await this.merchantRefFor(BigInt(s), canViewPii)] as const,
      ),
    );
    return new Map(pairs);
  }

  /**
   * Invalidate one user's cached label.
   *
   * Not wired to anything yet — no profile-edit endpoint calls it — which
   * means a rename is visible here within the 24h TTL rather than
   * immediately. That is the doctrine's own stated tradeoff for the identity
   * tier, not an oversight; wire this in the same transaction as a future
   * profile-name edit if the lag ever needs closing.
   */
  async invalidate(userId: bigint): Promise<void> {
    await Promise.all([
      this.cache.del(ActorLabelService.key(userId)),
      this.cache.del(ActorLabelService.unameKey(userId)),
    ]);
  }
}
