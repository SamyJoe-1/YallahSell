import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { merchantRef } from '../common/merchant-ref';
import { AdminActivityArgs } from './admin.args';
import { AdminActivityPageModel } from './admin.models';
import { orderBy, paginate, resolveDateWindow } from './admin.util';
import { searchWhere } from '../common/search-query';

/**
 * The dashboard-wide audit trail — the READ side of `activity_log`.
 *
 * `activity_log` is written from everywhere through `ActivityService` (one
 * table, one vocabulary; see activity.types.ts). This service is the only
 * reader: the "Activity Logs" screen under Access Control.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY  (doctrine §5.1 — every resolver states one)
 * ─────────────────────────────────────────────────────────────────────────────
 * Key    `activitylog:list:{sha1(section|action|actor|sort|dir|page|perPage|window)}`
 * TTL    30s, plain key — deliberately NOT the `admincount` namespace the other
 *        admin lists use.
 * Why    `activity_log` is a firehose: it takes a row on every mutation in the
 *        product, so there is no per-write invalidation hook to hang a long TTL
 *        on the way `roles.list` hangs on the `admincount` bump. 30s is the
 *        floor that still means an operator hammering refresh costs one Redis
 *        GET instead of one `COUNT(*)` + one range scan of the largest table in
 *        the system. An audit viewer tolerating 30s of lag is acceptable; a
 *        24h `admincount` TTL here would show logs that are a day stale, which
 *        defeats the screen.
 * Invalidation  none needed — the 30s TTL IS the freshness mechanism here, by
 *        exception, for the reason above.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SCALE
 * ─────────────────────────────────────────────────────────────────────────────
 * COLD path: a handful of operators, opened to answer "who did X". The
 * `COUNT(*)` for the unfiltered "everything" view is an index scan that grows
 * with the table — accepted per doctrine §5 (cold paths may be slow), bounded
 * by the 30s cache and by `MAX_PAGE`, and made cheap the moment any filter or a
 * date window is applied: `section`/`actor` ride the two covering indexes
 * (`idx_activity_entity`, `idx_activity_actor`) and the date window prunes the
 * monthly partitions.
 */
@Injectable()
export class AdminActivityService {
  private readonly logger = new Logger(AdminActivityService.name);

  private static readonly TTL_SEC = 30;

  /**
   * "User" filter typeahead TTL. 5m on the normalised term — the user set
   * barely moves (a few new accounts a week) and this list is only ever read
   * to populate a dropdown, so a stale entry costs nothing and a miss is one
   * indexed `LIKE` with `LIMIT 20`.
   */
  private static readonly ACTOR_TTL_SEC = 300;
  private static readonly ACTOR_TAKE = 20;

  /** Whitelisted sort keys → Prisma orderBy. A raw column never reaches here. */
  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.activity_logOrderByWithRelationInput
  > = {
    occurredAt: (dir) => ({ occurred_at: dir }),
    action: (dir) => ({ action: dir }),
    section: (dir) => ({ entity_type: dir }),
    actor: (dir) => ({ actor_label: dir }),
  };

  constructor(
    private readonly catalog: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Does this caller see actor usernames on the Activity Logs screen?
   * `users.viewPii` — the same grant that reveals contact details elsewhere.
   * Resolved once per request and folded into every cache key on this surface,
   * so a PII holder and a plain `activity.view` operator never share an entry.
   */
  private canSeeName(viewerId: bigint | null | undefined): Promise<boolean> {
    return viewerId == null
      ? Promise.resolve(false)
      : this.authz.hasAll(viewerId, ['users.viewPii']);
  }

  /**
   * Users for the Activity Logs "User" filter — a server-searched typeahead.
   *
   * NOT preloaded: `merchant` is the default role, so the table is unbounded.
   * The empty query returns the first page alphabetically; a fragment matches
   * name or username, and an all-digits fragment also matches the id exactly.
   * The submitted value is the id, which `list()` already maps to `actor_id`.
   */
  async actorOptions(
    search?: string | null,
    viewerId?: bigint | null,
  ): Promise<Array<{ id: string; label: string }>> {
    const q = (search ?? '').trim();
    const canViewPii = await this.canSeeName(viewerId);
    return this.cache.getOrLoad(
      `activitylog:actors:${canViewPii ? 'pii' : 'nopii'}:${q.toLowerCase()}:${AdminActivityService.ACTOR_TAKE}`,
      AdminActivityService.ACTOR_TTL_SEC,
      async () => {
        const where: Prisma.usersWhereInput =
          searchWhere<Prisma.usersWhereInput>(
            q,
            (w) => [
              { first_name: { contains: w } },
              { last_name: { contains: w } },
              { username: { contains: w } },
            ],
            (id) => ({ id }),
          ) ?? {};
        const rows = await this.catalog.users.findMany({
          where,
          select: { id: true, username: true },
          orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
          take: AdminActivityService.ACTOR_TAKE,
        });
        return rows.map((u) => ({
          id: String(u.id),
          label: merchantRef(u.id, u.username, canViewPii),
        }));
      },
    );
  }

  async list(
    args: AdminActivityArgs,
    viewerId?: bigint | null,
  ): Promise<AdminActivityPageModel> {
    const canViewPii = await this.canSeeName(viewerId);
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    // The RESOLVED window goes in the key, not the preset name — keying on
    // "today" would let one entry serve two different days across midnight,
    // the exact calendar-triggered staleness this codebase has been bitten by
    // before (see AdminListArgs.datePreset).
    const digest = createHash('sha1')
      .update(
        JSON.stringify({
          section: args.section ?? null,
          action: args.action ?? null,
          actor: args.actor?.trim() ?? null,
          search: args.search?.trim() ?? null,
          sort: args.sort ?? null,
          dir: args.dir,
          page: args.page,
          perPage: args.perPage,
          gte: w.gte?.toISOString() ?? null,
          lt: w.lt?.toISOString() ?? null,
          // `users.viewPii` shapes the actor column (`#<id>` vs
          // `#<id> <username>`), so it MUST be in the key.
          pii: canViewPii,
        }),
      )
      .digest('base64url')
      .slice(0, 22);

    return this.cache.getOrLoad(
      `activitylog:list:${digest}`,
      AdminActivityService.TTL_SEC,
      () => this.load(args, w, canViewPii),
    );
  }

  private async load(
    args: AdminActivityArgs,
    w: { gte?: Date; lt?: Date },
    canViewPii: boolean,
  ): Promise<AdminActivityPageModel> {
    const where: Prisma.activity_logWhereInput = {};

    if (w.gte || w.lt) {
      where.occurred_at = {
        ...(w.gte && { gte: w.gte }),
        ...(w.lt && { lt: w.lt }),
      };
    }
    if (args.section) where.entity_type = args.section;
    if (args.action) where.action = args.action;

    if (args.actor?.trim()) {
      const a = args.actor.trim();
      // All digits → an exact actor id (rides idx_activity_actor). Otherwise a
      // fragment of the label captured at write time.
      if (/^\d+$/.test(a)) where.actor_id = BigInt(a);
      else where.actor_label = { contains: a };
    }

    if (args.search?.trim()) {
      const q = args.search.trim();
      where.OR = [
        { actor_label: { contains: q } },
        { entity_label: { contains: q } },
        { summary: { contains: q } },
        { entity_id: { contains: q } },
        { action: { contains: q } },
        { ip: { contains: q } },
      ];
    }

    const started = Date.now();
    const total = await this.catalog.activity_log.count({ where });
    const { skip, take, info } = paginate(args, total);

    const rows = await this.catalog.activity_log.findMany({
      where,
      orderBy: orderBy(
        AdminActivityService.SORTS,
        args.sort,
        args.dir,
        'occurredAt',
      ),
      skip,
      take,
    });

    const ms = Date.now() - started;
    if (ms > 1000) {
      // A slow read here is the unfiltered COUNT on a large table. Visible in
      // the log because once it is cached it stops showing in latency graphs.
      this.logger.warn(`slow activity-log read: ${ms}ms (total=${total})`);
    }

    // The actor column is the app-wide identity: `#<id>` for every viewer,
    // `#<id> <username>` for a `users.viewPii` holder. It is resolved at READ
    // time from `actor_id` — NOT from the `actor_label` captured at write time
    // — so the gate is the viewer's permission now, not whatever string history
    // happened to store. `#<id>` is stable regardless; only the username tail
    // is a live lookup. Bounded at one indexed `IN (…)` on the users PK for at
    // most `perPage` ids, cached with the rest of the page for 30s. A row with
    // NO `actor_id` (a genuine system event) keeps its stored label / null.
    const actorIds = [
      ...new Set(
        rows
          .filter((r) => r.actor_id != null)
          .map((r) => r.actor_id as bigint),
      ),
    ];
    const unameById = new Map<string, string | null>();
    if (actorIds.length && canViewPii) {
      const users = await this.catalog.users.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, username: true },
      });
      for (const u of users) unameById.set(String(u.id), u.username);
    }

    return {
      rows: rows.map((r) => ({
        id: String(r.id),
        eventId: r.event_id,
        occurredAt: r.occurred_at.toISOString(),
        actorId: r.actor_id == null ? null : String(r.actor_id),
        actorLabel:
          r.actor_id == null
            ? (r.actor_label ?? null)
            : merchantRef(
                r.actor_id,
                unameById.get(String(r.actor_id)),
                canViewPii,
              ),
        action: r.action,
        section: r.entity_type,
        entityId: r.entity_id ?? null,
        entityLabel: r.entity_label ?? null,
        summary: r.summary ?? null,
        diff: r.diff_json ?? null,
        ip: r.ip ?? null,
        requestId: r.request_id ?? null,
      })),
      pageInfo: info,
    };
  }
}
