import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { CatalogService } from '../catalog/catalog.service';
import {
  CACHE_GROUPS,
  type CacheGroup,
  type KeyContext,
  expandCascades,
  findGroup,
  nextTagsFor,
} from './cache-registry';
import { NextRevalidateService } from './next-revalidate.service';

export interface GroupInventory {
  id: string;
  label: string;
  description: string;
  impact: string;
  strategy: string;
  itemAddressable: boolean;
  cascades: string[];
  nextTags: string[];
  /** Live key count (null when not inspectable or Redis is down). */
  keyCount: number | null;
  countTruncated: boolean;
}

export interface FlushPlanStep {
  groupId: string;
  label: string;
  action: string;
  patterns: string[];
  keys: string[];
}

export interface FlushPlan {
  target: string;
  itemId?: string;
  steps: FlushPlanStep[];
  nextTags: string[];
  rewarm: boolean;
  warnings: string[];
}

export interface FlushResult {
  target: string;
  itemId?: string;
  ok: boolean;
  keysDeleted: number;
  versionsBumped: string[];
  groupsFlushed: string[];
  rewarmed: boolean;
  storefront: string;
  durationMs: number;
  warnings: string[];
}

/**
 * Cache administration: inspect what is cached, preview a flush, execute it.
 *
 * ORDER OF OPERATIONS (the part that matters under production traffic)
 * ---------------------------------------------------------------------
 *   1. Clear Redis (version bump and/or SCAN+UNLINK).
 *   2. Re-warm the backend caches, AWAITED.
 *   3. Only then revalidate the storefront's Next.js tags.
 *
 * Reversing 2 and 3 is the classic self-inflicted outage: Next starts
 * regenerating pages the instant its tags are invalidated, and if Redis is
 * still cold those regenerations fall straight through to MySQL — a flush
 * button that DDoSes your own database. Warming first means every downstream
 * rebuild reads a hot key.
 *
 * SINGLE FLIGHT
 * -------------
 * Flushes are serialised per process. The failure mode being prevented is
 * mundane and real: an operator clicks "Flush catalog" five times because the
 * first click didn't visibly do anything. Five concurrent version bumps leave
 * five orphaned key generations and five concurrent re-warms hammering MySQL.
 * Concurrent callers get a clear "already running" error instead.
 */
@Injectable()
export class CacheAdminService {
  private readonly logger = new Logger(CacheAdminService.name);
  private inFlight: Promise<FlushResult> | null = null;

  constructor(
    private readonly cache: CacheService,
    private readonly catalog: CatalogService,
    private readonly next: NextRevalidateService,
  ) {}

  private get ctx(): KeyContext {
    return { version: (ns: string) => this.cache.version(ns) };
  }

  // ── Inventory ─────────────────────────────────────────────────────────────

  async redisStats() {
    return this.cache.stats();
  }

  /**
   * The dashboard's cache map. Key counts come from SCAN, which walks the
   * keyspace — so this is an on-demand admin read, never something a hot path
   * calls. Counts are best-effort: Redis down or a truncated walk reports
   * honestly rather than showing a confident wrong number.
   */
  async inventory(): Promise<GroupInventory[]> {
    const out: GroupInventory[] = [];
    for (const g of CACHE_GROUPS) {
      let keyCount: number | null = null;
      let countTruncated = false;
      const patterns = await this.inspectPatterns(g);
      if (patterns.length > 0 && this.cache.isUp) {
        keyCount = 0;
        for (const p of patterns) {
          const { count, truncated } = await this.cache.countMatching(p);
          keyCount += count;
          countTruncated ||= truncated;
        }
      }
      out.push({
        id: g.id,
        label: g.label,
        description: g.description,
        impact: g.impact,
        strategy: g.strategy.kind,
        itemAddressable: typeof g.itemKeys === 'function',
        cascades: g.cascades ?? [],
        nextTags: g.nextTags ?? [],
        keyCount,
        countTruncated,
      });
    }
    return out;
  }

  private async inspectPatterns(g: CacheGroup): Promise<string[]> {
    if (g.inspect) return g.inspect(this.ctx);
    if (g.strategy.kind === 'pattern') return g.strategy.patterns(this.ctx);
    return [];
  }

  // ── Planning (dry run) ────────────────────────────────────────────────────

  /**
   * Resolve exactly what a flush would touch, WITHOUT touching it. The CLI
   * prints this and the dashboard renders it as a confirmation step — because
   * "flush product 595" cascading into every homepage and list document is
   * defensible only if the operator can see it coming.
   */
  async plan(target: string, itemId?: string): Promise<FlushPlan> {
    const root = findGroup(target);
    if (!root) {
      throw new BadRequestException(
        `Unknown cache target "${target}". Known targets: ${CACHE_GROUPS.map((g) => g.id).join(', ')}`,
      );
    }
    if (itemId && !root.itemKeys) {
      throw new BadRequestException(
        `Cache target "${target}" is not item-addressable — omit the id to flush the whole group.`,
      );
    }

    const warnings: string[] = [];
    const steps: FlushPlanStep[] = [];
    const groups = expandCascades(root.id);

    if (itemId && root.itemKeys) {
      const keys = await root.itemKeys(itemId, this.ctx);
      steps.push({
        groupId: root.id,
        label: root.label,
        action: keys.length > 0 ? 'delete exact keys' : 'no direct key for this item',
        patterns: [],
        keys,
      });
      if (keys.length === 0 && (root.cascades?.length ?? 0) > 0) {
        warnings.push(
          `"${root.label}" has no per-item cache key — id ${itemId} is stored embedded inside the caches listed below, so those are flushed in full. This is the honest blast radius, not a targeted delete.`,
        );
      }
      // Cascade groups are flushed wholesale (skip the root, handled above).
      for (const g of groups.filter((x) => x.id !== root.id)) {
        steps.push(await this.stepFor(g));
      }
    } else {
      for (const g of groups) steps.push(await this.stepFor(g));
    }

    if (!this.cache.isUp) {
      warnings.push(
        'Redis is currently unreachable. Nothing can be flushed; the API is serving reads directly from MySQL.',
      );
    }
    const nextTags = nextTagsFor(groups);
    if (nextTags.length > 0 && !this.next.configured) {
      warnings.push(
        'Storefront revalidation is not configured, so the public site will keep serving its own cached pages until their revalidate window elapses.',
      );
    }

    return {
      target: root.id,
      itemId,
      steps,
      nextTags,
      rewarm: groups.some((g) => g.rewarm),
      warnings,
    };
  }

  private async stepFor(g: CacheGroup): Promise<FlushPlanStep> {
    if (g.strategy.kind === 'version') {
      return {
        groupId: g.id,
        label: g.label,
        action: `bump version "${g.strategy.ns}" (orphans the whole namespace atomically)`,
        patterns: await this.inspectPatterns(g),
        keys: [],
      };
    }
    if (g.strategy.kind === 'pattern') {
      return {
        groupId: g.id,
        label: g.label,
        action: 'scan & delete matching keys',
        patterns: await g.strategy.patterns(this.ctx),
        keys: [],
      };
    }
    return {
      groupId: g.id,
      label: g.label,
      action: 'no keys of its own (cascade container)',
      patterns: [],
      keys: [],
    };
  }

  // ── Execution ─────────────────────────────────────────────────────────────

  async flush(
    target: string,
    itemId: string | undefined,
    actorId: bigint,
  ): Promise<FlushResult> {
    if (this.inFlight) {
      throw new BadRequestException(
        'A cache flush is already running. Wait for it to finish before starting another.',
      );
    }
    const run = this.execute(target, itemId, actorId).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  private async execute(
    target: string,
    itemId: string | undefined,
    actorId: bigint,
  ): Promise<FlushResult> {
    const started = Date.now();
    const plan = await this.plan(target, itemId);
    const warnings = [...plan.warnings];
    const groups = expandCascades(target);

    let keysDeleted = 0;
    const versionsBumped: string[] = [];

    // ── 1. Clear Redis ──────────────────────────────────────────────────────
    if (itemId) {
      const root = findGroup(target);
      const keys = root?.itemKeys
        ? await root.itemKeys(itemId, this.ctx)
        : [];
      if (keys.length > 0) {
        await this.cache.del(...keys);
        keysDeleted += keys.length;
      }
    }

    for (const g of groups) {
      // With an item id, the root group's own keys were handled above.
      if (itemId && g.id === target) continue;
      if (g.strategy.kind === 'version') {
        const ns = g.strategy.ns;
        // Capture the outgoing generation BEFORE bumping so the orphans it
        // leaves behind can be swept. A bump alone is correct but leaks: every
        // bump strands a full generation of keys until their TTL expires, and
        // `catalog:list:*` has one key per filter combination. Repeated bumps
        // would stack generations of dead keys in memory.
        await this.cache.bumpVersion(ns);
        versionsBumped.push(ns);
        // Read the version AFTER the bump: the sweep keeps this generation and
        // reclaims every other one.
        const live = await this.cache.version(ns);
        this.sweepOrphans(g.strategy.orphanPrefixes, live);
      } else if (g.strategy.kind === 'pattern') {
        for (const pattern of await g.strategy.patterns(this.ctx)) {
          const { deleted, truncated } = await this.cache.delMatching(pattern);
          keysDeleted += deleted;
          if (truncated) {
            warnings.push(
              `Pattern "${pattern}" matched more keys than one pass can walk — some keys remain and will expire by TTL. Run the flush again to continue.`,
            );
          }
        }
      }
    }

    // ── 2. Re-warm Redis, AWAITED (see the class docblock) ──────────────────
    let rewarmed = false;
    if (plan.rewarm && this.cache.isUp) {
      try {
        await this.catalog.rewarm();
        rewarmed = true;
      } catch (e) {
        warnings.push(
          `Re-warm failed (${(e as Error).message}). The cache is clear; the next request will rebuild it from MySQL.`,
        );
      }
    }

    // ── 3. Only now, the storefront ─────────────────────────────────────────
    const storefront = await this.next.revalidate(plan.nextTags);
    if (!storefront.ok) warnings.push(storefront.detail);

    const durationMs = Date.now() - started;
    this.logger.log(
      `Cache flush "${target}"${itemId ? `:${itemId}` : ''} by user ${actorId} — ` +
        `${keysDeleted} keys deleted, versions bumped: [${versionsBumped.join(', ') || 'none'}], ` +
        `rewarmed=${rewarmed}, storefront=${storefront.ok ? 'ok' : 'failed'}, ${durationMs}ms`,
    );

    return {
      target,
      itemId,
      ok: this.cache.isUp,
      keysDeleted,
      versionsBumped,
      groupsFlushed: groups.map((g) => g.id),
      rewarmed,
      storefront: storefront.detail,
      durationMs,
      warnings,
    };
  }

  /**
   * Reclaim every key generation except the live one.
   *
   * Sweeping only the immediately-previous generation is not enough: version
   * bumps also happen outside this admin surface (the counts refresher bumps
   * `catalog` on every recount), so a long-running instance accumulates
   * several dead generations, each holding a full set of list/count keys until
   * their TTL expires. Observed in testing: a v64 flush left live v61 keys
   * behind. So the sweep matches ALL generations of the prefix and spares only
   * the current one — a thing a Redis glob cannot express, hence the `keep`
   * predicate.
   *
   * Deliberately fire-and-forget: the bump already made the cache logically
   * clear, atomically. Sweeping is memory hygiene, and making the operator
   * wait on a keyspace walk for their confirmation would optimise the wrong
   * thing. If it fails, TTL still reclaims everything.
   */
  private sweepOrphans(prefixes: string[], liveVersion: number): void {
    for (const prefix of prefixes) {
      const pattern = `${prefix}:v*:*`;
      const livePrefix = `${prefix}:v${liveVersion}:`;
      void this.cache
        .delMatching(pattern, { keep: (k) => k.startsWith(livePrefix) })
        .then(({ deleted }) => {
          if (deleted > 0) {
            this.logger.log(
              `Swept ${deleted} orphaned keys under "${prefix}:" (kept generation v${liveVersion}).`,
            );
          }
        })
        .catch((e) => {
          this.logger.warn(
            `Orphan sweep for "${pattern}" failed: ${(e as Error).message} (TTL will reclaim them).`,
          );
        });
    }
  }
}
