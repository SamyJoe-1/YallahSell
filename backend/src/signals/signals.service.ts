import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AuthzService } from '../authz/authz.service';
import {
  SECTION_SPEC,
  SIGNAL_CAP,
  SIGNAL_RETENTION_DAYS,
  SIGNAL_SECTIONS,
  SIGNAL_WINDOW_HOURS,
  type SectionBadge,
  type SignalInput,
  type SignalSection,
} from './signals.types';

/** Anything with `$queryRaw`/`$executeRaw` — the client or a transaction of it. */
type Tx = Pick<
  CatalogPrismaService,
  '$queryRaw' | '$queryRawUnsafe' | '$executeRaw' | '$executeRawUnsafe'
>;

/**
 * The section counters. Producer and reader.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (doctrine §5.1 — every service states one)
 * ═════════════════════════════════════════════════════════════════════════════
 * NOT CACHED, deliberately, and this needs stating because a per-request
 * counter looks exactly like the thing you would cache.
 *
 * It is the same argument NotificationsService writes down for `unreadCount`,
 * and it holds harder here:
 *
 *   A shared version namespace would be bumped by EVERY arrival — which at
 *   order volume is constant — so every user's key would orphan before it was
 *   read a second time. That is a Redis write per event plus a permanent miss:
 *   strictly more work than not caching, in exchange for a counter that is
 *   sometimes wrong.
 *
 *   And the query it would be protecting is already O(1): ONE statement, up to
 *   three index range scans, each stopped by `LIMIT SIGNAL_CAP + 1` after at
 *   most 100 entries of `idx_signal_window`. That does not change at 10 million
 *   rows, which is the only property that matters. Caching it would trade a
 *   bounded index walk for a network hop and an invalidation problem.
 *
 * The one thing that IS cached is the caller's permission set, and it already
 * was — `AuthzService.getEffectivePermissions` is a Redis GET.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * FAILURE POSTURE
 * ═════════════════════════════════════════════════════════════════════════════
 * `record()` never throws. A badge counter must never be the reason a user
 * failed to register or a merchant failed to save a product — the business
 * operation has already succeeded by the time it runs, and the only correct
 * response to a failure is to log it loudly and continue. Same posture as
 * `NotificationsService.emit`, for the same reason.
 */
@Injectable()
export class SignalsService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(SignalsService.name);

  /** Daily. Rows past the 2-day window are invisible anyway; this reclaims them. */
  private static readonly SWEEP_MS = 86_400_000;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly authz: AuthzService,
  ) {}

  onModuleInit(): void {
    const run = (): void => {
      this.sweep().catch((err: Error) =>
        SignalsService.logger.error(`signal sweep failed: ${err.message}`),
      );
    };
    run();
    this.timer = setInterval(run, SignalsService.SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ── Produce ────────────────────────────────────────────────────────────────

  /**
   * Record an arrival THE CALLER HAS ALREADY ESTABLISHED IS EXTERNAL.
   *
   * Use this where the emit site holds the answer for free — a sign-up has no
   * actor at all, and `adminSaveProduct` has already resolved `isMerchant` to
   * decide which half of the mutation to run. Asking the permission service
   * again there would be a second, later answer to a question already answered.
   *
   * `INSERT IGNORE` against `uq_signal_entity`: a retried webhook, a re-run
   * import or a double-submitted form records the arrival ONCE. Without that,
   * the badge is the one number in the platform that drifts upward silently and
   * can never be reconciled against anything.
   *
   * Optionally takes a transaction, so an emit site that wants the signal to
   * live or die with its business write can hand one in. Nothing does today —
   * every current site records AFTER its own commit, because a badge counting a
   * rolled-back row is a smaller problem than a rollback that fails because of
   * a badge.
   */
  async record(
    section: SignalSection,
    input: SignalInput,
    tx?: Tx,
  ): Promise<void> {
    try {
      const db = tx ?? this.db;
      await db.$executeRaw`
        INSERT IGNORE INTO section_signal
          (section, entity_id, label, origin, actor_id, owner_id, item_count)
        VALUES
          (${section}, ${String(input.entityId)}, ${input.label?.slice(0, 191) ?? null},
           ${input.origin}, ${input.actorId ?? null}, ${input.ownerId ?? null},
           ${Math.max(1, input.itemCount ?? 1)})
      `;
    } catch (e) {
      SignalsService.logger.error(
        `section signal "${section}" failed to record: ${(e as Error).message}`,
      );
    }
  }

  /**
   * Record only if the actor did NOT act with the section's staff grant.
   *
   * This is the door for emit sites that do not already know — chiefly the
   * order paths, where the same service method serves the staff form today and
   * an integration tomorrow. `actorId == null` means nobody signed in did this
   * (a webhook), which is external by definition and costs no lookup at all.
   *
   * Returns whether a signal was recorded, so a caller can log the decision.
   */
  async recordIfExternal(
    section: SignalSection,
    actorId: bigint | null | undefined,
    input: Omit<SignalInput, 'actorId'>,
  ): Promise<boolean> {
    try {
      if (actorId != null) {
        const perms = await this.authz.getEffectivePermissions(actorId);
        const isStaff = SECTION_SPEC[section].staffGrants.some((g) =>
          perms.has(g),
        );
        if (isStaff) return false;
      }
      await this.record(section, { ...input, actorId: actorId ?? null });
      return true;
    } catch (e) {
      SignalsService.logger.error(
        `section signal "${section}" gate failed: ${(e as Error).message}`,
      );
      return false;
    }
  }

  // ── Read ───────────────────────────────────────────────────────────────────

  /**
   * The counters this viewer may see.
   *
   * A section the viewer has no audience grant for is ABSENT from the result,
   * not zero. Zero says "nothing new"; absent says "this counter is not yours",
   * and the client renders nothing for it rather than a permanent 0.
   *
   * ── Why this is one statement and not three ───────────────────────────────
   * Three round trips for three integers is three times the latency for the
   * same work, on a query that runs on every dashboard page load. The UNION ALL
   * costs MySQL nothing extra — each arm is its own independent capped range
   * scan, exactly as it would be on its own.
   *
   * ── Why the window is computed in SQL ─────────────────────────────────────
   * `NOW() - INTERVAL 48 HOUR`, not a JS `Date`. `created_at` is filled by the
   * database's own CURRENT_TIMESTAMP, so anything compared against it must come
   * from the same clock. Sending a UTC instant from Node against a MySQL server
   * running at UTC+3 is a three-hour error that throws nothing and silently
   * shows the wrong number — that exact bug has already been fixed once in this
   * codebase (see NotificationsService.markAllRead) and the rule it settled
   * applies here unchanged.
   *
   * ── Why there is NO `ORDER BY` ────────────────────────────────────────────
   * The first version had `ORDER BY section, created_at, id` — the index's own
   * order, added defensively so the LIMIT would be deterministic. EXPLAIN
   * against a loaded table said otherwise:
   *
   *   with    ORDER BY   range + Using index + **Using filesort**   ~250ms
   *   without ORDER BY   range + Using index                        ~15ms
   *
   * MariaDB materialises and sorts the WHOLE matching range before applying
   * the LIMIT, so the ORDER BY turned a 100-row walk into a 96,000-row sort —
   * it destroyed the exact property (a capped, bounded read) the LIMIT is here
   * to provide. And it bought nothing: the rows are COUNTED, never returned, so
   * WHICH 100 come back cannot be observed. Measured on 300k rows / 96k inside
   * the window; see scripts/signals-smoke.mjs, which asserts the plan so this
   * cannot silently regress.
   *
   * ── Why `FORCE INDEX`, which is normally a smell ──────────────────────────
   * Because the optimizer demonstrably picks a catastrophic alternative, and it
   * picks it based on how fresh the table statistics happen to be.
   *
   * `uq_signal_entity (section, entity_id)` — the IDEMPOTENCY key — also starts
   * with `section`, so it is a legal `ref` access path for `section = ?`. It is
   * ordered by `entity_id`, which has no relationship to time, so the LIMIT
   * cannot exit early: it scans the section. On the worst realistic shape
   * (300,000 rows in a section, only 3 of them inside the 48h window — i.e. a
   * quiet week after a busy one) the two plans measured:
   *
   *     idx_signal_window   ~0ms   (indistinguishable from `SELECT 1`)
   *     uq_signal_entity  2,106ms
   *
   * A ~2000× regression, silent, triggered by nothing more than an ANALYZE. It
   * was not hypothetical either — the optimizer chose the unique index during a
   * smoke run, right after a bulk insert had left the statistics stale, which
   * is exactly the state a production table is in after an import.
   *
   * ── Why the hint names TWO indexes, and why that is not hedging ──────────
   * Because this query has two legitimate shapes, decided by the watermark, and
   * measured on the same 300k-row table (net of client overhead):
   *
   *                                nothing new    everything new
   *     FORCE (idx_signal_window)      93ms            0ms
   *     FORCE (PRIMARY, idx)            0ms            0ms
   *     no hint                         0ms            5ms   ← and 2,106ms
   *                                                            when the stats
   *                                                            go stale
   *
   * When the viewer has acknowledged everything — WHICH IS THE COMMON CASE, on
   * most page loads there is nothing new — `id > seen_id` is a tight range at
   * the very end of the PRIMARY KEY and answers in one dive. Forcing the window
   * index instead makes that case walk the whole 48h range to find nothing, and
   * the first version of this hint did exactly that: it fixed the rare disaster
   * and pessimised the ordinary path by 93ms.
   *
   * So the hint is a WHITELIST of the two correct plans, not a single choice.
   * The optimizer still picks between them per query, which is the one decision
   * it makes well here; it simply may no longer reach for the idempotency key.
   * `IGNORE INDEX (uq_signal_entity)` measures the same today and was rejected
   * for being a blacklist — it would silently admit the next index somebody
   * adds to this table.
   *
   * And if either index is ever dropped, the query fails loudly instead of
   * quietly taking two seconds on every dashboard page load.
   */
  async badges(userId: bigint): Promise<SectionBadge[]> {
    const perms = await this.authz.getEffectivePermissions(userId);
    const visible = SIGNAL_SECTIONS.filter((s) =>
      perms.has(SECTION_SPEC[s].audience),
    );
    if (visible.length === 0) return [];

    // Every fragment below is parameterised, and `visible` is a filtered subset
    // of a compile-time constant — no caller-supplied string reaches the SQL.
    const arms = visible.map(
      () => `
      (SELECT ? AS section, COUNT(*) AS n FROM (
         SELECT 1 FROM section_signal s FORCE INDEX (PRIMARY, idx_signal_window)
          WHERE s.section = ?
            AND s.created_at > (NOW() - INTERVAL ? HOUR)
            AND s.id > COALESCE(
                  (SELECT seen_id FROM section_signal_seen
                    WHERE user_id = ? AND section = ?), 0)
          LIMIT ?
       ) t)`,
    );
    const params: unknown[] = [];
    for (const s of visible) {
      params.push(s, s, SIGNAL_WINDOW_HOURS, userId, s, SIGNAL_CAP + 1);
    }

    const rows = await this.db.$queryRawUnsafe<
      { section: string; n: bigint | number }[]
    >(arms.join(' UNION ALL '), ...params);

    const byKey = new Map(rows.map((r) => [r.section, Number(r.n)]));
    return visible.map((section) => {
      const count = byKey.get(section) ?? 0;
      return {
        section,
        count: Math.min(count, SIGNAL_CAP + 1),
        capped: count > SIGNAL_CAP,
      };
    });
  }

  // ── Per-user state ─────────────────────────────────────────────────────────

  /**
   * "I saw it." Moves this user's watermark for ONE section to the newest
   * signal that exists right now.
   *
   * ONE row written, updated in place — never one row per acknowledged item.
   * Clearing 4,000 arrivals costs the same single statement as clearing one,
   * and costs the same again next month.
   *
   * `MAX(id)` is read inside the same statement as the write, so there is no
   * read-then-write window in application code for a concurrent dismiss to
   * interleave with. Two tabs clicking at once both land on the same id.
   *
   * Returns false when the viewer has no audience grant for the section — a
   * caller may not acknowledge a counter they are not allowed to see, and
   * refusing here is what keeps `section` from being a way to write rows into
   * state for a section that is none of their business.
   */
  async dismiss(userId: bigint, section: SignalSection): Promise<boolean> {
    const perms = await this.authz.getEffectivePermissions(userId);
    if (!perms.has(SECTION_SPEC[section].audience)) return false;

    // ─────────────────────────────────────────────────────────────────────────
    // `MAX(id)` OVER THE WHOLE TABLE, **NOT** `WHERE section = ?`.
    // ─────────────────────────────────────────────────────────────────────────
    // This looks like a bug and is the opposite. The section-scoped version was
    // the first thing written and it is O(rows in the section):
    //
    //     SELECT MAX(id) ... WHERE section = ?
    //       → ref on idx_signal_window(section, created_at, id)
    //       → `id` is the THIRD column, so MySQL cannot answer with an index
    //         dive; it walks every entry for that section to find the largest.
    //       → measured at 445ms on 300k rows. One click, half a second, and it
    //         gets worse every day the table grows.
    //
    // Unscoped, `MAX(id)` is a single dive on the PRIMARY KEY — "Select tables
    // optimized away", constant time forever.
    //
    // And it is EXACTLY as correct, because ids are a single global monotonic
    // sequence:
    //   · every signal that exists in THIS section right now has id ≤ the
    //     global max, so all of them are acknowledged — which is what "I saw
    //     it" means;
    //   · every signal recorded AFTER this statement gets a larger id, so
    //     nothing future is swallowed.
    // The watermark is a position in the sequence, not a count of this
    // section's rows, and the sequence is shared. Scoping it bought nothing and
    // cost the whole operation's complexity class.
    //
    // NOW() and MAX(id) both come from the database — see the class docblock.
    //
    // GREATEST on the update, never a plain assignment: two tabs dismissing out
    // of order, or a retried mutation arriving late, must not be able to move
    // the watermark BACKWARDS and resurrect a counter the user already cleared.
    await this.db.$executeRaw`
      INSERT INTO section_signal_seen (user_id, section, seen_id, seen_at)
      SELECT ${userId}, ${section},
             COALESCE((SELECT MAX(id) FROM section_signal), 0),
             NOW()
      ON DUPLICATE KEY UPDATE
        seen_id = GREATEST(seen_id, VALUES(seen_id)),
        seen_at = NOW()
    `;
    return true;
  }

  // ── Maintenance ────────────────────────────────────────────────────────────

  /**
   * Retention sweep. Cold path — a nightly job, never a request.
   *
   * Chunked, for the reason spelled out on NotificationsService.sweep: one
   * unbounded DELETE over a week of rows holds a lock long enough to stall
   * every dashboard load on the box. Cold paths may be slow; they may not be
   * disruptive.
   */
  async sweep(chunk = 5_000): Promise<number> {
    let total = 0;
    for (;;) {
      const n = await this.db.$executeRaw`
        DELETE FROM section_signal
         WHERE created_at < (NOW() - INTERVAL ${SIGNAL_RETENTION_DAYS} DAY)
         LIMIT ${chunk}
      `;
      total += n;
      if (n < chunk) break;
    }

    // WATERMARKS BELONGING TO ACCOUNTS THAT NO LONGER EXIST.
    //
    // `section_signal_seen` has no FK to `users` — deliberately, so a badge can
    // never take a lock on the users table (see the migration) — which means a
    // deleted account leaves its row behind. Each is 24 bytes and nothing ever
    // reads it, but "nothing ever reads it" is how a table grows forever, and
    // the migration's own comment already promised the sweep would take care of
    // it. Making that true rather than leaving a comment that lies.
    //
    // A NOT EXISTS against the primary key, driven off this table's own PK
    // scan. It is a cold path — nightly, at the low-traffic hour, on a table
    // holding one row per user per section (hundreds, not millions).
    const orphans = await this.db.$executeRaw`
      DELETE s FROM section_signal_seen s
       WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.user_id)
    `;

    if (total > 0 || orphans > 0) {
      SignalsService.logger.log(
        `section signal sweep removed ${total} signal row(s) and ` +
          `${orphans} orphaned watermark(s)`,
      );
    }
    return total;
  }
}
