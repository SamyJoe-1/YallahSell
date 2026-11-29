import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsGateway } from './qs-gateway.service';
import { QsAccountRouter } from './qs-account-router.service';
import { OrdersService } from '../orders/orders.service';
import { ActivityService } from '../activity/activity.service';
import { qsReference } from './qs-payload';
import type { QsHistory } from './qs.types';

export interface TrackingEvent {
  status: string;
  at: string;
  reason: string | null;
  proofUrl: string | null;
}

export interface TrackingTimeline {
  awb: string;
  orderId: string;
  currentStatus: string | null;
  updatedAt: string | null;
  syncedAt: string | null;
  events: TrackingEvent[];
}

export interface TrackingView extends TrackingTimeline {
  /** When Refresh becomes available again. Computed per request, never cached. */
  nextRefreshAt: Date | null;
}

export interface Viewer {
  userId: bigint;
  viewAll: boolean;
  /** 127 — an active agency's merchant set (own + members). */
  agencyIds?: bigint[] | null;
}

const visibleTo = (v: Viewer, merchantId: bigint): boolean =>
  v.viewAll ||
  merchantId === v.userId ||
  (v.agencyIds?.some((i) => i === merchantId) ?? false);

interface ShipRow {
  id: bigint;
  order_id: bigint;
  account_id: number | null;
  awb: string;
  qs_substatus: string | null;
  qs_updated_on: string | null;
  history_synced_at: Date | null;
  manual_refresh_at: Date | null;
  merchant_id: bigint;
  country_code: string;
}

const REFRESH_COOLDOWN_S = 60;
const TIMELINE_TTL_S = 6 * 3600;
const SYNC_CONCURRENCY = 4;

const trackKey = (shipmentId: bigint): string => `qs:track:${shipmentId}`;

/**
 * Shipment tracking: QS's status history, stored and served from OUR database.
 *
 * ── CACHE POLICY ──────────────────────────────────────────────────────────────
 *   Key   qs:track:{shipmentId}   (the timeline only — no viewer-dependent field)
 *   TTL   6h; it exists to reclaim keys, not to keep data fresh
 *   Fresh invalidated (`del`) the moment any event row is written, from the page's
 *         Refresh, the 6-hourly sync or a future webhook — all through `store()`
 *   `nextRefreshAt` is clock-derived and is computed OUTSIDE the cache.
 *   Authorisation runs BEFORE the cache read: a cached timeline is never handed to
 *   someone who may not see that order.
 *
 * ── WHO MAY SEE AN AWB ────────────────────────────────────────────────────────
 *   `orders.viewAll` → any. Everyone else → only shipments of their OWN orders.
 *   A foreign or unknown AWB answers the same "not found".
 *
 * ── RATE LIMIT ────────────────────────────────────────────────────────────────
 *   Refresh: one click per AWB per minute, enforced by ONE atomic conditional
 *   UPDATE on `manual_refresh_at` (race-proof across instances, no Redis needed).
 *   The refusal is deliberately generic — the UI shows a disabled button only.
 */
@Injectable()
export class QsTrackingService {
  private readonly logger = new Logger(QsTrackingService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly gateway: QsGateway,
    private readonly cache: CacheService,
    private readonly router: QsAccountRouter,
    private readonly activity: ActivityService,
    private readonly orders: OrdersService,
  ) {}

  // ── reads ──────────────────────────────────────────────────────────────────

  private async find(awb: string, v: Viewer): Promise<ShipRow> {
    const [row] = await this.db.$queryRaw<ShipRow[]>`
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, o.merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.awb = ${awb.trim()} AND o.deleted_at IS NULL
       ORDER BY s.id DESC LIMIT 1`;
    if (!row || !visibleTo(v, BigInt(row.merchant_id))) {
      throw AppException.notFound('Shipment not found');
    }
    return row;
  }

  private async readTimeline(row: ShipRow): Promise<TrackingTimeline> {
    const [fresh] = await this.db.$queryRaw<
      Pick<ShipRow, 'qs_substatus' | 'qs_updated_on' | 'history_synced_at'>[]
    >`SELECT qs_substatus, qs_updated_on, history_synced_at
        FROM qs_shipments WHERE id = ${row.id}`;
    const events = await this.db.$queryRaw<
      {
        status: string;
        event_at: string;
        reason: string | null;
        proof_url: string | null;
      }[]
    >`SELECT status, event_at, reason, proof_url FROM qs_shipment_events
       WHERE shipment_id = ${row.id} ORDER BY event_at DESC, id DESC`;
    return {
      awb: row.awb,
      orderId: row.order_id.toString(),
      currentStatus: fresh?.qs_substatus ?? null,
      updatedAt: fresh?.qs_updated_on ?? null,
      syncedAt: fresh?.history_synced_at
        ? fresh.history_synced_at.toISOString()
        : null,
      events: events.map((e) => ({
        status: e.status,
        at: e.event_at,
        reason: e.reason || null,
        proofUrl: e.proof_url || null,
      })),
    };
  }

  private withCooldown(t: TrackingTimeline, row: ShipRow): TrackingView {
    const next = row.manual_refresh_at
      ? new Date(row.manual_refresh_at.getTime() + REFRESH_COOLDOWN_S * 1000)
      : null;
    return {
      ...t,
      nextRefreshAt: next && next.getTime() > Date.now() ? next : null,
    };
  }

  /**
   * Public tracking read — the hidden storefront page. Keyed by AWB only, no
   * viewer/merchant scoping (same exposure as any carrier's own tracking page:
   * anyone holding the AWB may see its flow). DB-stored events only — never
   * calls QS live, so an unauthenticated caller cannot trigger outbound calls.
   * Returns null when the AWB is unknown or nothing is stored for it yet.
   */
  async publicView(awb: string): Promise<TrackingTimeline | null> {
    const [row] = await this.db.$queryRaw<
      Pick<ShipRow, 'id' | 'awb' | 'order_id'>[]
    >`
      SELECT s.id, s.awb, s.order_id FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
       WHERE s.awb = ${awb.trim()} AND o.deleted_at IS NULL
       ORDER BY s.id DESC LIMIT 1`;
    if (!row) return null;
    const t = await this.cache.getOrLoad(trackKey(row.id), TIMELINE_TTL_S, () =>
      this.readTimeline(row as ShipRow),
    );
    return t.events.length === 0 ? null : t;
  }

  /** The AWB of an order (latest epoch that has one), scoped like `find`. */
  async awbForOrder(orderId: bigint, v: Viewer): Promise<string> {
    const [r] = await this.db.$queryRaw<{ awb: string; merchant_id: bigint }[]>`
      SELECT s.awb, o.merchant_id
        FROM qs_shipments s JOIN orders o ON o.id = s.order_id
       WHERE s.order_id = ${orderId} AND s.awb IS NOT NULL AND o.deleted_at IS NULL
       ORDER BY s.epoch DESC, s.id DESC LIMIT 1`;
    if (!r || !visibleTo(v, BigInt(r.merchant_id))) {
      throw AppException.notFound('Shipment not found');
    }
    return r.awb;
  }

  /**
   * Correct an order's AWB by hand. ONLY while the order is in DIP (once it is
   * delivered/returned the parcel is history). One transaction, with the order
   * row locked so it cannot leave DIP mid-change: the shipment row for the
   * current epoch is re-pointed (or created, for an order that reached DIP
   * without QS), and the old AWB's stored events are dropped — they describe a
   * different parcel. The owning QS account is re-discovered on the next pull
   * (QsAccountRouter), which runs right after.
   */
  async setAwb(orderId: bigint, awb: string, actorId: bigint): Promise<string> {
    const next = awb.trim();
    if (!/^[A-Za-z0-9_-]{4,40}$/.test(next)) {
      throw AppException.validation(
        'The AWB must be 4–40 letters, digits, "-" or "_".',
        { field: 'awb' },
      );
    }
    const out = await this.db.$transaction(async (tx) => {
      const [o] = await tx.$queryRaw<{ status: string; epoch: number }[]>`
        SELECT status, epoch FROM orders
         WHERE id = ${orderId} AND deleted_at IS NULL FOR UPDATE`;
      if (!o) throw AppException.notFound('Order not found');
      if (o.status !== 'dip') {
        throw AppException.validation(
          'The AWB can only be changed while the order is in DIP.',
        );
      }
      const [dup] = await tx.$queryRaw<{ order_id: bigint }[]>`
        SELECT order_id FROM qs_shipments
         WHERE awb = ${next} AND order_id <> ${orderId} LIMIT 1`;
      if (dup) {
        throw AppException.conflict(
          `This AWB already belongs to order #${dup.order_id}.`,
        );
      }
      const epoch = Number(o.epoch);
      const [s] = await tx.$queryRaw<{ id: bigint; awb: string | null }[]>`
        SELECT id, awb FROM qs_shipments
         WHERE order_id = ${orderId} AND epoch = ${epoch} FOR UPDATE`;
      if (s) {
        if (s.awb === next)
          return { shipmentId: s.id, old: s.awb, changed: false };
        await tx.$executeRaw`
          UPDATE qs_shipments
             SET awb = ${next}, account_id = NULL, state = 'pushed',
                 qs_status_code = NULL, qs_substatus = NULL, qs_updated_on = NULL,
                 history_synced_at = NULL, last_polled_at = NULL, terminal_at = NULL,
                 last_error = NULL, move_error = NULL,
                 pushed_at = COALESCE(pushed_at, NOW()),
                 order_moved_at = COALESCE(order_moved_at, NOW())
           WHERE id = ${s.id}`;
        await tx.$executeRaw`DELETE FROM qs_shipment_events WHERE shipment_id = ${s.id}`;
        return { shipmentId: s.id, old: s.awb, changed: true };
      }
      await tx.$executeRaw`
        INSERT INTO qs_shipments
          (order_id, epoch, qs_reference, awb, state, pushed_at, order_moved_at)
        VALUES (${orderId}, ${epoch}, ${qsReference(orderId, epoch)}, ${next},
                'pushed', NOW(), NOW())`;
      const [c] = await tx.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM qs_shipments WHERE order_id = ${orderId} AND epoch = ${epoch}`;
      return { shipmentId: c.id, old: null, changed: true };
    });
    // Even when unchanged: cheap, and a re-save heals a stale entry.
    await this.orders.invalidateAwbWrite(orderId);
    if (out.changed) {
      await this.cache.del(trackKey(out.shipmentId)).catch(() => undefined);
      this.activity.record({
        action: 'order.awb_changed',
        entityType: 'order',
        entityId: orderId,
        entityLabel: orderId.toString(),
        summary: `Order ${orderId}: AWB ${out.old ?? 'none'} → ${next}`,
        diff: { awb: [out.old, next] },
        actorId,
      });
      // Best-effort: find the owning account and fill the timeline now.
      await this.syncShipment(out.shipmentId);
    }
    return next;
  }

  /** The page's read: stored events first; QS only when nothing is stored yet. */
  async view(awb: string, v: Viewer): Promise<TrackingView> {
    const row = await this.find(awb, v);
    let t = await this.cache.getOrLoad(trackKey(row.id), TIMELINE_TTL_S, () =>
      this.readTimeline(row),
    );
    if (t.events.length === 0) {
      // An AWB with no stored flow (never pulled, or a webhook missed it).
      await this.pull(row);
      await this.cache.del(trackKey(row.id)).catch(() => undefined);
      t = await this.readTimeline(row);
    }
    return this.withCooldown(t, row);
  }

  /** The Refresh button: one per AWB per minute, then a live pull from QS. */
  async refresh(awb: string, v: Viewer): Promise<TrackingView> {
    const row = await this.find(awb, v);
    const claimed = await this.db.$executeRaw`
      UPDATE qs_shipments SET manual_refresh_at = NOW()
       WHERE id = ${row.id}
         AND (manual_refresh_at IS NULL
              OR manual_refresh_at < NOW() - INTERVAL ${REFRESH_COOLDOWN_S} SECOND)`;
    if (claimed === 0) {
      throw AppException.conflict('Please try again in a moment.', {
        rule: 'rate_limited',
      });
    }
    const ok = await this.pull(row);
    if (!ok) {
      throw AppException.conflict(
        'The carrier could not be reached right now. Please try again later.',
      );
    }
    await this.cache.del(trackKey(row.id)).catch(() => undefined);
    const fresh = await this.find(awb, v);
    return this.withCooldown(await this.readTimeline(fresh), fresh);
  }

  // ── writes ─────────────────────────────────────────────────────────────────

  /**
   * Pull one shipment's history and store it. False = no account had it.
   * The account that created the AWB is asked first; if it does not know the AWB
   * (or the shipment predates account tracking), the country's other accounts
   * are asked in priority order — through QsAccountRouter, the one loop.
   */
  private async pull(row: ShipRow): Promise<boolean> {
    return (await this.pullReturning(row)) !== null;
  }

  private async pullReturning(row: ShipRow): Promise<QsHistory | null> {
    const ids = await this.router.accountsFor(row.country_code, row.account_id);
    const hit = await this.router.firstHit(ids, async (accountId) => {
      const r = await this.gateway.statusHistory(accountId, row.awb);
      return r.ok
        ? { kind: 'hit', value: r.data }
        : { kind: 'miss', reason: r.message, down: r.kind !== 'business' };
    });
    if (!hit.ok) {
      this.logger.warn(
        `QS history ${row.awb}: ${hit.misses.map((m) => m.reason).join(' | ') || 'no QS account'}`,
      );
      return null;
    }
    if (row.account_id === null || Number(row.account_id) !== hit.accountId) {
      await this.db.$executeRaw`
        UPDATE qs_shipments SET account_id = ${hit.accountId} WHERE id = ${row.id}`;
    }
    await this.store(row.id, hit.value);
    return hit.value;
  }

  /**
   * THE ONE WRITE PATH. The page, the cron and a future webhook all end here, so
   * the stored flow cannot differ by who asked. Idempotent: replaying the same
   * history inserts nothing.
   */
  async store(shipmentId: bigint, h: QsHistory): Promise<number> {
    let inserted = 0;
    const rows = h.events.filter((e) => e.status || e.at);
    for (let i = 0; i < rows.length; i += 100) {
      const part = rows.slice(i, i + 100);
      const args: unknown[] = [];
      const ph = part.map((e) => {
        const key = createHash('md5')
          .update(`${e.status}|${e.at}|${e.reason ?? ''}`)
          .digest('hex');
        args.push(
          shipmentId,
          key,
          e.status.slice(0, 190),
          e.at.slice(0, 30),
          e.reason ? e.reason.slice(0, 500) : null,
          e.proofUrl ? e.proofUrl.slice(0, 500) : null,
        );
        return '(?,?,?,?,?,?)';
      });
      inserted += await this.db.$executeRawUnsafe(
        `INSERT IGNORE INTO qs_shipment_events
           (shipment_id, event_key, status, event_at, reason, proof_url)
         VALUES ${ph.join(',')}`,
        ...args,
      );
    }
    await this.db.$executeRaw`
      UPDATE qs_shipments
         SET qs_status_code = ${h.currentCode}, qs_substatus = ${h.currentSubstatus},
             qs_updated_on = ${h.updatedAt}, history_synced_at = NOW()
       WHERE id = ${shipmentId}`;
    // Always: current status and sync time change even when no event is new.
    await this.cache.del(trackKey(shipmentId)).catch(() => undefined);
    await this.orders.invalidateQsByShipment(shipmentId);
    return inserted;
  }

  /**
   * The 6-hourly sweep (called by the cron): every shipment QS still has open and
   * whose order is still WFD or DIP, oldest-synced first. Bounded per run and
   * gentle on QS (small pool). An auth failure drops THAT account for the run.
   */
  async syncOpen(limit = 2000): Promise<{ checked: number; added: number }> {
    // `added` = shipments whose history was pulled and stored.
    const rows = await this.db.$queryRaw<ShipRow[]>`
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, o.merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.state = 'pushed' AND s.awb IS NOT NULL
         AND o.status IN ('wfd','dip') AND o.deleted_at IS NULL
       ORDER BY COALESCE(s.history_synced_at, '1970-01-01'), s.id
       LIMIT ${limit}`;
    const out = { checked: 0, added: 0 };
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < rows.length) {
        const row = rows[cursor++];
        out.checked++;
        if (await this.pull(row)) out.added++;
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(SYNC_CONCURRENCY, rows.length) }, worker),
    );
    return out;
  }

  /** One shipment by id → pull + store; returns QS's answer (null = none). */
  async pullHistory(shipmentId: bigint): Promise<QsHistory | null> {
    const [row] = await this.db.$queryRaw<ShipRow[]>`
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, 0 AS merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.id = ${shipmentId}`;
    if (!row?.awb) return null;
    return this.pullReturning(row);
  }

  /** One shipment by id (used when a parcel just reached a final status). */
  async syncShipment(shipmentId: bigint): Promise<void> {
    const [row] = await this.db.$queryRaw<ShipRow[]>`
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, 0 AS merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.id = ${shipmentId}`;
    if (row?.awb) await this.pull(row).catch(() => false);
  }
}
