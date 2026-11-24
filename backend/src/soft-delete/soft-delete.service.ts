import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { deadKey } from '../integrations/webhook.shield';
import { OrderMoneyRollupService } from '../orders/order-money-rollup.service';
import { ClientStatsService } from '../clients/client-stats.service';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AdminReadCacheService } from '../admin/admin.read-cache.service';
import { merchantRef } from '../common/merchant-ref';
import { ActivityService } from '../activity/activity.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import {
  CASCADE_PLANS,
  type CascadePlan,
  type CascadeStep,
  type DbTarget,
  type EntityKey,
} from './cascade-plan';
import {
  classifyEdges,
  foldForeignKeys,
  FK_QUERY,
  purgeOrder,
  type ForeignKey,
} from './fk-graph';
import {
  AGENT_PERF_CACHE_NS,
  INSIGHTS_CACHE_NS,
  ORDER_COUNTS_NS,
  ORDER_DOC_NS,
  ORDER_LIST_NS,
  REPORTS_CACHE_NS,
  SELL_CFG_NS,
  bumpOrderViews,
} from '../orders/orders.cache';

export interface StepCount {
  table: string;
  label: string;
  count: number;
}

/**
 * The Archive screen's page payload.
 *
 * Named rather than inlined on `listBatches` because the cached wrapper and
 * its loader must agree on it exactly — two copies of a 20-field literal is
 * one copy that drifts.
 */
export interface ArchiveBatchPage {
  rows: Array<{
    id: string;
    rootType: string;
    rootId: string;
    rootLabel: string | null;
    steps: StepCount[];
    totalRows: number;
    actorName: string | null;
    createdAt: string;
    restoredAt: string | null;
    purgedAt: string | null;
    purgedRows: number;
  }>;
  pageInfo: {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
    from: number;
    to: number;
    clamped: boolean;
  };
}

export interface DeletePreview {
  entity: EntityKey;
  id: string;
  label: string | null;
  steps: StepCount[];
  total: number;
  /** Non-null when the entity may not be archived at all. */
  blocked: string | null;
}

export interface ArchiveResult {
  batchId: string;
  total: number;
  steps: StepCount[];
}

export interface RestoreResult {
  batchId: string;
  total: number;
  steps: StepCount[];
  /**
   * Rows the batch claims but that no longer carry its stamp — something else
   * changed them in between. Surfaced rather than swallowed.
   */
  drift: string[];
}

/** A single executable statement: SQL plus its positional parameters. */
interface Bound {
  sql: string;
  params: unknown[];
}

export interface PurgeBlocker {
  /** Human sentence naming what still points at the rows. */
  message: string;
  table: string;
  column: string;
  count: number;
}

export interface PurgePreview {
  batchId: string;
  rootLabel: string | null;
  rootType: string;
  /** Rows carrying this batch's stamp, per table, right now. */
  steps: StepCount[];
  total: number;
  /**
   * Rows the DATABASE will destroy on its own via ON DELETE CASCADE, which the
   * batch never stamped and the archive never mentioned.
   */
  collateral: StepCount[];
  /** Non-empty ⇒ the purge is refused. */
  blockers: PurgeBlocker[];
}

export interface PurgeResult {
  batchId: string;
  total: number;
  steps: StepCount[];
}

/**
 * One entry in a bulk restore / bulk purge report.
 *
 * The batches in a bulk call are UNRELATED — different roots, different
 * sections, different owners — so they succeed or fail independently. A single
 * blocked country must not sink the four banners selected alongside it. `error`
 * carries the refusal sentence for the ones that did not run.
 */
export interface BulkOpResult {
  batchId: string;
  ok: boolean;
  total: number;
  drift: string[];
  error: string | null;
}

export interface BulkOpSummary {
  results: BulkOpResult[];
  ok: number;
  failed: number;
  /** Rows restored / destroyed across every batch that succeeded. */
  totalRows: number;
}

/**
 * Cascading soft delete and exact restore.
 *
 * The contract, in one line: **archiving stamps every affected row with one
 * batch id; restoring un-stamps exactly that batch and nothing else.**
 *
 * Read `cascade-plan.ts` first — it holds the two invariants every predicate
 * obeys and the reasoning behind each cascade edge. This file is the engine
 * that executes those plans; the judgement lives there, the mechanics live here.
 *
 * WHY NOT A PRISMA MIDDLEWARE / CLIENT EXTENSION for the writes:
 *   A `$extends` hook that rewrites `delete` into `update` is a popular shape
 *   and it cannot express any of this. It sees one model at a time, has no
 *   concept of a batch, and would turn a country delete into an N+1 storm of
 *   per-row updates. Each step below is ONE indexed UPDATE, so archiving a
 *   country with 300 SKUs costs six statements, not three hundred.
 *
 * CONCURRENCY (CLAUDE.md §5):
 *   Every archive and every restore runs inside a transaction on its database,
 *   and every UPDATE is an atomic conditional — `... AND deleted_at IS NULL` on
 *   the way down, `... WHERE deleted_batch = ?` on the way back. Two admins
 *   archiving the same country in the same millisecond therefore cannot
 *   double-stamp: the second UPDATE matches zero rows because the first already
 *   moved them out of `deleted_at IS NULL`. No row is ever read-then-written.
 */
@Injectable()
export class SoftDeleteService {
  private static readonly logger = new Logger(SoftDeleteService.name);

  constructor(
    private readonly auth: PrismaService,
    private readonly catalog: CatalogPrismaService,
    private readonly cache: CacheService,
    // Fire-and-forget audit. ActivityModule is @Global, so this needs no import
    // in SoftDeleteModule — and `record()` returns void, so no archive can ever
    // be slowed down or failed by the trail that describes it.
    private readonly activity: ActivityService,
    private readonly reads: AdminReadCacheService,
    private readonly storefront: StorefrontPublisherService,
    private readonly orderMoney: OrderMoneyRollupService,
    private readonly clientStats: ClientStatsService,
  ) {}

  // ── SQL binding ────────────────────────────────────────────────────────────

  /**
   * Turn a plan's `:root` / `:batch` placeholders into positional `?` params.
   *
   * Table names are interpolated directly, which is safe ONLY because they come
   * from CASCADE_PLANS — a frozen set of literals in this repository. No value
   * derived from a request ever reaches string interpolation; ids and batch ids
   * are always bound.
   */
  private bind(where: string, root: string | number, batch: string | null): Bound {
    const params: unknown[] = [];
    const sql = where.replace(/:root|:batch/g, (token) => {
      if (token === ':root') {
        params.push(root);
      } else {
        if (batch === null) {
          throw new Error('step references :batch outside an archive run');
        }
        params.push(batch);
      }
      return '?';
    });
    return { sql, params };
  }

  private client(db: DbTarget): PrismaService | CatalogPrismaService {
    return db === 'auth' ? this.auth : this.catalog;
  }

  private plan(entity: EntityKey): CascadePlan {
    return CASCADE_PLANS[entity];
  }

  // ── Preview ────────────────────────────────────────────────────────────────

  /**
   * What would this delete take down? Drives the confirmation dialog, so the
   * admin sees "40 products, 300 SKUs" BEFORE agreeing rather than after.
   *
   * Steps needing `:batch` are skipped: they describe consequences of steps that
   * have not run, so no honest count exists for them yet. They are reported as
   * an estimate of 0 rather than guessed at.
   */
  async preview(entity: EntityKey, id: string): Promise<DeletePreview> {
    const plan = this.plan(entity);
    const rootClient = this.client(plan.db);

    const rootRows = await rootClient.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${plan.labelColumn} AS label, deleted_at FROM \`${plan.table}\` WHERE id = ? LIMIT 1`,
      id,
    );
    if (rootRows.length === 0) {
      throw new NotFoundException(`${plan.label} ${id} does not exist.`);
    }
    if (rootRows[0].deleted_at !== null) {
      throw new BadRequestException(`${plan.label} is already archived.`);
    }

    const blocked = await this.blockedReason(plan, id);

    const steps: StepCount[] = [{ table: plan.table, label: plan.label, count: 1 }];
    for (const step of plan.steps) {
      if (step.requiresBatch) {
        steps.push({ table: step.table, label: step.label, count: 0 });
        continue;
      }
      const { sql, params } = this.bind(step.where, id, null);
      const rows = await this.client(step.db).$queryRawUnsafe<Array<{ n: bigint }>>(
        `SELECT COUNT(*) AS n FROM \`${step.table}\` WHERE (${sql}) AND deleted_at IS NULL`,
        ...params,
      );
      steps.push({ table: step.table, label: step.label, count: Number(rows[0].n) });
    }

    // Coerced, never cast. Two plans (`lane`, `offer`) have no name column and
    // use `id` as their label, which arrives as a BigInt — and `root_label` is a
    // VARCHAR, so handing Prisma the raw value threw a validation error and made
    // those two entities unarchivable. A cast would have compiled and failed the
    // same way at runtime; the driver's type is not this code's to assume.
    const rawLabel = rootRows[0].label;
    return {
      entity,
      id,
      label: rawLabel === null || rawLabel === undefined ? null : String(rawLabel),
      steps,
      total: steps.reduce((a, s) => a + s.count, 0),
      blocked,
    };
  }

  private async blockedReason(plan: CascadePlan, id: string): Promise<string | null> {
    if (!plan.blockWhen) return null;
    const rows = await this.client(plan.db).$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) AS n FROM \`${plan.table}\` WHERE id = ? AND (${plan.blockWhen})`,
      id,
    );
    return Number(rows[0].n) > 0 ? (plan.blockReason ?? 'This record cannot be archived.') : null;
  }

  // ── Archive ────────────────────────────────────────────────────────────────

  /**
   * Archive `entity#id` and everything its plan says follows.
   *
   * CROSS-DATABASE ORDERING (only `user` needs it today):
   *   Two databases mean two transactions — MySQL has no XA here, so genuine
   *   atomicity across both is not available and pretending otherwise would be
   *   the actual bug. The ordering is chosen so that every failure leaves a
   *   RECOVERABLE state rather than an untraceable one:
   *
   *     1. write the batch row first  → every stamp that follows is traceable
   *     2. catalog steps
   *     3. auth steps + the root itself
   *
   *   A crash after (2) leaves catalog rows stamped with a batch that exists and
   *   is restorable — `restore(batchId)` undoes them cleanly. The reverse order
   *   would leave stamped rows belonging to no batch, which nothing could ever
   *   find again. On failure we run that compensation immediately.
   */
  /**
   * Stamp ONE root and its whole cascade under an already-created `batchId`.
   *
   * Extracted so the single and the bulk archive share the exact same
   * three-stage ordering (catalog tx → auth tx → root last) — a second copy of
   * that ordering is a second place for the cross-database recovery guarantee
   * to rot. Returns the per-table counts; the caller owns the batch row, the
   * activity entry and the compensation.
   */
  private async stampRoot(
    entity: EntityKey,
    id: string,
    batchId: string,
    actor: bigint | null,
  ): Promise<StepCount[]> {
    const plan = this.plan(entity);
    const counts: StepCount[] = [];
    const stamp = (table: string, where: string): string =>
      `UPDATE \`${table}\` SET deleted_at = NOW(), deleted_by = ?, deleted_batch = ? ` +
      `WHERE (${where}) AND deleted_at IS NULL`;

    const catalogSteps = plan.steps.filter((s) => s.db === 'catalog');
    if (catalogSteps.length > 0) {
      await this.catalog.$transaction(async (tx) => {
        for (const step of catalogSteps) {
          const { sql, params } = this.bind(step.where, id, batchId);
          const n = await tx.$executeRawUnsafe(
            stamp(step.table, sql),
            actor,
            batchId,
            ...params,
          );
          counts.push({ table: step.table, label: step.label, count: n });
        }
      });
    }

    const authSteps = plan.steps.filter((s) => s.db === 'auth');
    await this.auth.$transaction(async (tx) => {
      for (const step of authSteps) {
        const { sql, params } = this.bind(step.where, id, batchId);
        const n = await tx.$executeRawUnsafe(
          stamp(step.table, sql),
          actor,
          batchId,
          ...params,
        );
        counts.push({ table: step.table, label: step.label, count: n });
      }
    });

    // The root last, so a partial failure never leaves a live parent whose
    // children are already gone — the state a user would read as data loss.
    const rootN = await this.client(plan.db).$executeRawUnsafe(
      stamp(plan.table, 'id = ?'),
      actor,
      batchId,
      id,
    );
    counts.push({ table: plan.table, label: plan.label, count: rootN });
    return counts;
  }

  async archive(entity: EntityKey, id: string, actorId: bigint | null): Promise<ArchiveResult> {
    const plan = this.plan(entity);
    const pre = await this.preview(entity, id);
    if (pre.blocked) throw new BadRequestException(pre.blocked);

    const batchId = randomUUID();
    const actor = actorId ?? null;

    await this.auth.deletionBatch.create({
      data: {
        id: batchId,
        rootType: entity,
        rootId: String(id),
        rootLabel: pre.label,
        summaryJson: JSON.stringify(pre.steps),
        totalRows: 0,
        actorId: actor,
      },
    });

    try {
      const counts = await this.stampRoot(entity, id, batchId, actor);
      const total = counts.reduce((a, c) => a + c.count, 0);
      await this.auth.deletionBatch.update({
        where: { id: batchId },
        data: { summaryJson: JSON.stringify(counts), totalRows: total },
      });
      await this.invalidate(entity, id);

      this.activity.record({
        action: `${entity}.archived` as `${string}.archived`,
        entityType: entity,
        entityId: id,
        entityLabel: pre.label,
        summary: `Archived ${plan.label.toLowerCase()} "${pre.label ?? id}" (${total} row(s))`,
        actorId: actor,
        // The batch id is the ONLY handle a restore can be issued against, so
        // it belongs in the audit row rather than only in the archive screen.
        diff: { batch: [null, batchId] },
      });

      SoftDeleteService.logger.log(
        `archived ${entity}#${id} as batch ${batchId} — ${total} row(s)`,
      );
      return { batchId, total, steps: counts };
    } catch (e) {
      // Compensate: un-stamp whatever this batch managed to touch, then mark the
      // registry row restored so a half-finished cascade never shows up in the
      // Archive UI as something the admin could "restore".
      SoftDeleteService.logger.error(
        `archive of ${entity}#${id} failed (batch ${batchId}) — compensating: ${(e as Error).message}`,
      );
      await this.unstampAll(batchId).catch((ce: unknown) =>
        SoftDeleteService.logger.error(
          `COMPENSATION FAILED for batch ${batchId} — manual cleanup required: ${(ce as Error).message}`,
        ),
      );
      throw e;
    }
  }

  /**
   * Archive SEVERAL roots of the same entity — as ONE BATCH PER ROOT.
   *
   * The shared bulk-action bar calls this when an admin ticks rows and picks
   * "Archive". It used to bundle the whole selection into a single
   * `deletion_batches` row; the owner rejected that outright. Bulk-archiving 17
   * products is 17 INDEPENDENT decisions — each product has its own subtree,
   * each can be restored or force-deleted on its own without orphaning
   * anything, and the person who did it wants to act on them one by one OR in
   * bulk, not as an all-or-nothing lump. So this is now a plain loop over
   * `archive()`: N roots ⇒ N batch rows ⇒ N rows on the Archive screen, each
   * with its own Restore / Delete-forever. "Do all 17 at once" is served by
   * `restoreMany` / `purgeMany` selecting those rows.
   *
   * (Bundling is still the right model for a CASCADE — one country plus its
   * offers/SKUs/lanes — because those children cannot be restored
   * independently. That is a single `archive()` call with one root, and is
   * unchanged.)
   *
   * Blocked rows fail the WHOLE gesture UP FRONT, named — nothing is archived
   * until every selected root has passed its preview, so a bulk archive never
   * half-completes because row 9 wasn't allowed. Cold path (§5): a sequential
   * loop over a handful of admin-selected ids is nowhere near a hot query.
   */
  async archiveMany(
    entity: EntityKey,
    ids: string[],
    actorId: bigint | null,
  ): Promise<{ batchIds: string[]; total: number }> {
    const uniq = [...new Set(ids.map((v) => String(v)))];
    if (uniq.length === 0) throw new BadRequestException('Nothing selected.');

    // Every root must be archivable before any row is touched.
    const previews = await Promise.all(uniq.map((id) => this.preview(entity, id)));
    const blocked = previews.find((p) => p.blocked);
    if (blocked) {
      throw new BadRequestException(
        `${blocked.label ?? blocked.id}: ${blocked.blocked}`,
      );
    }

    const batchIds: string[] = [];
    let total = 0;
    for (const id of uniq) {
      // Each call owns its own batch row, activity entry, cache bump and
      // compensation — a mid-loop failure leaves the roots already done as
      // valid, individually-restorable batches and throws.
      const res = await this.archive(entity, id, actorId);
      batchIds.push(res.batchId);
      total += res.total;
    }

    SoftDeleteService.logger.log(
      `bulk-archived ${uniq.length}×${entity} as ${batchIds.length} separate batches — ${total} row(s)`,
    );
    return { batchIds, total };
  }

  // ── Restore ────────────────────────────────────────────────────────────────

  /**
   * Replay one batch.
   *
   * `WHERE deleted_batch = ?` is the entire selection rule, and it is why this
   * is exact: a row archived by a different action carries a different id and is
   * untouched, no matter how closely related it is to what is coming back.
   *
   * Restoring a child whose parent is still archived is REFUSED, not warned
   * about. Allowing it produces exactly the state this system exists to
   * prevent — a live product hanging off an archived country — and the refusal
   * names the parent so the fix is obvious.
   */
  async restore(batchId: string, actorId: bigint | null): Promise<RestoreResult> {
    const batch = await this.auth.deletionBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new NotFoundException('That archive entry does not exist.');
    if (batch.restoredAt) throw new BadRequestException('This entry was already restored.');
    // Nothing carries the stamp any more — the rows are gone. Reported as its
    // own sentence rather than "restored 0 rows", which reads like success.
    if (batch.purgedAt) {
      throw new BadRequestException(
        'This entry was deleted for good — there is nothing left to restore.',
      );
    }

    const blocker = await this.restoreBlocker(batch.rootType, batch.rootId);
    if (blocker) throw new BadRequestException(blocker);

    const { counts, drift } = await this.unstampAll(batchId);

    await this.auth.deletionBatch.update({
      where: { id: batchId },
      data: { restoredAt: new Date(), restoredBy: actorId ?? null },
    });
    await this.invalidate(batch.rootType, batch.rootId);

    const total = counts.reduce((a, c) => a + c.count, 0);

    this.activity.record({
      action: `${batch.rootType}.restored` as `${string}.restored`,
      entityType: batch.rootType,
      entityId: batch.rootId,
      entityLabel: batch.rootLabel,
      summary: `Restored "${batch.rootLabel ?? batch.rootId}" (${total} row(s))`,
      actorId: actorId ?? null,
      // Drift is recorded on the audit row, not just returned to the caller:
      // "restored fewer rows than archived" is exactly the anomaly someone will
      // be looking for weeks later, and the API response is long gone by then.
      diff: drift.length ? { batch: [batchId, null], drift: [null, drift] } : { batch: [batchId, null] },
    });

    SoftDeleteService.logger.log(`restored batch ${batchId} — ${total} row(s)`);
    return { batchId, total, steps: counts, drift };
  }

  /**
   * Clear the batch stamp from every table that could carry it.
   *
   * Sweeps all tables in the plan rather than only the ones the batch reported,
   * because the compensation path calls this after a FAILURE, where the report
   * is exactly the thing that cannot be trusted. Each statement is an indexed
   * equality lookup on `idx_*_batch`, so scanning a table that holds none of
   * this batch's rows costs one index probe, not a table scan.
   */
  private async unstampAll(
    batchId: string,
  ): Promise<{ counts: StepCount[]; drift: string[] }> {
    const batch = await this.auth.deletionBatch.findUnique({ where: { id: batchId } });
    const plan = batch ? CASCADE_PLANS[batch.rootType as EntityKey] : undefined;
    if (!plan) return { counts: [], drift: [] };

    const targets = [
      ...plan.steps.map((s: CascadeStep) => ({ table: s.table, label: s.label, db: s.db })),
      { table: plan.table, label: plan.label, db: plan.db },
    ];

    const clear = (table: string): string =>
      `UPDATE \`${table}\` SET deleted_at = NULL, deleted_by = NULL, deleted_batch = NULL ` +
      `WHERE deleted_batch = ?`;

    const counts: StepCount[] = [];
    const byDb: Record<DbTarget, typeof targets> = { catalog: [], auth: [] };
    for (const t of targets) byDb[t.db].push(t);

    // The two clients are separate generated types, so a union of them has no
    // callable `$transaction`. Branching keeps each call on its concrete client
    // — the alternative, casting to `any`, would silently drop the type safety
    // on every raw statement below it.
    if (byDb.catalog.length > 0) {
      await this.catalog.$transaction(async (tx) => {
        for (const t of byDb.catalog) {
          const n = await tx.$executeRawUnsafe(clear(t.table), batchId);
          if (n > 0) counts.push({ table: t.table, label: t.label, count: n });
        }
      });
    }
    if (byDb.auth.length > 0) {
      await this.auth.$transaction(async (tx) => {
        for (const t of byDb.auth) {
          const n = await tx.$executeRawUnsafe(clear(t.table), batchId);
          if (n > 0) counts.push({ table: t.table, label: t.label, count: n });
        }
      });
    }

    // Compare against what the batch recorded. A shortfall means something
    // touched these rows in between; the restore still stands, but silence
    // about it would hide a real anomaly.
    const drift: string[] = [];
    if (batch?.summaryJson) {
      try {
        const expected = JSON.parse(batch.summaryJson) as StepCount[];
        for (const e of expected) {
          const got = counts.find((c) => c.table === e.table)?.count ?? 0;
          if (e.count > 0 && got !== e.count) {
            drift.push(`${e.label}: expected ${e.count}, restored ${got}`);
          }
        }
      } catch {
        // A malformed summary must never block a restore — it is a receipt,
        // not an authority.
      }
    }
    return { counts, drift };
  }

  /**
   * Refuse a restore that would produce a live row under an archived parent.
   *
   * Only the edges that can actually be inverted are checked. A country has no
   * parent, so restoring one is always safe; a product has two (its category and
   * the countries it is offered into), and either can still be archived.
   */
  private async restoreBlocker(rootType: string, rootId: string): Promise<string | null> {
    if (rootType === 'product') {
      const rows = await this.catalog.$queryRawUnsafe<Array<{ name: string }>>(
        `SELECT c.name_en AS name FROM products p
           JOIN categories c ON c.id = p.category_id
          WHERE p.id = ? AND c.deleted_at IS NOT NULL LIMIT 1`,
        rootId,
      );
      if (rows.length > 0) {
        return `Restore the category "${rows[0].name}" first — this product belongs to it and it is still archived.`;
      }
    }
    if (rootType === 'offer' || rootType === 'lane') {
      const table = rootType === 'offer' ? 'product_country_offers' : 'shipping_lanes';
      const col = rootType === 'offer' ? 'country_id' : 'to_country_id';
      const rows = await this.catalog.$queryRawUnsafe<Array<{ name: string }>>(
        `SELECT co.name_en AS name FROM \`${table}\` t
           JOIN countries co ON co.id = t.${col}
          WHERE t.id = ? AND co.deleted_at IS NOT NULL LIMIT 1`,
        rootId,
      );
      if (rows.length > 0) {
        return `Restore the country "${rows[0].name}" first — it is still archived.`;
      }
    }
    return null;
  }

  // ── Force delete (purge) ───────────────────────────────────────────────────
  //
  // The archive's second exit, and the only irreversible operation in this
  // application. Everything below exists to make it refuse rather than surprise.

  /** FK graph per database, read once per process. Purging is a cold path. */
  private fkCache: Partial<Record<DbTarget, ForeignKey[]>> = {};

  private async foreignKeys(db: DbTarget): Promise<ForeignKey[]> {
    const hit = this.fkCache[db];
    if (hit) return hit;
    const rows = await this.client(db).$queryRawUnsafe<
      Array<{
        constraint_name: string;
        child: string;
        child_column: string;
        parent: string;
        parent_column: string;
        delete_rule: string;
      }>
    >(FK_QUERY);
    const folded = foldForeignKeys(rows);
    this.fkCache[db] = folded;
    return folded;
  }

  /** The tables this batch's rows live in, grouped by database. */
  private purgeTables(plan: CascadePlan): Record<DbTarget, string[]> {
    const out: Record<DbTarget, string[]> = { catalog: [], auth: [] };
    for (const s of plan.steps) {
      if (!out[s.db].includes(s.table)) out[s.db].push(s.table);
    }
    if (!out[plan.db].includes(plan.table)) out[plan.db].push(plan.table);
    return out;
  }

  /**
   * What would a force delete actually destroy, and may it run at all?
   *
   * Three answers, and the dialog needs all three:
   *   • steps      — the batch's own rows, counted NOW rather than trusted from
   *                  the summary written at archive time.
   *   • collateral — rows the database will take via its own CASCADE edges. The
   *                  batch never stamped them, so no other part of this system
   *                  knows they are about to disappear.
   *   • blockers   — RESTRICT edges from LIVE rows outside the batch. Detected
   *                  here so the refusal is a sentence naming the table, rather
   *                  than a driver error thrown halfway through a transaction.
   */
  async purgePreview(batchId: string): Promise<PurgePreview> {
    const batch = await this.auth.deletionBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new NotFoundException('That archive entry does not exist.');
    if (batch.restoredAt) {
      throw new BadRequestException(
        'This entry was restored — its rows are live again and are no longer part of a batch. Archive it again to delete it for good.',
      );
    }
    if (batch.purgedAt) {
      throw new BadRequestException('This entry was already deleted for good.');
    }

    const plan = CASCADE_PLANS[batch.rootType as EntityKey];
    if (!plan) throw new BadRequestException(`Unknown section "${batch.rootType}".`);

    const tables = this.purgeTables(plan);
    const steps: StepCount[] = [];
    const collateral: StepCount[] = [];
    const blockers: PurgeBlocker[] = [];

    for (const db of ['catalog', 'auth'] as DbTarget[]) {
      if (tables[db].length === 0) continue;
      const client = this.client(db);
      const fks = await this.foreignKeys(db);
      const { blocking, collateral: cascading } = classifyEdges(tables[db], fks);

      for (const table of tables[db]) {
        const rows = await client.$queryRawUnsafe<Array<{ n: bigint }>>(
          `SELECT COUNT(*) AS n FROM \`${table}\` WHERE deleted_batch = ?`,
          batchId,
        );
        const count = Number(rows[0].n);
        if (count > 0) {
          steps.push({
            table,
            label: this.labelFor(plan, table),
            count,
          });
        }
      }

      // RESTRICT edges: anything still pointing at a row we are about to
      // destroy, that is not itself being destroyed in the same statement.
      for (const fk of blocking) {
        // A child inside the purge set is deleted first by `purgeOrder`, so it
        // can only block via rows that do NOT carry this batch's stamp.
        const childInSet = tables[db].includes(fk.child);
        const join = fk.childColumns
          .map((c, i) => `c.\`${c}\` = p.\`${fk.parentColumns[i]}\``)
          .join(' AND ');
        const stampFilter = childInSet
          ? 'AND (c.deleted_batch IS NULL OR c.deleted_batch <> ?) '
          : '';
        // Positional order follows the SQL: the parent's batch first, then the
        // child's exclusion when that clause is present.
        const params: unknown[] = childInSet ? [batchId, batchId] : [batchId];
        const rows = await client.$queryRawUnsafe<Array<{ n: bigint }>>(
          `SELECT COUNT(*) AS n FROM \`${fk.child}\` c
             JOIN \`${fk.parent}\` p ON ${join}
            WHERE p.deleted_batch = ? ${stampFilter}`,
          ...params,
        );
        const n = Number(rows[0].n);
        if (n > 0) {
          blockers.push({
            table: fk.child,
            column: fk.childColumns.join(', '),
            count: n,
            message:
              `${n} row(s) in \`${fk.child}\` still reference this data through ` +
              `${fk.constraint}. The database will refuse the delete until they are ` +
              `removed or repointed.`,
          });
        }
      }

      // CASCADE edges: counted, not blocked. This is the number that makes the
      // confirmation honest.
      for (const fk of cascading) {
        if (tables[db].includes(fk.child)) continue; // already counted as a step
        const join = fk.childColumns
          .map((c, i) => `c.\`${c}\` = p.\`${fk.parentColumns[i]}\``)
          .join(' AND ');
        const rows = await client.$queryRawUnsafe<Array<{ n: bigint }>>(
          `SELECT COUNT(*) AS n FROM \`${fk.child}\` c
             JOIN \`${fk.parent}\` p ON ${join}
            WHERE p.deleted_batch = ?`,
          batchId,
        );
        const n = Number(rows[0].n);
        if (n > 0) {
          collateral.push({ table: fk.child, label: fk.child, count: n });
        }
      }
    }

    return {
      batchId,
      rootLabel: batch.rootLabel,
      rootType: batch.rootType,
      steps,
      total: steps.reduce((a, s) => a + s.count, 0),
      collateral,
      blockers,
    };
  }

  /** The plan's own label for a table, falling back to the physical name. */
  private labelFor(plan: CascadePlan, table: string): string {
    if (table === plan.table) return plan.label;
    return plan.steps.find((s) => s.table === table)?.label ?? table;
  }

  /**
   * Destroy one batch's rows, permanently.
   *
   * ORDER IS DERIVED, NOT WRITTEN DOWN. `purgeOrder` topologically sorts the
   * batch's tables against the FKs actually installed in the database, children
   * first, so a schema change cannot leave a stale hand-maintained order behind
   * — the failure mode of which is a purge that half-completes and rolls back.
   *
   * Every statement is `DELETE ... WHERE deleted_batch = ?`. That predicate is
   * the entire selection rule, exactly as it is for restore: a row archived by
   * any other action carries a different id and is never touched, however
   * closely related it is to what is being destroyed.
   *
   * One transaction per database. Cross-database atomicity is not available
   * (see `archive`), and the ordering is the same for the same reason: catalog
   * first, auth last, so a failure leaves the auth-side root row still stamped
   * and still visible in the Archive rather than an orphaned catalog subtree
   * nothing can find.
   */
  async purge(batchId: string, actorId: bigint | null): Promise<PurgeResult> {
    const pre = await this.purgePreview(batchId);
    if (pre.blockers.length > 0) {
      throw new BadRequestException(pre.blockers[0].message);
    }

    const batch = await this.auth.deletionBatch.findUniqueOrThrow({ where: { id: batchId } });
    const plan = CASCADE_PLANS[batch.rootType as EntityKey];
    const tables = this.purgeTables(plan);
    const counts: StepCount[] = [];

    // Purging an ORDER erases the row, so its client can no longer be found from the
    // order id afterwards (the Clients rollup would stay stale). Read it first.
    let purgedClient: bigint | null = null;
    if (batch.rootType === 'order' && /^d+$/.test(batch.rootId)) {
      const o = await this.catalog.order.findUnique({
        where: { id: BigInt(batch.rootId) },
        select: { clientId: true },
      });
      purgedClient = o?.clientId ?? null;
    }

    for (const db of ['catalog', 'auth'] as DbTarget[]) {
      if (tables[db].length === 0) continue;
      const fks = await this.foreignKeys(db);
      const order = purgeOrder(tables[db], fks);

      const run = async (tx: {
        $executeRawUnsafe: (sql: string, ...p: unknown[]) => Promise<number>;
      }): Promise<void> => {
        for (const table of order) {
          const n = await tx.$executeRawUnsafe(
            `DELETE FROM \`${table}\` WHERE deleted_batch = ?`,
            batchId,
          );
          if (n > 0) counts.push({ table, label: this.labelFor(plan, table), count: n });
        }
      };

      if (db === 'catalog') {
        await this.catalog.$transaction(run, { timeout: 30_000 });
      } else {
        await this.auth.$transaction(run, { timeout: 30_000 });
      }
    }

    if (purgedClient !== null) this.clientStats.touchClients([purgedClient]);

    const total = counts.reduce((a, c) => a + c.count, 0);
    await this.auth.deletionBatch.update({
      where: { id: batchId },
      data: { purgedAt: new Date(), purgedBy: actorId ?? null, purgedRows: total },
    });
    await this.invalidate(batch.rootType, batch.rootId);

    this.activity.record({
      action: `${batch.rootType}.purged` as `${string}.purged`,
      entityType: batch.rootType,
      entityId: batch.rootId,
      entityLabel: batch.rootLabel,
      summary: `PERMANENTLY deleted "${batch.rootLabel ?? batch.rootId}" (${total} row(s))`,
      actorId: actorId ?? null,
      diff: { batch: [batchId, null], purged: [null, total] },
    });

    SoftDeleteService.logger.warn(
      `PURGED batch ${batchId} (${batch.rootType}#${batch.rootId}) — ${total} row(s) destroyed`,
    );
    return { batchId, total, steps: counts };
  }

  // ── Bulk restore / bulk purge ──────────────────────────────────────────────
  //
  // The Archive screen's bulk bar. Both are a plain sequential loop over the
  // single-batch operation — NOT one transaction spanning the selection. The
  // batches are independent by construction (disjoint row sets, unrelated
  // roots), so wrapping them together would only mean one late failure rolls
  // back nine good restores. Each entry's outcome is captured; the caller shows
  // "7 restored, 1 blocked: <reason>".

  /** Cap mirrors `ArchiveManyInput` (200) but lower — restore does real work per batch. */
  private static readonly BULK_CAP = 100;

  async restoreMany(
    batchIds: string[],
    actorId: bigint | null,
  ): Promise<BulkOpSummary> {
    return this.runBulk(batchIds, (id) => this.restore(id, actorId));
  }

  async purgeMany(
    batchIds: string[],
    actorId: bigint | null,
  ): Promise<BulkOpSummary> {
    return this.runBulk(batchIds, (id) => this.purge(id, actorId));
  }

  private async runBulk(
    batchIds: string[],
    op: (batchId: string) => Promise<{ total: number; drift?: string[] }>,
  ): Promise<BulkOpSummary> {
    const ids = [...new Set(batchIds)].filter((s) => s && s.trim());
    if (ids.length === 0) {
      throw new BadRequestException('No archive entries were selected.');
    }
    if (ids.length > SoftDeleteService.BULK_CAP) {
      throw new BadRequestException(
        `Too many entries selected at once (max ${SoftDeleteService.BULK_CAP}).`,
      );
    }

    const results: BulkOpResult[] = [];
    for (const batchId of ids) {
      try {
        const r = await op(batchId);
        results.push({
          batchId,
          ok: true,
          total: r.total,
          drift: r.drift ?? [],
          error: null,
        });
      } catch (e) {
        // A refused batch (RESTRICT blocker, already-restored, still-archived
        // parent) is reported, never rethrown — the rest of the selection has
        // nothing to do with it.
        results.push({
          batchId,
          ok: false,
          total: 0,
          drift: [],
          error: e instanceof Error ? e.message : 'Unknown error',
        });
      }
    }

    const okRows = results.filter((r) => r.ok);
    return {
      results,
      ok: okRows.length,
      failed: results.length - okRows.length,
      totalRows: okRows.reduce((a, r) => a + r.total, 0),
    };
  }

  // ── Archive listing ────────────────────────────────────────────────────────

  /**
   * The Archive section's list: one row per delete ACTION, not per deleted row.
   *
   * Listing batches rather than tombstones is what makes the screen usable. A
   * country delete that took down 341 rows is ONE entry the admin can reason
   * about and restore as a unit; listing 341 archived rows would offer 341
   * restore buttons, 340 of which would produce a child without its parent.
   *
   * `steps` comes from the batch's stored summary, so the list never queries
   * ten tables to render a count — the numbers were captured when the delete
   * ran and cannot drift afterwards.
   */
  async listBatches(
    args: {
      page?: number;
      perPage?: number;
      search?: string;
      entity?: string;
      restored?: boolean;
      /** archived | restored | purged | all — the screen's toggler. */
      state?: string;
    },
    canViewPii = false,
  ): Promise<ArchiveBatchPage> {
    // Cache policy — `admin:v{admincount}:read:archive.batches:{hash}`, TTL
    // 24h. The `admincount` namespace is bumped by `invalidate()` below on
    // every archive, restore and purge, i.e. by every operation that can
    // change this list. Archive activity is measured in events per week, so
    // an uncached list meant a COUNT plus a paginated join with an actor
    // lookup on every visit to a screen that had not changed since the last
    // one.
    return this.reads.read(
      'archive.batches',
      args,
      // `users.viewPii` shapes the actor column (`#<id>` vs `#<id> <username>`),
      // so it is part of the cache key — same contract as `users.list`.
      canViewPii ? ['pii'] : [],
      () => this.loadBatches(args, canViewPii),
    );
  }

  private async loadBatches(
    args: {
      page?: number;
      perPage?: number;
      search?: string;
      entity?: string;
      restored?: boolean;
      state?: string;
    },
    canViewPii = false,
  ): Promise<ArchiveBatchPage> {
    const perPage = Math.min(Math.max(args.perPage ?? 25, 1), 200);

    const where: Record<string, unknown> = {};
    if (args.entity) where.rootType = args.entity;
    // Tri-state: undefined = both, false = still archived, true = restored.
    // `restoredAt IS NULL` is the "can still be restored" set, which is what
    // the toggle actually means to the person using it.
    if (args.restored === true) where.restoredAt = { not: null };
    if (args.restored === false) where.restoredAt = null;
    // The toggler. `archived` is the only actionable state, so it is what the
    // screen defaults to — a list dominated by rows whose buttons are all
    // disabled is a list nobody can work from.
    if (args.state === 'archived') {
      where.restoredAt = null;
      where.purgedAt = null;
    } else if (args.state === 'restored') {
      where.restoredAt = { not: null };
    } else if (args.state === 'purged') {
      where.purgedAt = { not: null };
    }
    if (args.search) where.rootLabel = { contains: args.search.trim() };

    const total = await this.auth.deletionBatch.count({ where });
    const totalPages = Math.max(Math.ceil(total / perPage), 1);
    const requested = Math.max(args.page ?? 1, 1);
    // Clamp rather than return an empty page: a filter change that shrinks the
    // result set would otherwise land the user on page 9 of 3 and look broken.
    const page = Math.min(requested, totalPages);

    const rows = await this.auth.deletionBatch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * perPage,
      take: perPage,
      include: {
        // Denormalized label is on the batch, but the actor's CURRENT handle is
        // better than a stale copy — and it is one join, not one per row.
        actor: { select: { id: true, username: true } },
      },
    });

    return {
      rows: rows.map((b) => ({
        id: b.id,
        rootType: b.rootType,
        rootId: b.rootId,
        rootLabel: b.rootLabel,
        steps: this.parseSummary(b.summaryJson),
        totalRows: b.totalRows,
        actorName: b.actor
          ? merchantRef(b.actor.id, b.actor.username, canViewPii)
          : null,
        createdAt: b.createdAt.toISOString(),
        restoredAt: b.restoredAt?.toISOString() ?? null,
        purgedAt: b.purgedAt?.toISOString() ?? null,
        purgedRows: b.purgedRows,
      })),
      pageInfo: {
        page,
        perPage,
        total,
        totalPages,
        from: total === 0 ? 0 : (page - 1) * perPage + 1,
        to: Math.min(page * perPage, total),
        clamped: requested !== page,
      },
    };
  }

  /** A malformed summary must degrade to "no detail", never throw the list. */
  private parseSummary(json: string | null): StepCount[] {
    if (!json) return [];
    try {
      const v = JSON.parse(json) as StepCount[];
      return Array.isArray(v) ? v.filter((s) => s && s.count > 0) : [];
    } catch {
      return [];
    }
  }

  /**
   * The order-form city/area pickers read flat `geo:*` keys (30d TTL, see
   * GeoService) that no namespace bump reaches. Archive/restore of a city, an
   * area, or a country (which cascades to both) must DEL exactly the keys it
   * changed — same keys GeoService.invalidateCity/Area/Countries clear.
   */
  private async invalidateGeo(rootType: 'city' | 'area' | 'country', rootId: string): Promise<void> {
    const id = BigInt(rootId);
    const keys: string[] = [];
    if (rootType === 'area') {
      const r = await this.catalog.$queryRaw<Array<{ city_id: bigint }>>`SELECT city_id FROM areas WHERE id = ${id}`;
      for (const x of r) keys.push(`geo:areas:${x.city_id}`);
    } else if (rootType === 'city') {
      const r = await this.catalog.$queryRaw<Array<{ country_id: number }>>`SELECT country_id FROM cities WHERE id = ${id}`;
      for (const x of r) keys.push(`geo:cities:${x.country_id}`);
      keys.push(`geo:areas:${rootId}`);
    } else {
      const r = await this.catalog.$queryRaw<Array<{ id: bigint }>>`SELECT id FROM cities WHERE country_id = ${Number(rootId)}`;
      keys.push(`geo:cities:${rootId}`, 'geo:dialcodes', 'geo:countries', 'geo:countries:all');
      for (const x of r) keys.push(`geo:areas:${x.id}`);
    }
    if (keys.length) await this.cache.del(...keys);
  }

  /**
   * Archiving or restoring changes what every catalog read may see, and those
   * reads are cache-first (CLAUDE.md §5.1). A version bump invalidates the whole
   * namespace in one write — no wildcard key scan, which at this cardinality
   * would be a production incident of its own.
   */
  private async syncIntegrationDoor(id: string): Promise<void> {
    try {
      const rows = await this.catalog.$queryRawUnsafe<Array<{ secret_hash: string | null; deleted_at: Date | null }>>(
        'SELECT secret_hash, deleted_at FROM integrations WHERE id = ? LIMIT 1',
        id,
      );
      const hash = rows[0]?.secret_hash;
      if (!hash) return; // pull-type integration (google sheet) has no inbound token
      if (!rows[0] || rows[0].deleted_at) await this.cache.set(deadKey(hash), 'blocked', 90 * 86_400);
      else await this.cache.del(deadKey(hash));
    } catch {
      /* best effort — the controller still rejects a deleted integration, just not as cheaply */
    }
  }

  private async invalidate(rootType?: EntityKey | string, rootId?: string): Promise<void> {
    // Archive / restore / purge of an order adds or removes its contribution to
    // the /orders money cards. `sync` reads the row's CURRENT state, so it is
    // right for all three (a purged row simply has no contribution).
    if (rootType === 'order' && rootId && /^\d+$/.test(rootId)) {
      this.orderMoney.touch([rootId]);
    }
    // These strings MUST match the `NS` constants on the services that own the
    // caches — 'catalog' (CatalogService + CatalogProductService), 'admincount'
    // (AdminCountService), 'export' (AdminExportService), 'authz'
    // (AuthzService). Bumping a namespace nobody uses fails silently: the
    // archive succeeds, the cache keeps serving the archived row, and the only
    // symptom is a deleted product still rendering on the storefront. That is
    // exactly what leak-verify caught here, so the list is asserted by the test
    // rather than trusted.
    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      this.cache.bumpVersion('export'),
      this.cache.bumpVersion('authz'),
      // 'lp' — LandingPublicService's public page cache (§5.1). Archiving or
      // restoring a landing page changes what `/lp/:slug` may serve, and
      // without this bump a soft-deleted page kept resolving off its cached
      // payload for up to the TTL: the same "deleted row still on the
      // storefront" failure this comment already warns about, just for
      // landing pages instead of catalog rows.
      this.cache.bumpVersion('lp'),
      // 'int' — IntegrationsService.NS: the merchant's whole integrations list
      // is cached per owner (`cat:int:v*:user:*`). Without this bump an archived
      // integration kept listing (while its detail query, which reads MySQL,
      // 404'd: "deleted and not deleted").
      // `ordone` too: every cached order document embeds the store name.
      ...(rootType === 'integration'
        ? [this.cache.bumpVersion('int'), this.cache.bumpVersion(ORDER_DOC_NS)]
        : []),
      // Order product picker (`ord:picker:v{sellcfg}`, 6h) and Stock Management
      // pages (`stk:*:v{reports}`, 6h) list products/SKUs/offers. Without these
      // bumps an archived product stayed pickable on a new order and visible in
      // stock for hours. `category` is a picker filter. Same failure class as
      // the integrations list above.
      ...(rootType === 'product' || rootType === 'sku' || rootType === 'offer' || rootType === 'category'
        ? [
            this.cache.bumpVersion(SELL_CFG_NS),
            this.cache.bumpVersion(REPORTS_CACHE_NS),
            this.cache.bumpVersion(INSIGHTS_CACHE_NS),
          ]
        : []),
      // Archiving/restoring an order changes the status-strip counts, which are
      // version-namespaced precisely because they cannot be point-invalidated
      // by filter signature (see orders.cache.ts). Without this a deleted order
      // stays counted in the cards for up to their 5m TTL while the table below
      // is already empty. Scoped to `order` — no other entity feeds that strip.
      rootType === 'order'
        ? this.cache.bumpVersion(ORDER_COUNTS_NS)
        : Promise.resolve(),
      // The QUEUE itself (`ord:list:v*`, 30s) is version-keyed too. Counts were
      // bumped but the list was not, so a bulk delete answered "3 orders
      // archived" and the table's refetch was served the pre-delete page from
      // cache — the rows stayed on screen until the TTL ran out. Every other
      // order write (order-mutations `invalidate`) bumps this namespace; archive
      // is a write that removes rows from the queue, so it must too. Reports,
      // insights and agent performance sum the same rows and go with it.
      ...(rootType === 'order'
        ? [
            bumpOrderViews(this.cache),
            this.cache.bumpVersion(REPORTS_CACHE_NS),
            this.cache.bumpVersion(INSIGHTS_CACHE_NS),
            this.cache.bumpVersion(AGENT_PERF_CACHE_NS),
          ]
        : []),
    ]);
    // Two picker caches are bare literal keys, NOT version-namespaced (see
    // cache-registry.ts) — a namespace bump above does not orphan them.
    // Archiving/restoring a user can add or drop them from the Orders
    // "Assign" agent list or the Users "Assign account manager" picker, so
    // both must be cleared explicitly here — the same DEL that
    // AdminCrudService.saveUser/setUserActive already do on every other
    // user write. Scoped to `user`: no other entity feeds either picker.
    if (rootType === 'user') {
      await this.cache.del('ord:agents:all', 'adm:acctmgr:all');
      // Per-user bare keys no namespace bump reaches. `auth:actv:u{id}` is the
      // kill-switch the guards read on EVERY request (15 min TTL): left alone, an
      // archived user kept working until it expired, and a RESTORED user stayed
      // locked out. DEL → next request misses and the loader reads deleted_at.
      if (rootId && /^\d+$/.test(rootId)) {
        await this.cache.del(
          `auth:actv:u${rootId}`,
          `user:label:${rootId}`,
          `user:uname:${rootId}`,
          `notif:prefs:u${rootId}`,
        );
      }
    }
    // A role's membership defines who appears in the Assign-agent picker.
    if (rootType === 'role' || rootType === 'permission') {
      await this.cache.del('ord:agents:all');
    }
    // Country: the orders country filter (30d, per-viewer-scope keys), the
    // landing country picker (30d literal) and its resolved fee profiles. No
    // namespace covers them, so scan-delete — a country archive is rare.
    if (rootType === 'country' && rootId && /^\d+$/.test(rootId)) {
      await this.cache.del('cat:lp:countries', 'cat:lp:fees');
      await this.cache.delMatching('ord:countries:*');
      await this.cache.delMatching(`ord:fprof:${rootId}:*`);
    }
    // An archived / purged INTEGRATION must stop being reachable at the webhook door at once (not
    // after its first junk hit): its token is marked blocked in Redis, so WebhookShield drops the
    // connection with no body read, no DB query, no log. A RESTORE re-opens the door.
    if (rootType === 'integration' && rootId) {
      await this.syncIntegrationDoor(rootId);
    }
    if (rootId && (rootType === 'city' || rootType === 'area' || rootType === 'country')) {
      await this.invalidateGeo(rootType, rootId);
    }
    // Over-tagging is cheap (see StorefrontPublisherService) — every
    // archive/restore/purge nudges the storefront's landing-page cache too,
    // so a deleted page's URL goes dark immediately instead of after its
    // Next.js revalidate window.
    this.storefront.publish(['landing:page']);
  }
}
