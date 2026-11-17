import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { NotificationsService } from './notifications.service';
import type {
  NotificationType,
  StagedNotification,
} from './notifications.types';

type Tx = Pick<
  CatalogPrismaService,
  '$queryRaw' | '$queryRawUnsafe' | '$executeRaw' | '$executeRawUnsafe'
>;

export type StockBand = 'ok' | 'low' | 'critical' | 'out';

/**
 * Low-stock alerts that fire ONCE per crossing.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY A STORED BAND AND NOT A COMPARISON
 * ─────────────────────────────────────────────────────────────────────────────
 * "Notify when stock <= 15" is the obvious implementation and it is unusable.
 * Stock moves on every confirmed order, so walking a SKU from 15 units to 0
 * fires fifteen alerts for one afternoon's sales. The feature dies in a week
 * because everyone mutes it.
 *
 * The fix is to notify on a change of STATE, not on a reading. `stock_band` is
 * a column on the SKU; an alert is emitted only when the band MOVES:
 *
 *     ok  > 30      low  16–30      critical  1–15      out  0
 *
 *   31 → 30              fires "low" once
 *   30 → 29 → 22 → 16    fires nothing — the band never moved
 *   16 → 15              fires "critical"
 *   15 → 0               fires "out"
 *   0  → 40              SILENT. Sets the band to `ok` and thereby RE-ARMS
 *                        every alert below it.
 *   40 → 15              fires "critical" again
 *
 * The re-arming is the part a comparison cannot express at all, and it is free
 * here: it is just the band being written on the way up.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY UPWARD MOVES ARE SILENT
 * ─────────────────────────────────────────────────────────────────────────────
 * A restock is something a human did on purpose, minutes ago, on the stock
 * page. Telling them about it is telling them what they just did. Only
 * INCREASING severity notifies — which is why the enum's order is fixed in one
 * place (SEVERITY below) instead of being re-derived per call site, where one
 * inverted comparison would turn every restock into an alarm.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONCURRENCY
 * ─────────────────────────────────────────────────────────────────────────────
 * `apply` runs INSIDE the order transaction, after
 * OrderApplyService.applyStock's conditional `UPDATE … WHERE stock >= ?` has
 * already taken an exclusive row lock on each SKU. Two orders crossing the
 * boundary in the same millisecond therefore serialise on that lock: the first
 * reads band=low, writes band=critical, emits; the second reads band=critical
 * and emits nothing. No duplicate alert, and no second lock — the one the
 * decrement already holds does the work.
 *
 * That ordering is load-bearing. Calling this BEFORE the decrement, or outside
 * the transaction, reintroduces exactly the double-fire it prevents.
 */
@Injectable()
export class StockBandService {
  private static readonly logger = new Logger(StockBandService.name);

  /**
   * Severity order — THE definition. `out` is worst.
   *
   * One place, because "did it get worse?" is the entire emit decision and an
   * inverted comparison would notify on every restock and stay silent on every
   * sell-out. That bug reads as correct code.
   */
  private static readonly SEVERITY: Record<StockBand, number> = {
    ok: 0,
    low: 1,
    critical: 2,
    out: 3,
  };

  /** Band boundaries. Mirrors the CASE in 026_notifications.sql exactly. */
  static bandOf(stock: number): StockBand {
    if (stock <= 0) return 'out';
    if (stock <= 15) return 'critical';
    if (stock <= 30) return 'low';
    return 'ok';
  }

  private static readonly TYPE: Record<StockBand, NotificationType | null> = {
    ok: null,
    low: 'sku.stock_low',
    critical: 'sku.stock_critical',
    out: 'sku.stock_out',
  };

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Re-band the given SKUs and stage an alert for each that got worse.
   *
   * Returns what the caller must `publish()` after the transaction commits.
   * Returning rather than publishing is not a style choice: publishing here
   * would announce a stock level that a later failure in the same transaction
   * is about to roll back.
   */
  async apply(
    tx: Tx,
    skuIds: bigint[],
    actorId: bigint | null,
  ): Promise<StagedNotification[]> {
    if (skuIds.length === 0) return [];

    // One query for the whole order's lines, not one per SKU. A 12-line order
    // must not be 12 round trips inside a transaction that is holding locks.
    //
    // No join to `products` — the alert names the SKU code alone (see the
    // title below for why), so there is nothing on that table this query
    // needs. One fewer join inside a transaction that is already holding row
    // locks on every SKU in it.
    const placeholders = skuIds.map(() => '?').join(',');
    const rows = await tx.$queryRawUnsafe<
      {
        id: bigint;
        code: string;
        stock: number;
        stock_band: StockBand;
        merchant_key: bigint;
        product_id: number;
      }[]
    >(
      `SELECT s.id, l.code, s.stock, s.stock_band, s.merchant_key, s.product_id
         FROM product_skus s
         JOIN sku_list l ON l.id = s.sku_list_id
        WHERE s.id IN (${placeholders})`,
      ...skuIds,
    );

    const staged: StagedNotification[] = [];

    // ▲ The driver returns INT UNSIGNED as BigInt on a raw query. Left as is,
    // `stock` / `product_id` reached the notification's JSON `data` and every
    // worsening alert died with "Do not know how to serialize a BigInt" (the
    // band itself was saved, the alert was lost). Normalised once, here.
    for (const raw of rows) {
      const row = {
        ...raw,
        stock: Number(raw.stock),
        product_id: Number(raw.product_id),
        merchant_key: BigInt(raw.merchant_key),
      };
      const next = StockBandService.bandOf(row.stock);
      if (next === row.stock_band) continue;

      // The band moved either way — persist it. Doing this even on the silent
      // upward path is what re-arms the alert; skipping it would leave a SKU
      // restocked to 400 still marked `out`, and the next slide to zero would
      // pass unnoticed.
      await tx.$executeRawUnsafe(
        `UPDATE product_skus SET stock_band = ? WHERE id = ?`,
        next,
        row.id,
      );

      const worse =
        StockBandService.SEVERITY[next] >
        StockBandService.SEVERITY[row.stock_band];
      if (!worse) continue;

      const type = StockBandService.TYPE[next];
      if (!type) continue;

      // WHOSE stock is this. `merchant_key` 0 is platform stock, which is ours
      // to refill and belongs to whoever holds `products.stock`. Non-zero is a
      // merchant's own wholesale row: it goes to HIM, via audienceOwnerId, so
      // platform stock managers are not handed one alert per merchant per SKU.
      const ownerId = row.merchant_key === 0n ? null : row.merchant_key;

      staged.push(
        await this.notifications.stage(tx, {
          type,
          entityType: 'sku',
          entityId: row.id,
          audienceOwnerId: ownerId,
          // A wholesale SKU names its merchant. He does not hold
          // `products.stock` — that is OUR edit grant, not his — so the
          // permission arm cannot reach him and the addressed arm must.
          // Platform rows name nobody and travel on the permission arm alone.
          targets: ownerId ? [ownerId] : [],
          // THE SKU CODE, not the product title. Deliberately.
          //
          // There is no dedicated notifications page — this single line in a
          // 400px offcanvas IS the whole surface, and it is truncated CSS
          // (single line, ellipsis). A product title is arbitrary-length
          // marketing copy; padding it onto an alert that exists to be scanned
          // in half a second at 2am is how the one piece of information that
          // actually identifies the row — the code an admin types into the
          // stock page's search box — gets pushed off the edge and clipped.
          // The code is short, exact, and unique; that is what belongs here.
          title:
            next === 'out'
              ? `Out of stock · ${row.code}`
              : next === 'critical'
                ? `Critically low · ${row.code}`
                : `Running low · ${row.code}`,
          body:
            next === 'out'
              ? 'No units left — sales paused.'
              : `${row.stock} unit${row.stock === 1 ? '' : 's'} left.`,
          data: {
            skuId: row.id.toString(),
            productId: row.product_id,
            code: row.code,
            stock: row.stock,
            band: next,
            from: row.stock_band,
          },
          // No actor: a band crossing caused by customers buying things was not
          // done BY anybody, and attributing it to whoever confirmed the last
          // order would read as blame.
          actorId,
        }),
      );
    }

    if (staged.length > 0) {
      StockBandService.logger.debug?.(
        `stock band alerts staged: ${staged.length}`,
      );
    }
    return staged;
  }

  /**
   * The non-transactional entry point, for the admin stock page.
   *
   * An admin typing a new figure into `adjustStock` crosses bands too — and
   * that is the one case where a DOWNWARD move is also deliberate. It still
   * notifies: the person who typed it is excluded as the actor (see
   * NotificationsService.resolveTargets), but the rest of the team, and the
   * merchant whose wholesale row it is, have not seen it.
   */
  async applyAndPublish(
    skuIds: bigint[],
    actorId: bigint | null,
  ): Promise<void> {
    try {
      // MUST be a transaction: `stage` reads LAST_INSERT_ID(), which is only
      // correct when the insert and the read share one connection. On the bare
      // pooled client a bulk change (many SKUs in one second) interleaves
      // connections and attaches a merchant's target to ANOTHER SKU's event —
      // that is how a Services merchant got a dropshipping "out of stock" alert.
      const staged = await this.db.$transaction((tx) =>
        this.apply(tx, skuIds, actorId),
      );
      this.notifications.publish(staged);
    } catch (e) {
      StockBandService.logger.error(
        `stock band update failed (stock itself is unaffected): ${(e as Error).message}`,
      );
    }
  }
}
