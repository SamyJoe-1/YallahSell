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
    await this.cache.del(ActorLabelService.key(userId));
  }
}
