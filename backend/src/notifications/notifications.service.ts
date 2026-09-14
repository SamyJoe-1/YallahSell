import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { NotificationsBus } from './notifications.bus';
import {
  ALL_TYPES,
  AUDIENCE,
  RETENTION_DAYS,
  type NotificationInput,
  type NotificationType,
  type StagedNotification,
} from './notifications.types';

/** Anything with `$queryRaw`/`$executeRaw` — the client or a transaction of it. */
type Tx = Pick<
  CatalogPrismaService,
  '$queryRaw' | '$queryRawUnsafe' | '$executeRaw' | '$executeRawUnsafe'
>;

/** One row as the feed returns it. Ids are strings — GraphQL never sees BigInt. */
export interface FeedRow {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  data: Record<string, unknown> | null;
  entityType: string;
  entityId: string | null;
  itemCount: number;
  actorLabel: string | null;
  createdAt: Date;
  read: boolean;
}

/**
 * The notification system — producer and reader.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE TWO-PHASE EMIT, AND WHY IT IS NOT ONE CALL
 * ─────────────────────────────────────────────────────────────────────────────
 * `stage()` writes the row. `publish()` announces it. They are separate on
 * purpose, and every emit site inside a transaction must use both:
 *
 *   stage(tx, …)   INSIDE the business transaction. The notification and the
 *                  thing it describes commit together or not at all. Emitting
 *                  after commit instead would open the window where the order
 *                  is confirmed and the process dies before anyone is told;
 *                  emitting before commit into a SEPARATE store (Kafka, say)
 *                  would announce a confirmation that then rolls back. Same
 *                  database, same transaction, no dual-write hole, no outbox
 *                  relay to operate.
 *
 *   publish(…)     AFTER commit. Pushes to `notifications.v1`; every API
 *                  instance consumes and forwards to the browsers connected to
 *                  IT over SSE. Fire-and-forget by construction: a broker
 *                  outage costs a live toast, and the row is already durable in
 *                  MySQL, so the notification simply appears on the next poll
 *                  or panel open instead of arriving instantly.
 *
 * `emit()` is the convenience wrapper for the non-transactional sites (a user
 * registering, a banner being saved) — it opens no transaction of its own
 * because there is nothing to be atomic WITH.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1 — every service states one)
 * ─────────────────────────────────────────────────────────────────────────────
 *   prefs        `notif:prefs:u{id}`, TTL 24h, invalidated on save. Read on
 *                every feed query and every SSE push; changes when a human
 *                opens the gear, i.e. approximately never.
 *
 *   feed rows    NOT CACHED, deliberately. The result depends on the viewer's
 *                permission set AND their read state AND a cursor — the key
 *                would be per-user-per-scroll-position, which is a keyspace
 *                with no hit rate, caching a query that is already two index
 *                range scans with a LIMIT.
 *
 *   unread count NOT CACHED, deliberately, and this one is worth stating
 *                because it looks like the obvious thing to cache. It changes
 *                on every emit anywhere in the platform, so any shared version
 *                namespace would be bumped constantly and every user's key
 *                would orphan before it was ever read a second time — paying
 *                Redis writes for a permanent miss. The query is capped at
 *                UNREAD_CAP rows over an index; computing it is cheaper than
 *                the invalidation would be.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(NotificationsService.name);

  /**
   * The bell shows "99+" past this. Counting further is work nobody reads: the
   * difference between 400 and 4,000 unread does not change what the user does,
   * and an uncapped COUNT over a permission arm shared by every staff member is
   * the one query here that could actually hurt.
   */
  private static readonly UNREAD_CAP = 99;
  private static readonly PREFS_TTL_SEC = 86_400;
  /** Hard ceiling on a single feed page — a client cannot ask for the table. */
  private static readonly MAX_PAGE = 50;
  /**
   * `page()` scans at most this many most-recent visible ids before it
   * paginates and counts within them — see the SCALE note there.
   */
  private static readonly ADMIN_SCAN_CAP = 5_000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly bus: NotificationsBus,
  ) {}

  // ── Emit ───────────────────────────────────────────────────────────────────

  /**
   * Write the event row inside an existing transaction. Returns what `publish`
   * needs after the commit.
   *
   * Raw SQL rather than `tx.notificationEvent.create` for one reason: the
   * insert must return the auto-increment id AND the targets must be written in
   * the same round trip shape, and mixing the model API for one and raw for the
   * other inside a transaction that is already raw-heavy (applyStock) makes the
   * lock ordering harder to reason about than it needs to be.
   */
  async stage(tx: Tx, input: NotificationInput): Promise<StagedNotification> {
    const spec = AUDIENCE[input.type];
    if (!spec) {
      // A type with no descriptor is a message with no audience. Refusing is
      // the only safe answer: the alternatives are a row nobody can read, or —
      // worse, if somebody later "fixes" it with a default — a row everybody can.
      throw new Error(
        `No audience descriptor for notification "${input.type}"`,
      );
    }

    const targets = this.resolveTargets(input);
    if (!spec.permission && targets.length === 0) {
      throw new Error(
        `Notification "${input.type}" has neither a permission arm nor a ` +
          'recipient — it would be written where nobody can ever read it.',
      );
    }

    const eventId = randomUUID();
    const ownerId =
      spec.ownerScoped && input.audienceOwnerId ? input.audienceOwnerId : 0n;
    const data = input.data ? JSON.stringify(input.data) : null;

    await tx.$executeRaw`
      INSERT INTO notification_events
        (event_id, type, audience_key, audience_owner_id, entity_type, entity_id,
         batch_id, item_count, title, body, data_json, actor_id, actor_label)
      VALUES
        (${eventId}, ${input.type}, ${spec.permission}, ${ownerId},
         ${input.entityType}, ${input.entityId == null ? null : String(input.entityId)},
         ${input.batchId ?? null}, ${Math.max(1, input.itemCount ?? 1)},
         ${input.title.slice(0, 191)}, ${input.body?.slice(0, 500) ?? null},
         ${data}, ${input.actorId ?? null}, ${input.actorLabel ?? null})
    `;

    // LAST_INSERT_ID() is per-connection. An interactive transaction is
    // pinned to one connection for its whole lifetime, so this is guaranteed
    // to be the id of the row inserted above. `stage` must therefore never be
    // called with the bare client outside a transaction — two independent
    // top-level raw queries on a pooled client are NOT guaranteed to land on
    // the same connection, and a miss here does not throw: it silently
    // returns some OTHER connection's last auto-increment value, and the
    // INSERT below attaches this event's targets to a stranger's row instead
    // (see NotificationsService.emit).
    const [{ id }] = await tx.$queryRaw<{ id: bigint }[]>`
      SELECT LAST_INSERT_ID() AS id
    `;

    if (targets.length > 0) {
      // One multi-row INSERT. `targets` is at most a handful (an order's
      // merchant and agent), so the placeholder list is bounded by the emit
      // site, not by data.
      const values = targets.map(() => '(?,?)').join(',');
      await tx.$executeRawUnsafe(
        `INSERT IGNORE INTO notification_targets (event_id, user_id) VALUES ${values}`,
        ...targets.flatMap((u) => [id, u]),
      );
    }

    return {
      id: id.toString(),
      eventId,
      type: input.type,
      audienceKey: spec.permission,
      audienceOwnerId: ownerId === 0n ? null : ownerId.toString(),
      targets: targets.map((t) => t.toString()),
      title: input.title,
      body: input.body ?? null,
      data: input.data ?? null,
      entityType: input.entityType,
      entityId: input.entityId == null ? null : String(input.entityId),
      itemCount: Math.max(1, input.itemCount ?? 1),
      actorId: input.actorId?.toString() ?? null,
      actorLabel: input.actorLabel ?? null,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Announce staged events. Call AFTER the transaction commits.
   *
   * Never throws and never returns a rejected promise: the row is already
   * durable, so a failure here degrades "instant" to "on next refresh". A
   * caller that had to handle this would be handling the failure of a courtesy.
   */
  publish(staged: StagedNotification[]): void {
    for (const s of staged) this.bus.broadcast(s);
  }

  /**
   * The non-transactional emit — write and announce.
   *
   * "Non-transactional" describes the CALLER, not this write: `stage` still
   * runs inside its own single-statement-pair transaction here, because
   * `LAST_INSERT_ID()` is only trustworthy pinned to one connection (see the
   * comment in `stage`). Without this wrapper, `db.$executeRaw` then
   * `db.$queryRaw` back-to-back on the bare client can be dispatched to two
   * different pooled connections under concurrent load, handing `stage` some
   * OTHER row's id — which is then written as THIS event's id into
   * `notification_targets`, addressing it to this call's target user. That is
   * exactly how a brand-new account ends up "targeted" on a days-old,
   * unrelated security alert: not a permission leak, a connection-pinning one.
   */
  async emit(input: NotificationInput): Promise<void> {
    try {
      const staged = await this.db.$transaction((tx) => this.stage(tx, input));
      this.publish([staged]);
    } catch (e) {
      // A notification must never be the reason a banner failed to save. The
      // business operation has already succeeded by the time this runs; the
      // only correct response to a failure is to say so loudly and continue.
      NotificationsService.logger.error(
        `notification "${input.type}" failed to emit: ${(e as Error).message}`,
      );
    }
  }

  /**
   * Recipients, cleaned.
   *
   * The actor is removed: being told what you just did yourself is noise, and
   * it is the single most common complaint about notification systems. An admin
   * confirming an order who is ALSO its assigned agent gets nothing; the
   * merchant still does.
   */
  private resolveTargets(input: NotificationInput): bigint[] {
    const seen = new Set<string>();
    const out: bigint[] = [];
    for (const t of input.targets ?? []) {
      if (t == null) continue;
      if (input.actorId != null && t === input.actorId) continue;
      const k = t.toString();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(t);
    }
    return out;
  }

  /**
   * "A new device signed in to your account."
   *
   * Addressed to the account holder and nobody else — `security.new_device` has
   * no permission arm at all, so there is no grant an administrator could hold
   * that would surface somebody else's sign-in alerts in their feed.
   *
   * `actorId` is deliberately NOT set to the user. resolveTargets strips the
   * actor from the recipients ("do not tell me what I just did"), which is
   * right for every other notification and exactly wrong for this one: the
   * whole point is to reach the account owner when the person signing in may
   * not be them.
   */
  async newDeviceLogin(
    userId: bigint,
    ip?: string,
    userAgent?: string,
  ): Promise<void> {
    await this.emit({
      type: 'security.new_device',
      entityType: 'user',
      entityId: userId,
      targets: [userId],
      title: 'New sign-in to your account',
      // Single truncated line, no dedicated page — the old body ran to ~75
      // characters and the IP alone could push it past the visible width. IP
      // is still in `data` for whoever investigates; the line itself only
      // needs to say the one thing that matters: act if it wasn't you.
      body: ip
        ? `From ${ip}. Not you? Secure your account.`
        : 'Not you? Secure your account.',
      data: { ip: ip ?? null, userAgent: userAgent ?? null },
    });
  }

  // ── Read ───────────────────────────────────────────────────────────────────

  /**
   * The audience keys this viewer can match on.
   *
   * Their effective permissions (one Redis GET, AuthzService) INTERSECTED with
   * the vocabulary's keys. The intersection is what keeps the `IN` list to at
   * most a handful of short strings no matter how many permissions a
   * super-admin holds — the query planner is given the small set, not the
   * user's whole grant list.
   *
   * Empty is a legitimate answer: a user with none of these keys still has the
   * addressed arm, which is how a merchant with no staff permissions at all
   * sees their own orders and nothing else.
   */
  private async audienceKeys(userId: bigint): Promise<string[]> {
    const perms = await this.authz.getEffectivePermissions(userId);
    const wanted = new Set(
      ALL_TYPES.map((t) => AUDIENCE[t].permission).filter(
        (p): p is string => p !== null,
      ),
    );
    return [...wanted].filter((p) => perms.has(p));
  }

  /** Per-user gear settings. Cached — see the class docblock. */
  async prefs(userId: bigint): Promise<{
    muted: NotificationType[];
    readCursorAt: string | null;
    dismissedCursorAt: string | null;
  }> {
    return this.cache.getOrLoad(
      `notif:prefs:u${userId}`,
      NotificationsService.PREFS_TTL_SEC,
      async () => {
        const row = await this.db.notificationPref.findUnique({
          where: { userId },
          select: {
            mutedTypes: true,
            readCursorAt: true,
            dismissedCursorAt: true,
          },
        });
        const muted = Array.isArray(row?.mutedTypes)
          ? (row.mutedTypes as unknown[]).filter(
              (t): t is NotificationType =>
                typeof t === 'string' && t in AUDIENCE,
            )
          : [];
        return {
          muted,
          readCursorAt: row?.readCursorAt?.toISOString() ?? null,
          dismissedCursorAt: row?.dismissedCursorAt?.toISOString() ?? null,
        };
      },
    );
  }

  /**
   * The feed.
   *
   * TWO index range scans and a merge, NOT one query with an OR. The OR form
   *
   *     WHERE audience_key IN (…) OR id IN (SELECT … FROM targets WHERE user=?)
   *
   * reads beautifully and degenerates into a table scan the moment this table
   * is large, because no single index serves both arms. Each arm below is its
   * own descending range over its own index, each capped at the page size, and
   * MySQL merges two already-sorted short lists. That shape does not change
   * behaviour at 10 million rows, which is the only property that matters here.
   *
   * `dismissed_at IS NULL` filters cleared rows; muted types are filtered in
   * SQL rather than after the fetch, so a user who muted a chatty type still
   * gets a full page of the ones they kept.
   */
  async feed(
    userId: bigint,
    opts: {
      limit?: number;
      cursor?: string | null;
      /** Section prefixes for the active tab. Empty / omitted = the "All" tab. */
      sections?: string[] | null;
    },
  ): Promise<{ items: FeedRow[]; nextCursor: string | null }> {
    const limit = Math.min(
      Math.max(1, opts.limit ?? 20),
      NotificationsService.MAX_PAGE,
    );
    const keys = await this.audienceKeys(userId);
    const { muted, readCursorAt, dismissedCursorAt } = await this.prefs(userId);

    // Fetch one extra to learn whether another page exists without a COUNT.
    const take = limit + 1;
    const ids = await this.candidateIds(userId, keys, {
      take,
      cursor: opts.cursor ?? null,
      sections: opts.sections ?? null,
      muted,
      dismissedCursorAt: dismissedCursorAt ? new Date(dismissedCursorAt) : null,
    });
    if (ids.length === 0) return { items: [], nextCursor: null };

    const page = ids.slice(0, limit);
    const nextCursor =
      ids.length > limit ? page[page.length - 1].toString() : null;

    const rows = await this.db.notificationEvent.findMany({
      where: { id: { in: page } },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        dataJson: true,
        entityType: true,
        entityId: true,
        itemCount: true,
        actorLabel: true,
        createdAt: true,
        reads: {
          where: { userId },
          select: { readAt: true },
        },
      },
    });

    const cursorDate = readCursorAt ? new Date(readCursorAt) : null;
    return {
      items: rows.map((r) => ({
        id: r.id.toString(),
        type: r.type as NotificationType,
        title: r.title,
        body: r.body,
        data: (r.dataJson as Record<string, unknown> | null) ?? null,
        entityType: r.entityType,
        entityId: r.entityId,
        itemCount: r.itemCount,
        actorLabel: r.actorLabel,
        createdAt: r.createdAt,
        // Read if this user has a read row for it, OR if it predates their
        // "mark all read" watermark. The watermark is what stops that button
        // from writing one row per unread notification.
        read:
          r.reads.some((x) => x.readAt !== null) ||
          (cursorDate !== null && r.createdAt <= cursorDate),
      })),
      nextCursor,
    };
  }

  /**
   * The full-page feed — `/notifications`, the standard admin list template
   * (offset pagination + total, date window, search, section, read-state,
   * sort). The bell's offcanvas is the same data with less room.
   *
   * ── SCALE ─────────────────────────────────────────────────────────────────
   * A COLD path: a human opened a page and is clicking through it. It reuses
   * the feed's two-arm visibility scan (ONE copy of "what can this user see"),
   * capped at `ADMIN_SCAN_CAP` most-recent visible ids; `COUNT` and the page
   * `findMany` then run against that bounded `id IN (...)` set exactly as
   * `unreadCount` already does. Past the cap the list pages over the most
   * recent 5 000 — a depth no reader reaches, and the retention sweep keeps the
   * visible set far below it in practice.
   *
   * ── CACHE ─────────────────────────────────────────────────────────────────
   * None, by the same reasoning as `feed()`: read-state is per-viewer and is
   * mutated FROM THIS SCREEN (mark-read / clear / mark-all), so any TTL would
   * show a just-cleared row for its whole window. The query is bounded above
   * and `perPage` is capped at 50 — there is nothing here worth a stale read.
   */
  async page(
    userId: bigint,
    a: {
      page: number;
      perPage: number;
      sort?: string | null;
      dir: 'asc' | 'desc';
      section?: string | null;
      search?: string | null;
      read: 'all' | 'unread' | 'read';
      gte?: Date | null;
      lt?: Date | null;
    },
  ): Promise<{ rows: FeedRow[]; total: number; scanCapped: boolean }> {
    const keys = await this.audienceKeys(userId);
    const { muted, readCursorAt, dismissedCursorAt } = await this.prefs(userId);

    const ids = await this.candidateIds(userId, keys, {
      take: NotificationsService.ADMIN_SCAN_CAP + 1,
      cursor: null,
      sections: a.section?.trim() ? [a.section.trim()] : null,
      muted,
      dismissedCursorAt: dismissedCursorAt ? new Date(dismissedCursorAt) : null,
      search: a.search?.trim() || null,
      gte: a.gte ?? null,
      lt: a.lt ?? null,
    });
    const scanCapped = ids.length > NotificationsService.ADMIN_SCAN_CAP;
    const scope = scanCapped
      ? ids.slice(0, NotificationsService.ADMIN_SCAN_CAP)
      : ids;
    if (scope.length === 0) return { rows: [], total: 0, scanCapped };

    const cursorDate = readCursorAt ? new Date(readCursorAt) : null;

    // Read-state predicate — the SAME rule the feed maps per row: a row is READ
    // if the user has a read row for it OR it predates their "mark all"
    // watermark. `unread` is the negation of both.
    const readWhere =
      a.read === 'unread'
        ? {
            reads: { none: { userId, readAt: { not: null } } },
            ...(cursorDate ? { createdAt: { gt: cursorDate } } : {}),
          }
        : a.read === 'read'
          ? {
              OR: [
                { reads: { some: { userId, readAt: { not: null } } } },
                ...(cursorDate ? [{ createdAt: { lte: cursorDate } }] : []),
              ],
            }
          : {};

    const where = { id: { in: scope }, ...readWhere };

    // `createdAt` sorts via `id` — monotonic with it and the PK, so no filesort.
    const orderBy =
      a.sort === 'type'
        ? [{ type: a.dir }, { id: 'desc' as const }]
        : [{ id: a.dir }];

    const total = await this.db.notificationEvent.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / a.perPage));
    const page = a.page > totalPages ? 1 : a.page;
    const skip = (page - 1) * a.perPage;

    const rows =
      total === 0
        ? []
        : await this.db.notificationEvent.findMany({
            where,
            orderBy,
            skip,
            take: a.perPage,
            select: {
              id: true,
              type: true,
              title: true,
              body: true,
              dataJson: true,
              entityType: true,
              entityId: true,
              itemCount: true,
              actorLabel: true,
              createdAt: true,
              reads: { where: { userId }, select: { readAt: true } },
            },
          });

    return {
      total,
      scanCapped,
      rows: rows.map((r) => ({
        id: r.id.toString(),
        type: r.type as NotificationType,
        title: r.title,
        body: r.body,
        data: (r.dataJson as Record<string, unknown> | null) ?? null,
        entityType: r.entityType,
        entityId: r.entityId,
        itemCount: r.itemCount,
        actorLabel: r.actorLabel,
        createdAt: r.createdAt,
        read:
          r.reads.some((x) => x.readAt !== null) ||
          (cursorDate !== null && r.createdAt <= cursorDate),
      })),
    };
  }

  /**
   * Bulk "mark read" — the table's row-selection action. ONE multi-row upsert,
   * the set-based sibling of `markRead`. `ids` is capped by the resolver.
   */
  async markManyRead(userId: bigint, eventIds: bigint[]): Promise<void> {
    if (eventIds.length === 0) return;
    const values = eventIds.map(() => '(?, ?, NOW())').join(', ');
    await this.db.$executeRawUnsafe(
      `INSERT INTO notification_reads (user_id, event_id, read_at)
       VALUES ${values}
       ON DUPLICATE KEY UPDATE read_at = NOW()`,
      ...eventIds.flatMap((id) => [userId, id]),
    );
  }

  /** Bulk "clear" — set-based sibling of `dismiss`. Never deletes an event. */
  async dismissMany(userId: bigint, eventIds: bigint[]): Promise<void> {
    if (eventIds.length === 0) return;
    const values = eventIds.map(() => '(?, ?, NOW(), NOW())').join(', ');
    await this.db.$executeRawUnsafe(
      `INSERT INTO notification_reads (user_id, event_id, read_at, dismissed_at)
       VALUES ${values}
       ON DUPLICATE KEY UPDATE dismissed_at = NOW()`,
      ...eventIds.flatMap((id) => [userId, id]),
    );
  }

  /**
   * Both arms, with each arm's parameters assembled next to its own SQL.
   *
   * Verbose on purpose. A bind-order bug in a query built from two variable
   * fragments does not throw — it silently filters on the wrong value, and the
   * symptom is somebody seeing somebody else's notifications.
   */
  private async candidateIds(
    userId: bigint,
    keys: string[],
    o: {
      take: number;
      cursor: string | null;
      /**
       * Section PREFIXES to keep — `['order']`, `['product','sku']`, the whole
       * "system" tab's five. Filtered in SQL, NOT after the fetch: the panel's
       * tab badge is a server count, so its tab CONTENT has to be the server's
       * answer too, or a tab reads "26" over an empty list until the user hunts
       * for the rows with "Load more".
       */
      sections: string[] | null;
      muted: NotificationType[];
      /**
       * "Clear all" watermark (039). Every event at or before it is hidden
       * outright — passed by ALL callers (feed, bell, page), because a cleared
       * feed must read as cleared everywhere, not just in the list.
       */
      dismissedCursorAt?: Date | null;
      /**
       * The full-page screen's extra narrows. The feed and the bell pass none
       * of these, so their query is byte-for-byte what it was — this is ONE
       * visibility query with optional predicates, never a second copy of the
       * two-arm audience rule (see the note on `unreadCount`).
       */
      search?: string | null;
      /** Half-open [gte, lt) on `created_at`, on TOP of the retention floor. */
      gte?: Date | null;
      lt?: Date | null;
      /**
       * Bell / tab-pill path only. Pushes the UNREAD test INTO the SQL so a
       * `LIMIT 100` returns 100 genuinely-unread rows — not "100 newest, then
       * filter", which under-counts the moment any of the newest 100 are read
       * while hundreds more sit unread below them. `readCursorAt` is the
       * "mark all read" watermark; anything at or before it counts as read.
       */
      unreadOnly?: boolean;
      readCursorAt?: Date | null;
    },
  ): Promise<bigint[]> {
    const filters = (alias: string): { sql: string; params: unknown[] } => {
      const parts: string[] = [
        `${alias}.created_at >= (NOW() - INTERVAL ? DAY)`,
      ];
      const p: unknown[] = [RETENTION_DAYS];
      if (o.cursor) {
        parts.push(`${alias}.id < ?`);
        p.push(BigInt(o.cursor));
      }
      if (o.sections && o.sections.length > 0) {
        parts.push(
          `(${o.sections.map(() => `${alias}.type LIKE ?`).join(' OR ')})`,
        );
        p.push(...o.sections.map((s) => `${s}.%`));
      }
      if (o.dismissedCursorAt) {
        parts.push(`${alias}.created_at > ?`);
        p.push(o.dismissedCursorAt);
      }
      if (o.unreadOnly) {
        if (o.readCursorAt) {
          parts.push(`${alias}.created_at > ?`);
          p.push(o.readCursorAt);
        }
        parts.push(
          `NOT EXISTS (SELECT 1 FROM notification_reads nru
                        WHERE nru.event_id = ${alias}.id AND nru.user_id = ?
                          AND nru.read_at IS NOT NULL)`,
        );
        p.push(userId);
      }
      if (o.search) {
        // Spans the two rendered-at-write-time text columns. `title` is
        // VARCHAR(191) and `body` VARCHAR(500); a leading-wildcard LIKE cannot
        // use an index, but this runs only against the id set the two-arm scan
        // already bounded, never the whole table.
        parts.push(`(${alias}.title LIKE ? OR ${alias}.body LIKE ?)`);
        const like = `%${o.search}%`;
        p.push(like, like);
      }
      if (o.gte) {
        parts.push(`${alias}.created_at >= ?`);
        p.push(o.gte);
      }
      if (o.lt) {
        parts.push(`${alias}.created_at < ?`);
        p.push(o.lt);
      }
      if (o.muted.length > 0) {
        parts.push(
          `${alias}.type NOT IN (${o.muted.map(() => '?').join(',')})`,
        );
        p.push(...o.muted);
      }
      parts.push(
        `NOT EXISTS (SELECT 1 FROM notification_reads nr
                      WHERE nr.event_id = ${alias}.id AND nr.user_id = ?
                        AND nr.dismissed_at IS NOT NULL)`,
      );
      p.push(userId);
      return { sql: parts.join(' AND '), params: p };
    };

    const sqls: string[] = [];
    const params: unknown[] = [];

    if (keys.length > 0) {
      const f = filters('e');
      sqls.push(
        `(SELECT e.id AS id FROM notification_events e
           WHERE e.audience_key IN (${keys.map(() => '?').join(',')})
             AND e.audience_owner_id IN (0, ?)
             AND ${f.sql}
           ORDER BY e.id DESC LIMIT ?)`,
      );
      params.push(...keys, userId, ...f.params, o.take);
    }

    // ARM 2 — the addressed arm. Driven by the (user_id, event_id) primary key,
    // so it is a range scan of one user's rows even when the table is huge.
    const f2 = filters('e2');
    sqls.push(
      `(SELECT e2.id AS id FROM notification_targets t
          JOIN notification_events e2 ON e2.id = t.event_id
         WHERE t.user_id = ?
           AND ${f2.sql}
         ORDER BY e2.id DESC LIMIT ?)`,
    );
    params.push(userId, ...f2.params, o.take);

    // UNION (not UNION ALL): an order event reaches a supervisor through BOTH
    // arms — they hold `orders.viewAll` and may also be the assigned agent —
    // and it must appear once. Deduplicating in SQL keeps the LIMIT honest;
    // deduplicating in JS would return a short page and look like the end of
    // the feed.
    const sql =
      sqls.length === 1
        ? `${sqls[0]} ORDER BY id DESC LIMIT ?`
        : `${sqls.join(' UNION ')} ORDER BY id DESC LIMIT ?`;
    params.push(o.take);

    const rows = await this.db.$queryRawUnsafe<{ id: bigint }[]>(
      sql,
      ...params,
    );
    return rows.map((r) => r.id);
  }

  /**
   * Unread count for the bell. Capped — see UNREAD_CAP.
   *
   * Exactly the `all` bucket of `unreadCounts()` — ONE implementation, so the
   * navbar bell and the panel's "All" pill can never disagree (they used to:
   * the bell scanned 100 rows, the pills 500, and the bell under-counted).
   */
  async unreadCount(userId: bigint): Promise<number> {
    return (await this.unreadCounts(userId)).all;
  }

  /**
   * Unread count, total and PER TAB, for the navbar bell and the offcanvas's
   * four pills. Whole-viewer totals — NOT a count of the loaded feed page, so
   * "Load more" never moves them.
   *
   * ONE scan of at most UNREAD_CAP+1 (= 100) rows that are ALREADY unread in
   * SQL (`unreadOnly` pushes the read test into the query). `all` is just how
   * many came back; hit the ceiling → the client renders "+99", otherwise it
   * shows the real number. Past 100 total unread the per-tab splits are of the
   * newest 100 only — deliberately: counting further is work nobody reads, and
   * `all` still correctly pins to the cap.
   *
   * Buckets mirror the panel's TABS: `product` folds in `sku.*`, `system` folds
   * in everything else (security, banner, collection, user).
   */
  async unreadCounts(userId: bigint): Promise<{
    all: number;
    order: number;
    product: number;
    system: number;
  }> {
    const cap = NotificationsService.UNREAD_CAP + 1;
    const empty = { all: 0, order: 0, product: 0, system: 0 };

    const keys = await this.audienceKeys(userId);
    const { muted, readCursorAt, dismissedCursorAt } = await this.prefs(userId);
    const ids = await this.candidateIds(userId, keys, {
      take: cap,
      cursor: null,
      sections: null,
      muted,
      dismissedCursorAt: dismissedCursorAt ? new Date(dismissedCursorAt) : null,
      unreadOnly: true,
      readCursorAt: readCursorAt ? new Date(readCursorAt) : null,
    });
    if (ids.length === 0) return empty;

    // The rows are already unread (filtered in SQL) — this fetch is only to
    // split them by section for the tab pills.
    const rows = await this.db.notificationEvent.findMany({
      where: { id: { in: ids } },
      select: { type: true },
    });

    const b = { ...empty };
    for (const r of rows) {
      b.all += 1;
      const prefix = r.type.split('.')[0];
      if (prefix === 'order') b.order += 1;
      else if (prefix === 'product' || prefix === 'sku') b.product += 1;
      else b.system += 1;
    }
    return {
      all: Math.min(b.all, cap),
      order: Math.min(b.order, cap),
      product: Math.min(b.product, cap),
      system: Math.min(b.system, cap),
    };
  }

  // ── Per-user state ─────────────────────────────────────────────────────────

  /**
   * Mark one row read. Upsert, because the row only exists once the user has
   * interacted — the absence of a row IS the unread state.
   */
  async markRead(userId: bigint, eventId: bigint): Promise<void> {
    // NOW(), not `new Date()`. See the note on markAllRead — every timestamp in
    // this system is generated by MySQL so that no two of them can disagree
    // about what time it is.
    await this.db.$executeRaw`
      INSERT INTO notification_reads (user_id, event_id, read_at)
      VALUES (${userId}, ${eventId}, NOW())
      ON DUPLICATE KEY UPDATE read_at = NOW()
    `;
  }

  /**
   * Mark ALL read — ONE row written, not one per notification.
   *
   * The watermark. A staff user with 4,000 unread would otherwise cost 4,000
   * inserts for a single click, and would cost them again next week. Moving a
   * timestamp is O(1) forever, and the feed treats anything older as read.
   */
  async markAllRead(userId: bigint): Promise<void> {
    // ─────────────────────────────────────────────────────────────────────────
    // NOW(), NOT `new Date()`. THIS LINE IS A BUG FIX, NOT A STYLE CHOICE.
    // ─────────────────────────────────────────────────────────────────────────
    // The watermark is compared against `notification_events.created_at`, and
    // that column is filled by MySQL's own `DEFAULT CURRENT_TIMESTAMP` — i.e.
    // the DATABASE SERVER'S local clock. Writing the watermark from Node sent a
    // UTC instant instead, and on a server running at UTC+3 the two disagreed
    // by three hours:
    //
    //     read_cursor_at   2026-08-29 05:47:44   (Node, UTC)
    //     created_at       2026-08-29 08:47:43   (MySQL, local)   ← same moment
    //
    // Every event therefore looked NEWER than the watermark, "Mark all read"
    // silently marked nothing, and the bell stayed lit. Nothing threw; the
    // feature just quietly did not work, and it would have behaved correctly on
    // any machine whose database happened to run in UTC — which is exactly how
    // this kind of bug reaches production.
    //
    // The rule this settles: a value compared against a database-generated
    // timestamp must itself be generated by the database. One clock, no
    // conversion, nothing to get wrong.
    await this.db.$executeRaw`
      INSERT INTO notification_prefs (user_id, read_cursor_at)
      VALUES (${userId}, NOW())
      ON DUPLICATE KEY UPDATE read_cursor_at = NOW()
    `;
    await this.cache.del(`notif:prefs:u${userId}`);
  }

  /** Clear one row from THIS user's feed. Never deletes the event. */
  async dismiss(userId: bigint, eventId: bigint): Promise<void> {
    await this.db.$executeRaw`
      INSERT INTO notification_reads (user_id, event_id, read_at, dismissed_at)
      VALUES (${userId}, ${eventId}, NOW(), NOW())
      ON DUPLICATE KEY UPDATE dismissed_at = NOW()
    `;
  }

  /**
   * Clear EVERYTHING from this user's feed — the watermark sibling of
   * `markAllRead`. One row, not one per event; the candidate scan then drops
   * every event with `created_at <= dismissed_cursor_at`. Newer arrivals are
   * unaffected. `NOW()` for the same reason as `markAllRead` — it is compared
   * against a database-generated `created_at`.
   */
  async dismissAll(userId: bigint): Promise<void> {
    await this.db.$executeRaw`
      INSERT INTO notification_prefs (user_id, dismissed_cursor_at)
      VALUES (${userId}, NOW())
      ON DUPLICATE KEY UPDATE dismissed_cursor_at = NOW()
    `;
    await this.cache.del(`notif:prefs:u${userId}`);
  }

  /**
   * Save the gear.
   *
   * Only types the user is ELIGIBLE for are storable. Not for security — the
   * feed query already cannot return an ineligible type — but so the stored
   * denylist stays meaningful: persisting "muted: user.registered" for a
   * merchant who could never receive it is a preference about nothing, and it
   * would resurface as a stray toggle the day their role changes.
   */
  async savePrefs(userId: bigint, muted: string[]): Promise<void> {
    const eligible = new Set(await this.eligibleTypes(userId));
    const clean = [...new Set(muted)].filter(
      (t): t is NotificationType =>
        t in AUDIENCE && eligible.has(t as NotificationType),
    );
    await this.db.notificationPref.upsert({
      where: { userId },
      create: { userId, mutedTypes: clean },
      update: { mutedTypes: clean },
    });
    await this.cache.del(`notif:prefs:u${userId}`);
  }

  /**
   * Which notification types this user can receive at all.
   *
   * This is what the settings offcanvas renders — and it is why an agent never
   * sees a "New user registered" toggle and a merchant never sees a products
   * one. The panel does not decide what to show; the same permission set that
   * decides what they receive decides what they can configure.
   *
   * The addressed arm is always eligible: every user can be named on an order.
   */
  async eligibleTypes(userId: bigint): Promise<NotificationType[]> {
    const perms = await this.authz.getEffectivePermissions(userId);
    return ALL_TYPES.filter((t) => {
      const spec = AUDIENCE[t];
      if (spec.addressed) return true;
      return spec.permission !== null && perms.has(spec.permission);
    });
  }

  /**
   * Retention sweep. Cold path — the retention timer, never a request.
   *
   * Deletes in bounded chunks rather than one statement: a single
   * `DELETE … WHERE created_at < ?` over two weeks of rows takes a lock long
   * enough to stall every bell open on the box, and the cascade to
   * `notification_reads`/`_targets` multiplies it. Chunking keeps each
   * transaction short and lets other work interleave (doctrine §5 — cold paths
   * may be slow, but they may not be disruptive).
   */
  async sweep(chunk = 5_000): Promise<number> {
    let total = 0;
    for (;;) {
      const n = await this.db.$executeRaw`
        DELETE FROM notification_events
         WHERE created_at < (NOW() - INTERVAL ${RETENTION_DAYS} DAY)
         LIMIT ${chunk}
      `;
      total += n;
      if (n < chunk) break;
    }
    if (total > 0) {
      NotificationsService.logger.log(
        `notification sweep removed ${total} row(s)`,
      );
    }
    return total;
  }

  // ── Retention timer ────────────────────────────────────────────────────────
  //
  // No `@nestjs/schedule` in this project — the pattern here is a plain
  // interval in the lifecycle hooks, the same as ActivityService and
  // CatalogCountsService. Every API instance runs it, so a Redis `setNx` lock
  // makes exactly one instance per interval do the DELETE; the rest no-op.

  private sweepInterval: ReturnType<typeof setInterval> | null = null;
  private sweepKickoff: ReturnType<typeof setTimeout> | null = null;
  private sweeping = false;

  /** Every 6h, offset ~4min past boot so a deploy storm doesn't all sweep at once. */
  private static readonly SWEEP_EVERY_MS = 6 * 60 * 60 * 1000;
  private static readonly SWEEP_FIRST_MS = 4 * 60 * 1000;

  onModuleInit(): void {
    this.sweepKickoff = setTimeout(
      () => void this.runSweep(),
      NotificationsService.SWEEP_FIRST_MS,
    );
    this.sweepInterval = setInterval(
      () => void this.runSweep(),
      NotificationsService.SWEEP_EVERY_MS,
    );
  }

  onModuleDestroy(): void {
    if (this.sweepKickoff) clearTimeout(this.sweepKickoff);
    if (this.sweepInterval) clearInterval(this.sweepInterval);
  }

  private async runSweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      // One winner per hour across the fleet. TTL < interval so a crash between
      // acquiring and finishing doesn't wedge the sweep until the next restart.
      const mine = await this.cache
        .setNx('notif:sweep:lock', String(Date.now()), 3_600)
        .catch(() => true); // Redis down ⇒ fail open: better a double DELETE than none.
      if (!mine) return;
      await this.sweep();
    } catch (e) {
      NotificationsService.logger.error(
        `notification sweep failed: ${(e as Error).message}`,
      );
    } finally {
      this.sweeping = false;
    }
  }
}
