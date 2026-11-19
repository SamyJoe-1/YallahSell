import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminProductService } from '../admin/admin.product.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { planSync } from '../sku-list/sku-list.math';
import { lockForAllocation } from '../sku-list/sku-list.store';
import { QsAccountRouter } from './qs-account-router.service';

export type StockSyncStatus =
  /** SCAN: one owner — its row AND the total would become QS's quantity. */
  | 'will_update'
  /** SCAN: several owners — only the total would change; the difference needs allocating. */
  | 'will_allocate'
  /** APPLIED: row and total were set. */
  | 'updated'
  /** APPLIED: several owners — the total moved, the difference awaits allocation. */
  | 'unallocated'
  | 'unchanged'
  | 'not_found'
  /** Only the single-row Syncing button: the SKU's country has no enabled QS account. */
  | 'no_account'
  | 'qs_error'
  | 'conflict'
  | 'skipped';

export interface StockSyncOutcome {
  /** Physical SKU (sku_list id). */
  skuListId: string;
  /** The sole owner row; "" when several owners share the SKU. */
  skuId: string;
  productId: string;
  skuCode: string;
  productTitle: string;
  countryCode: string;
  accountId: number | null;
  before: number | null;
  qsQuantity: number | null;
  after: number | null;
  owners: number;
  /** stock − Σ live owners (after the sync, or what it WOULD be after). */
  unallocated: number | null;
  status: StockSyncStatus;
  message: string;
}

interface ListRow {
  id: bigint;
  product_id: number;
  code: string;
  stock: number;
  product_title: string;
  product_status: string;
  product_deleted_at: Date | null;
  country_code: string;
  /** 097 — the QS account this SKU is linked to (NULL = not linked). */
  account_id: number | bigint | null;
}

/** Which account a SKU was found on — written to sku_list.account_id on apply. */
interface AccountLink {
  skuListId: string;
  accountId: number;
}

/**
 * One change a scan found — exactly what APPLY will write, held on the SERVER
 * (never trusted back from the browser): the QS figure, the account it came
 * from, and the totals/rows as they stood when scanned, so apply can refuse a
 * SKU that moved in between (a CAS, not an overwrite).
 */
interface PlanItem {
  skuListId: string;
  productId: number;
  code: string;
  accountId: number;
  qs: number;
  kind: 'single' | 'pooled';
  listTotal: number;
  ownerCount: number;
  /** single only */
  rowId?: string;
  rowStock?: number;
  rowVirtual?: number;
}

interface StoredPlan {
  actorId: string;
  items: PlanItem[];
}

/**
 * QS → our stock, per PHYSICAL SKU (073: one sku_list row = one QS line).
 *
 *   one live owner  → that owner's row AND the total become QS's quantity,
 *                     through `AdminProductService.adjustStock` (CAS on the
 *                     row, activity row under the person, cache/bands).
 *   several owners  → only the TOTAL becomes QS's quantity; the difference is
 *                     unallocated until someone allocates it (Allocate pop-up).
 *
 * BULK IS TWO STEPS, NEVER ONE:
 *   scan   reads QS and compares — WRITES NOTHING. The findings are held on the
 *          server under a scan id (30 min).
 *   apply  writes exactly those findings (permission `stock.sync-apply`), each
 *          guarded by the figures seen at scan time.
 * The single-row Syncing button is scan+apply of one SKU behind its own confirm.
 *
 * CACHE POLICY: none on the QS read — it feeds a mutation decision (§5.1). The
 * scan plan lives in Redis for 30 min under `qs:scan:{id}:{chunk}`; a lost plan
 * means "scan again", never a silent partial write.
 */
@Injectable()
export class QsStockSyncService {
  private readonly logger = new Logger(QsStockSyncService.name);
  static readonly BATCH_MAX = 100;
  private static readonly PLAN_TTL_SEC = 30 * 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly router: QsAccountRouter,
    private readonly products: AdminProductService,
    private readonly activity: ActivityService,
    private readonly cache: CacheService,
  ) {}

  private static planKey(scanId: string, chunk: number): string {
    return `qs:scan:${scanId}:${chunk}`;
  }

  /** Every physical SKU the bulk scan covers — ids only, the client batches. */
  async plan(): Promise<{ skuListIds: string[]; scanId: string }> {
    const rows = await this.db.$queryRaw<{ id: bigint }[]>`
      SELECT l.id
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
       WHERE p.deleted_at IS NULL AND p.status = 'accepted_admin'
         AND EXISTS (SELECT 1 FROM product_skus s
                      WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL)
       ORDER BY l.id`;
    return { skuListIds: rows.map((r) => r.id.toString()), scanId: randomUUID() };
  }

  /** The row button: product_skus id → its physical SKU. */
  async listIdForSku(skuId: string): Promise<string> {
    if (!/^\d+$/.test(skuId)) throw AppException.validation('Bad SKU id.');
    const r = await this.db.productSku.findUnique({
      where: { id: BigInt(skuId) },
      select: { skuListId: true },
    });
    if (!r) throw AppException.notFound('That SKU does not exist.');
    return r.skuListId.toString();
  }

  // ── SCAN (read-only) ──────────────────────────────────────────────────────

  /**
   * Compare one batch with QS. Writes NOTHING to stock. The changes it finds
   * are stored under (scanId, chunk) for `applyScan`.
   */
  async scan(
    skuListIds: string[],
    scanId: string,
    chunk: number,
    actorId: bigint,
  ): Promise<StockSyncOutcome[]> {
    if (!/^[0-9a-f-]{36}$/.test(scanId)) throw AppException.validation('Bad scan id.');
    const { outcomes, items, links } = await this.evaluate(skuListIds, { bulk: true });
    // Found on QS => the SKU's account is saved right now. No Apply needed.
    await this.writeLinks(links);
    const key = QsStockSyncService.planKey(scanId, chunk);
    const stored: StoredPlan = { actorId: actorId.toString(), items };
    await this.cache.set(key, stored, QsStockSyncService.PLAN_TTL_SEC);
    // `set` is best-effort; a plan that was not actually stored would make
    // "Apply" silently do nothing — refuse here, while it is still a scan.
    if (items.length > 0 && !(await this.cache.get<StoredPlan>(key))) {
      throw AppException.validation(
        'The scan could not be held (cache unavailable). Nothing was changed — try again.',
      );
    }
    return outcomes;
  }

  // ── APPLY (the risky one) ─────────────────────────────────────────────────

  /** Write exactly what chunk `chunk` of scan `scanId` found. */
  async applyScan(
    scanId: string,
    chunk: number,
    actorId: bigint,
  ): Promise<StockSyncOutcome[]> {
    const plan = await this.cache.get<StoredPlan>(QsStockSyncService.planKey(scanId, chunk));
    if (!plan) {
      throw AppException.validation(
        'This scan expired or was not found. Nothing was changed — scan again.',
      );
    }
    if (plan.actorId !== actorId.toString()) {
      throw AppException.forbidden('That scan belongs to someone else.');
    }
    const out: StockSyncOutcome[] = [];
    for (const item of plan.items) out.push(await this.applyItem(item, actorId));
    // One use: a second Apply of the same chunk would re-write stale figures.
    await this.cache.del(QsStockSyncService.planKey(scanId, chunk));
    return out;
  }

  // ── single row (the Syncing button): scan + apply of ONE SKU ──────────────

  async syncOne(skuListId: string, actorId: bigint): Promise<StockSyncOutcome[]> {
    const { outcomes, items, links } = await this.evaluate([skuListId], { bulk: false });
    await this.writeLinks(links);
    const done: StockSyncOutcome[] = [];
    for (const o of outcomes) {
      const item = items.find((i) => i.skuListId === o.skuListId);
      done.push(item ? await this.applyItem(item, actorId) : o);
    }
    return done;
  }

  // ── evaluation (shared, never writes) ─────────────────────────────────────

  private async evaluate(
    skuListIds: string[],
    opts: { bulk: boolean },
  ): Promise<{ outcomes: StockSyncOutcome[]; items: PlanItem[]; links: AccountLink[] }> {
    const ids = [...new Set(skuListIds.filter((s) => /^\d+$/.test(s)))].map((s) => BigInt(s));
    if (ids.length === 0) return { outcomes: [], items: [], links: [] };
    if (ids.length > QsStockSyncService.BATCH_MAX) {
      throw AppException.validation(`At most ${QsStockSyncService.BATCH_MAX} SKUs per batch.`);
    }
    const lists = await this.db.$queryRaw<ListRow[]>(Prisma.sql`
      SELECT l.id, l.product_id, l.code, l.stock, p.title_en AS product_title,
             p.status AS product_status, p.deleted_at AS product_deleted_at,
             c.code AS country_code, l.account_id AS account_id
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
        JOIN countries c ON c.id = l.country_id
       WHERE l.id IN (${Prisma.join(ids)})`);
    const owners = await this.db.productSku.findMany({
      where: { skuListId: { in: ids }, deletedAt: null },
      select: { id: true, skuListId: true, stock: true, virtualStock: true, ownerKey: true },
      orderBy: { id: 'asc' },
    });
    const ownersOf = new Map<string, typeof owners>();
    for (const o of owners) {
      const k = o.skuListId.toString();
      ownersOf.set(k, [...(ownersOf.get(k) ?? []), o]);
    }

    const outcomes: StockSyncOutcome[] = [];
    const items: PlanItem[] = [];
    const links: AccountLink[] = [];
    const base =(l: ListRow): StockSyncOutcome => {
      const own = ownersOf.get(l.id.toString()) ?? [];
      const total = Number(l.stock);
      return {
        skuListId: l.id.toString(),
        skuId: own.length === 1 ? own[0].id.toString() : '',
        productId: String(l.product_id),
        skuCode: l.code,
        productTitle: l.product_title,
        countryCode: l.country_code,
        accountId: null,
        before: total,
        qsQuantity: null,
        after: null,
        owners: own.length,
        unallocated: total - own.reduce((a, o) => a + o.stock, 0),
        status: 'skipped',
        message: '',
      };
    };

    const live: ListRow[] = [];
    for (const l of lists) {
      const o = base(l);
      if (l.product_deleted_at) outcomes.push({ ...o, message: 'Archived — not scanned.' });
      else if (opts.bulk && l.product_status !== 'accepted_admin') {
        outcomes.push({ ...o, message: 'Product is not an approved admin product.' });
      } else if (o.owners === 0) outcomes.push({ ...o, message: 'No live owner row.' });
      else live.push(l);
    }
    const seen = new Set(lists.map((l) => l.id.toString()));
    for (const id of ids) {
      if (!seen.has(id.toString())) {
        outcomes.push({
          skuListId: id.toString(), skuId: '', productId: '', skuCode: '', productTitle: '',
          countryCode: '', accountId: null, before: null, qsQuantity: null, after: null,
          owners: 0, unallocated: null, status: 'skipped', message: 'SKU no longer exists.',
        });
      }
    }

    const byCountry = new Map<string, ListRow[]>();
    for (const l of live) byCountry.set(l.country_code, [...(byCountry.get(l.country_code) ?? []), l]);
    for (const [country, list] of byCountry) {
      const accounts = await this.router.accountsFor(country);
      if (accounts.length === 0) {
        // The bulk scan only covers countries that HAVE a QS account — a SKU of
        // any other country is simply not part of it (no row, no counter). The
        // single-row button still says why nothing happened.
        if (!opts.bulk) {
          for (const l of list) {
            outcomes.push({ ...base(l), status: 'no_account', message: `No QS account is enabled for ${country}.` });
          }
        }
        continue;
      }
      const qs = await this.router.resolveQuantities(accounts, list.map((l) => l.code));
      for (const l of list) {
        const o = base(l);
        const q = qs.get(l.code);
        if (!q || !q.found) {
          outcomes.push({
            ...o,
            status: q?.down ? 'qs_error' : 'not_found',
            message: q?.message ?? 'Inventory not found on QS',
          });
          continue;
        }
        if (Number(l.account_id ?? 0) !== q.accountId) {
          links.push({ skuListId: l.id.toString(), accountId: q.accountId });
        }
        const own = ownersOf.get(l.id.toString()) ?? [];
        const total = Number(l.stock);
        const decision = planSync(
          total,
          own.map((r) => ({ skuId: r.id.toString(), stock: r.stock })),
          q.available,
        );
        const target = decision.kind === 'single' ? decision.to : decision.totalTo;
        const withQs = { ...o, accountId: q.accountId, qsQuantity: target };
        const sole = own[0];
        const editableSingle = decision.kind === 'single' && sole.ownerKey === 0n;
        if (editableSingle) {
          if (sole.stock === target && total === target) {
            outcomes.push({ ...withQs, after: target, unallocated: 0, status: 'unchanged', message: 'Already matches QS.' });
            continue;
          }
          items.push({
            skuListId: l.id.toString(), productId: Number(l.product_id), code: l.code, accountId: q.accountId,
            qs: target, kind: 'single', listTotal: total, ownerCount: 1,
            rowId: sole.id.toString(), rowStock: sole.stock, rowVirtual: sole.virtualStock,
          });
          outcomes.push({
            ...withQs, after: target, unallocated: 0, status: 'will_update',
            message: `${sole.stock} → ${target}`,
          });
          continue;
        }
        // Several owners (or one seller-owned row we may not edit): the total only.
        const pooledUn = target - own.reduce((a, r) => a + r.stock, 0);
        if (total === target) {
          outcomes.push({
            ...withQs, after: target, unallocated: o.unallocated,
            status: (o.unallocated ?? 0) !== 0 ? 'will_allocate' : 'unchanged',
            message: (o.unallocated ?? 0) !== 0
              ? `Total already matches QS — ${o.unallocated} units still to allocate.`
              : 'Already matches QS.',
          });
          continue;
        }
        items.push({
          skuListId: l.id.toString(), productId: Number(l.product_id), code: l.code, accountId: q.accountId,
          qs: target, kind: 'pooled', listTotal: total, ownerCount: own.length,
        });
        outcomes.push({
          ...withQs, after: target, unallocated: pooledUn,
          status: pooledUn !== 0 ? 'will_allocate' : 'will_update',
          message: pooledUn !== 0
            ? `${total} → ${target} — ${own.length} owners share this SKU: ${pooledUn > 0 ? '+' : ''}${pooledUn} to allocate.`
            : `${total} → ${target}`,
        });
      }
    }
    return { outcomes, items, links };
  }

  /** Persist SKU → account links (metadata only — never touches stock). */
  private async writeLinks(links: AccountLink[]): Promise<void> {
    for (const k of links) {
      await this.db.$executeRaw`
        UPDATE sku_list SET account_id = ${k.accountId}
         WHERE id = ${BigInt(k.skuListId)}
           AND (account_id IS NULL OR account_id <> ${k.accountId})`;
    }
    if (links.length > 0) void this.cache.bumpVersion('reports');
  }

  // ── apply ONE planned change ──────────────────────────────────────────────

  private async applyItem(item: PlanItem, actorId: bigint): Promise<StockSyncOutcome> {
    const meta = await this.db.$queryRaw<
      { product_title: string; country_code: string }[]
    >`SELECT p.title_en AS product_title, c.code AS country_code
        FROM sku_list l JOIN products p ON p.id = l.product_id JOIN countries c ON c.id = l.country_id
       WHERE l.id = ${BigInt(item.skuListId)}`;
    const base: StockSyncOutcome = {
      skuListId: item.skuListId,
      skuId: item.rowId ?? '',
      productId: String(item.productId),
      skuCode: item.code,
      productTitle: meta[0]?.product_title ?? '',
      countryCode: meta[0]?.country_code ?? '',
      accountId: item.accountId,
      before: item.listTotal,
      qsQuantity: item.qs,
      after: null,
      owners: item.ownerCount,
      unallocated: null,
      status: 'conflict',
      message: '',
    };
    try {
      if (item.kind === 'single') {
        await this.products.adjustStock(
          item.productId,
          {
            skuId: item.rowId as string,
            stock: item.qs,
            virtualStock: Math.max(0, (item.rowVirtual ?? 0) + (item.qs - (item.rowStock ?? 0))),
            expectedStock: item.rowStock ?? 0,
            reason: `QS sync (account #${item.accountId})`,
          },
          actorId,
          { totalTo: item.qs },
        );
        return { ...base, after: item.qs, unallocated: 0, status: 'updated', message: `${item.rowStock} → ${item.qs}` };
      }
      const after = await this.db.$transaction(async (tx) => {
        const locked = (await lockForAllocation(tx, [BigInt(item.skuListId)])).get(BigInt(item.skuListId));
        if (!locked) throw AppException.notFound('SKU vanished.');
        // The figures of the scan must still hold — otherwise someone moved it.
        if (locked.total !== item.listTotal) throw AppException.conflict('moved while');
        await tx.skuList.update({ where: { id: BigInt(item.skuListId) }, data: { stock: item.qs } });
        return item.qs - locked.rows.reduce((a, r) => a + r.stock, 0);
      });
      this.activity.record({
        action: 'sku_list.stock_changed',
        entityType: 'sku_list',
        entityId: item.skuListId,
        entityLabel: item.code,
        summary: `${item.code}: physical stock ${item.listTotal} → ${item.qs} — QS sync (account #${item.accountId})`,
        actorId,
        diff: { stock: [item.listTotal, item.qs] },
      });
      // Physical stock moved: the storefront, the admin product list, Stock
      // Management / Reports and the order picker all show it.
      void Promise.all([
        this.cache.bumpVersion('catalog'),
        this.cache.bumpVersion('admincount'),
        this.cache.bumpVersion('reports'),
        this.cache.bumpVersion('sellcfg'),
      ]);
      return {
        ...base,
        after: item.qs,
        unallocated: after,
        status: after !== 0 ? 'unallocated' : 'updated',
        message:
          after !== 0
            ? `${item.listTotal} → ${item.qs} — ${item.ownerCount} owners share this SKU: ${after > 0 ? '+' : ''}${after} to allocate.`
            : `${item.listTotal} → ${item.qs}`,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.warn(`stock sync ${item.code}: ${msg}`);
      const conflict = /moved while/.test(msg);
      return {
        ...base,
        status: conflict ? 'conflict' : 'qs_error',
        message: conflict
          ? 'Stock changed after the scan — skipped. Scan again.'
          : 'Could not write the new stock.',
      };
    }
  }
}
