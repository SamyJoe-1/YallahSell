import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminProductService } from '../admin/admin.product.service';
import { AppException } from '../common/errors/app.exception';
import { QsAccountRouter } from './qs-account-router.service';

export type StockSyncStatus =
  | 'updated'
  | 'unchanged'
  | 'not_found'
  | 'no_account'
  | 'qs_error'
  | 'conflict'
  | 'skipped';

export interface StockSyncOutcome {
  skuId: string;
  productId: string;
  skuCode: string;
  productTitle: string;
  countryCode: string;
  accountId: number | null;
  before: number | null;
  qsQuantity: number | null;
  after: number | null;
  status: StockSyncStatus;
  message: string;
}

interface SkuRow {
  id: bigint;
  product_id: bigint;
  code: string;
  stock: number;
  virtual_stock: number;
  owner_key: bigint;
  deleted_at: Date | null;
  product_title: string;
  product_status: string;
  product_deleted_at: Date | null;
  country_code: string;
}

/**
 * QS → our stock. QS is the truth for the SKUs it holds: the SKU's REAL stock is
 * set to QS's `qty_available`, and Public stock moves by the same delta (the
 * gap between them is kept — the rule of the manual Edit dialog).
 *
 * THE WRITE IS `AdminProductService.adjustStock`, not a second writer: same
 * atomic compare-and-swap on `expectedStock`, same offer rollup, same activity
 * row (`sku.stock_changed`, actor = the person who pressed the button — that is
 * what Stock Movements' "By" column shows), same cache/storefront/band side
 * effects. A SKU whose stock moved while we were talking to QS is reported as
 * `conflict`, never overwritten.
 *
 * CACHE POLICY: none on the QS read — it feeds a mutation decision (§5.1 hard
 * limit); the cache is bumped by `adjustStock` itself.
 *
 * WHICH SKUs: platform stock only (owner_key = 0 — a seller's own units are not
 * ours to edit), not archived. Bulk additionally requires an approved admin
 * product (`status = accepted_admin`) and nothing else.
 */
@Injectable()
export class QsStockSyncService {
  private readonly logger = new Logger(QsStockSyncService.name);
  static readonly BATCH_MAX = 100;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly router: QsAccountRouter,
    private readonly products: AdminProductService,
  ) {}

  /** Every SKU the bulk run covers — ids only, the client drives the batches. */
  async plan(): Promise<{ skuIds: string[]; uniqueCodes: number }> {
    const rows = await this.db.$queryRaw<{ id: bigint; k: string }[]>`
      SELECT s.id, CONCAT(s.country_id, ':', s.code) AS k
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
       WHERE s.owner_key = 0 AND s.deleted_at IS NULL
         AND p.deleted_at IS NULL AND p.status = 'accepted_admin'
       ORDER BY s.id`;
    return {
      skuIds: rows.map((r) => r.id.toString()),
      uniqueCodes: new Set(rows.map((r) => r.k)).size,
    };
  }

  /**
   * Sync up to BATCH_MAX SKUs. `bulk` adds the approved-admin-product gate;
   * the single button syncs whatever row the person clicked (still platform
   * stock, still not archived). Ids are re-read and re-validated here — the
   * client's list is a request, not a fact.
   */
  async syncMany(
    skuIds: string[],
    actorId: bigint,
    opts: { bulk: boolean },
  ): Promise<StockSyncOutcome[]> {
    const ids = [...new Set(skuIds.filter((s) => /^\d+$/.test(s)))].map((s) =>
      BigInt(s),
    );
    if (ids.length === 0) return [];
    if (ids.length > QsStockSyncService.BATCH_MAX) {
      throw AppException.validation(
        `At most ${QsStockSyncService.BATCH_MAX} SKUs per batch.`,
      );
    }
    const rows = await this.db.$queryRaw<SkuRow[]>(Prisma.sql`
      SELECT s.id, s.product_id, s.code, s.stock, s.virtual_stock, s.owner_key,
             s.deleted_at, p.title_en AS product_title, p.status AS product_status,
             p.deleted_at AS product_deleted_at, c.code AS country_code
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
        JOIN countries c ON c.id = s.country_id
       WHERE s.id IN (${Prisma.join(ids)})`);

    const out: StockSyncOutcome[] = [];
    const base = (r: SkuRow): StockSyncOutcome => ({
      skuId: r.id.toString(),
      productId: r.product_id.toString(),
      skuCode: r.code,
      productTitle: r.product_title,
      countryCode: r.country_code,
      accountId: null,
      before: Number(r.stock),
      qsQuantity: null,
      after: null,
      status: 'skipped',
      message: '',
    });
    const live: SkuRow[] = [];
    for (const r of rows) {
      const o = base(r);
      if (r.deleted_at || r.product_deleted_at) {
        out.push({ ...o, message: 'Archived — not synced.' });
      } else if (r.owner_key !== 0n) {
        out.push({ ...o, message: 'A seller’s own units — not ours to edit.' });
      } else if (opts.bulk && r.product_status !== 'accepted_admin') {
        out.push({ ...o, message: 'Product is not an approved admin product.' });
      } else live.push(r);
    }
    const seen = new Set(rows.map((r) => r.id.toString()));
    for (const id of ids) {
      if (!seen.has(id.toString())) {
        out.push({
          skuId: id.toString(),
          productId: '',
          skuCode: '',
          productTitle: '',
          countryCode: '',
          accountId: null,
          before: null,
          qsQuantity: null,
          after: null,
          status: 'skipped',
          message: 'SKU no longer exists.',
        });
      }
    }

    // One QS lookup per (country, code), however many rows share it.
    const byCountry = new Map<string, SkuRow[]>();
    for (const r of live) {
      byCountry.set(r.country_code, [
        ...(byCountry.get(r.country_code) ?? []),
        r,
      ]);
    }
    for (const [country, list] of byCountry) {
      const accounts = await this.router.accountsFor(country);
      if (accounts.length === 0) {
        for (const r of list) {
          out.push({
            ...base(r),
            status: 'no_account',
            message: `No QS account is enabled for ${country}.`,
          });
        }
        continue;
      }
      const qs = await this.router.resolveQuantities(
        accounts,
        list.map((r) => r.code),
      );
      for (const r of list) {
        const o = base(r);
        const q = qs.get(r.code);
        if (!q || !q.found) {
          out.push({
            ...o,
            status: q?.down ? 'qs_error' : 'not_found',
            message: q?.message ?? 'Inventory not found on QS',
          });
          continue;
        }
        const target = Math.max(0, Math.floor(q.available));
        const withQs = { ...o, accountId: q.accountId, qsQuantity: target };
        if (target === Number(r.stock)) {
          out.push({
            ...withQs,
            after: target,
            status: 'unchanged',
            message: 'Already matches QS.',
          });
          continue;
        }
        out.push(await this.apply(r, withQs, target, actorId));
      }
    }
    return out;
  }

  private async apply(
    r: SkuRow,
    o: StockSyncOutcome,
    target: number,
    actorId: bigint,
  ): Promise<StockSyncOutcome> {
    const before = Number(r.stock);
    const virtual = Math.max(0, Number(r.virtual_stock) + (target - before));
    try {
      await this.products.adjustStock(
        Number(r.product_id),
        {
          skuId: r.id.toString(),
          stock: target,
          virtualStock: virtual,
          expectedStock: before,
          reason: `QS sync (account #${o.accountId})`,
        },
        actorId,
      );
      return {
        ...o,
        after: target,
        status: 'updated',
        message: `${before} → ${target}`,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.warn(`stock sync ${r.code}: ${msg}`);
      const conflict = /moved while/.test(msg);
      return {
        ...o,
        status: conflict ? 'conflict' : 'qs_error',
        message: conflict
          ? 'Stock changed while syncing — run it again.'
          : 'Could not write the new stock.',
      };
    }
  }
}
