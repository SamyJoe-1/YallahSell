import { Inject, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { QsGateway } from './qs-gateway.service';
import { QsAccountService } from './qs-account.service';
import { QsTrackingService } from './qs-tracking.service';
import { QsAccountRouter } from './qs-account-router.service';
import { OrdersService } from '../orders/orders.service';
import { QsSettingsService } from './qs-settings.service';
import type { QsSettings } from './qs-settings.service';
import { buildQsPayload, qsReference } from './qs-payload';
import type { QsOrderInput } from './qs-payload';
import { isFinal, mapQsStatus } from './qs-status';
import { QS_ORDER_MOVER } from './qs-order-mover';
import { QsAttemptService } from './qs-attempt.service';
import type { DispatchSource } from '../orders/dispatch-gate';
import { cancelPendingPriceRequests } from '../orders/order-lock';
import type { QsOrderMover } from './qs-order-mover';
import type { ShipmentState } from './qs.types';

export type PushOutcome =
  | 'pushed' // QS has it and (if asked) the order moved to DIP
  | 'already' // a shipment already exists — nothing new created
  | 'out_of_stock'
  | 'invalid' // our own validation refused it (missing address, zero COD…)
  | 'failed' // QS refused or the call failed; retryable per attempts
  | 'skipped'; // not a WFD order / not in scope

export interface PushResult {
  orderId: bigint;
  outcome: PushOutcome;
  awb: string | null;
  moved: boolean;
  message: string;
}

export interface PushOptions {
  actorId: bigint;
  /** True = after QS accepts, also move the order WFD → DIP. */
  moveOrders: boolean;
  /** Who is asking — recorded on the attempt. Defaults to the cron ('auto'). */
  source?: DispatchSource;
}

interface OrderRow {
  id: bigint;
  epoch: number;
  status: string;
  client_name: string;
  client_phone: string;
  client_phone_e164: string;
  client_email: string | null;
  city: string | null;
  area: string | null;
  client_address: string | null;
  client_national_address: string | null;
  client_lat: Prisma.Decimal | null;
  client_lng: Prisma.Decimal | null;
  cod: Prisma.Decimal | null;
  country_code: string;
  /** The QS account of this order's country (068). Set by pushOrders. */
  accountId: number;
  stock_managed: number | bigint | boolean;
  stock_applied_at: Date | null;
  /** 119 — the order's fee profile's ID prefix (sent to QS in front of the id). */
  id_prefix: string | null;
  /** 120 — the order's fee profile's ID suffix (sent to QS after the id). */
  id_suffix: string | null;
}
interface ItemRow {
  order_id: bigint;
  sku_id: bigint;
  code: string;
  qty: number;
  unit_price: Prisma.Decimal | null;
}
interface ShipRow {
  id: bigint;
  order_id: bigint;
  epoch: number;
  account_id: number | null;
  qs_reference: string;
  awb: string | null;
  state: ShipmentState;
  attempts: number;
  order_moved_at: Date | null;
}

const num = (v: Prisma.Decimal | number | string | null | undefined): number =>
  v === null || v === undefined ? 0 : Number(String(v));
const chunk = <T>(a: T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
};

/** Parallel QS create calls. QS is a third party: gentle, not a stampede. */
const PUSH_CONCURRENCY = 4;
/** A `pushing` row older than this had its process die mid-call; reclaimable. */
const STALE_PUSHING_MIN = 2;

/**
 * The heart: push WFD orders to QS, and follow their parcels to the end.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * "DB TRANSACTION" ACROSS A HTTP CALL — WHAT IS ACTUALLY POSSIBLE
 * ─────────────────────────────────────────────────────────────────────────────
 * MySQL cannot roll back a parcel at QS, so a literal all-or-nothing does not
 * exist. What does: an OUTBOX + an IDEMPOTENT remote call.
 *
 *   1. INSERT qs_shipments (order, epoch, deterministic reference) — state
 *      `pushing`. `uq_qs_ship_order` makes a second concurrent push (button +
 *      cron) collide here instead of double-shipping.
 *   2. Call QS. The reference is deterministic, and QS answers a repeated
 *      reference with code 22 + the ORIGINAL AWB, so a timeout or a crash
 *      between 2 and 3 is repaired by simply asking again.
 *   3. UPDATE the row with the AWB (state `pushed`).
 *   4. Move the order WFD → DIP through the mover (a real DB transaction inside
 *      OrderMutationsService). If that fails the AWB is already safe in step 3
 *      and `reconcile()` retries the move; the order can never end up with a
 *      parcel QS has and no record of it here.
 *
 * QS DOES NOT CHECK STOCK ON CREATE (verified: it accepted 99,999 pieces and a
 * zero-stock SKU). Its quantity endpoint is therefore the ONLY gate, and it is
 * applied per BATCH with a running balance, so two orders in one batch cannot
 * both claim the last unit.
 */
@Injectable()
export class QsShipmentService {
  private readonly logger = new Logger(QsShipmentService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly gateway: QsGateway,
    private readonly settings: QsSettingsService,
    @Inject(QS_ORDER_MOVER) private readonly mover: QsOrderMover,
    private readonly attempts: QsAttemptService,
    private readonly accounts: QsAccountService,
    private readonly tracking: QsTrackingService,
    private readonly router: QsAccountRouter,
    private readonly orders: OrdersService,
  ) {}

  // ───────────────────────────────────────────────────────────────────────────
  // PUSH
  // ───────────────────────────────────────────────────────────────────────────

  async pushOrders(ids: bigint[], opts: PushOptions): Promise<PushResult[]> {
    const unique = [...new Set(ids.map((i) => i.toString()))].map((s) =>
      BigInt(s),
    );
    if (unique.length === 0) return [];
    const cfg = await this.settings.get();
    if (opts.moveOrders && !cfg.enabled) {
      // A "test push" (moveOrders=false) is allowed while disabled; anything that
      // changes an order's status is not.
      throw AppException.conflict(
        'QS Integration is disabled — only test pushes (no status move) are allowed.',
      );
    }

    const orders = await this.loadOrders(unique);
    const results = new Map<string, PushResult>();
    const res = (
      orderId: bigint,
      outcome: PushOutcome,
      message: string,
      extra: Partial<PushResult> = {},
    ): void => {
      results.set(orderId.toString(), {
        orderId,
        outcome,
        awb: null,
        moved: false,
        message,
        ...extra,
      });
    };

    // A country with no usable QS account has no QS integration: its orders are
    // skipped here and move like any other. WHICH of its accounts ships an order
    // is decided below, by stock (QsAccountRouter.stockPicker).
    const accountOf = await this.accounts.usableByCountry();
    const candidates: OrderRow[] = [];
    for (const id of unique) {
      const o = orders.get(id.toString());
      if (!o) res(id, 'skipped', 'Order not found (or deleted).');
      else if (o.status !== 'wfd') {
        res(id, 'skipped', `Order is ${o.status}, not WFD.`);
      } else if (!accountOf.get(o.country_code.toUpperCase())?.length) {
        res(
          id,
          'skipped',
          `No QS account for ${o.country_code} — not a QS country.`,
        );
      } else candidates.push(o);
    }
    if (candidates.length === 0) return this.ordered(unique, results);

    const items = await this.loadItems(candidates.map((o) => o.id));

    // A parcel QS already holds needs no stock gate: its units were vetted when
    // it was created, and re-asking QS now (after other orders drained the shelf)
    // would wrongly refuse an order that is already shipped.
    const held = await this.loadHeldAwbs(candidates);
    const fresh = candidates.filter((o) => !held.has(o.id.toString()));
    const toPush: OrderRow[] = candidates.filter((o) =>
      held.has(o.id.toString()),
    );

    if (fresh.length > 0) {
      // OUR shelf first (no QS call wasted, no parcel minted that we could not
      // then deduct), then QS's.
      const local = await this.checkLocalStock(fresh, items);
      const afterLocal: OrderRow[] = [];
      for (const o of fresh) {
        const v = local.get(o.id.toString())!;
        if (v.ok) afterLocal.push(o);
        else {
          await this.markBlocked(o, 'out_of_stock', v.message);
          res(o.id, 'out_of_stock', v.message);
          await this.logRefusal(o, opts, v.message);
        }
      }
      if (afterLocal.length > 0) {
        // WHICH ACCOUNT: the first of the order's country accounts (priority
        // order) that carries every SKU with enough stock — see QsAccountRouter.
        // In id order, so the first order to ask gets the unit.
        const picker = this.router.stockPicker([
          ...new Set(
            afterLocal.flatMap((o) =>
              (items.get(o.id.toString()) ?? []).map((i) => i.code),
            ),
          ),
        ]);
        for (const o of [...afterLocal].sort((a, b) =>
          a.id < b.id ? -1 : 1,
        )) {
          const need = new Map<string, number>();
          for (const l of items.get(o.id.toString()) ?? []) {
            need.set(l.code, (need.get(l.code) ?? 0) + Number(l.qty));
          }
          const p = await picker.pick(
            accountOf.get(o.country_code.toUpperCase()) ?? [],
            need,
          );
          if (p.ok) {
            o.accountId = p.accountId;
            toPush.push(o);
          } else if (p.kind === 'unavailable') {
            // Refusing to push blind: QS accepts anything, so without its stock
            // answer we would mint phantom parcels. Nothing was claimed, no
            // attempt consumed.
            res(o.id, 'failed', p.message);
            await this.logRefusal(o, opts, p.message);
          } else {
            await this.markBlocked(o, 'out_of_stock', p.message);
            res(o.id, 'out_of_stock', p.message);
            await this.logRefusal(o, opts, p.message);
          }
        }
      }
    }

    // An auth failure aborts THAT ACCOUNT's remaining orders only — another
    // country's account is unaffected.
    const authFailed = new Set<number>();
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < toPush.length) {
        const o = toPush[cursor++];
        if (authFailed.has(o.accountId)) continue;
        const r = await this.pushOne(
          o,
          items.get(o.id.toString()) ?? [],
          opts,
          cfg.maxPushAttempts,
        );
        if (r.authFailed) authFailed.add(o.accountId);
        results.set(o.id.toString(), r.result);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(PUSH_CONCURRENCY, toPush.length) }, worker),
    );
    // An auth failure aborts the batch: every remaining order would fail the same
    // way and burn an attempt each. They stay untouched for the next run.
    for (const o of toPush) {
      if (!results.has(o.id.toString())) {
        res(o.id, 'failed', 'Not attempted — QS rejected the credentials.');
      }
    }
    return this.ordered(unique, results);
  }

  private ordered(ids: bigint[], m: Map<string, PushResult>): PushResult[] {
    return ids.map((i) => m.get(i.toString())!).filter(Boolean);
  }

  private async pushOne(
    o: OrderRow,
    lines: ItemRow[],
    opts: PushOptions,
    maxAttempts: number,
  ): Promise<{ result: PushResult; authFailed: boolean }> {
    const mk = (
      outcome: PushOutcome,
      message: string,
      extra: Partial<PushResult> = {},
    ): PushResult => ({
      orderId: o.id,
      outcome,
      awb: null,
      moved: false,
      message,
      ...extra,
    });

    // ONE PARCEL PER ORDER, EVER. If QS already has this order (an earlier
    // epoch, before a Reset — it may even be delivered by now) reuse that AWB.
    // Done BEFORE the payload is built: an order that already has its parcel
    // does not need a valid new one, so an empty address must not block this.
    const epoch0 = Number(o.epoch);
    if (await this.adoptEarlierParcel(o, epoch0)) {
      const [row0] = await this.db.$queryRaw<ShipRow[]>`
        SELECT id, order_id, epoch, account_id, qs_reference, awb, state, attempts, order_moved_at
          FROM qs_shipments WHERE order_id = ${o.id} AND epoch = ${epoch0}`;
      return {
        result: await this.finishExisting(o, row0, opts, true, mk),
        authFailed: false,
      };
    }

    const input: QsOrderInput = {
      id: o.id,
      idPrefix: o.id_prefix,
      idSuffix: o.id_suffix,
      epoch: Number(o.epoch),
      clientName: o.client_name,
      clientPhone: o.client_phone,
      clientPhoneE164: o.client_phone_e164,
      clientEmail: o.client_email,
      city: o.city,
      area: o.area,
      address: o.client_address,
      nationalAddress: o.client_national_address,
      lat: o.client_lat === null ? null : num(o.client_lat),
      lng: o.client_lng === null ? null : num(o.client_lng),
      codAmount: num(o.cod),
      items: lines.map((l) => ({
        sku: l.code,
        qty: Number(l.qty),
        price: num(l.unit_price),
        imageUrl: null,
      })),
    };
    const built = buildQsPayload(input);
    if (!built.ok) {
      const msg = built.problems.join('; ');
      await this.markBlocked(o, 'failed', `Invalid for QS: ${msg}`);
      await this.logRefusal(o, opts, `Invalid for QS: ${msg}`);
      return { result: mk('invalid', msg), authFailed: false };
    }
    let payload = built.payload;
    const epoch = Number(o.epoch);

    // Claim (or find) the one shipment row for this (order, epoch). The picked
    // account replaces an older one only while no parcel exists yet AND no call
    // may still be in flight there (state 'pushing' with attempts > 0 = a crash
    // mid-call: that retry MUST go back to the same account, whose duplicate-
    // reference answer (code 22) is what makes it idempotent).
    const picked = o.accountId ?? null;
    await this.db.$executeRaw`
      INSERT INTO qs_shipments (order_id, epoch, account_id, qs_reference, state, attempts)
      VALUES (${o.id}, ${epoch}, ${picked}, ${qsReference(o.id, epoch)}, 'pushing', 0)
      ON DUPLICATE KEY UPDATE
        account_id = IF(awb IS NULL AND NOT (state = 'pushing' AND attempts > 0),
                        COALESCE(VALUES(account_id), account_id), account_id)`;
    const [row] = await this.db.$queryRaw<ShipRow[]>`
      SELECT id, order_id, epoch, account_id, qs_reference, awb, state, attempts, order_moved_at
        FROM qs_shipments WHERE order_id = ${o.id} AND epoch = ${epoch}`;

    if (row.awb) {
      // QS already has it (an earlier run, or another worker). Just finish the move.
      return {
        result: await this.finishExisting(o, row, opts, false, mk),
        authFailed: false,
      };
    }
    if (row.attempts >= maxAttempts && row.state === 'failed') {
      await this.logRefusal(
        o,
        opts,
        `Gave up after ${row.attempts} attempts — retry it manually.`,
      );
      return {
        result: mk(
          'failed',
          `Gave up after ${row.attempts} attempts — retry it manually.`,
        ),
        authFailed: false,
      };
    }
    const claimed = await this.db.$executeRaw`
      UPDATE qs_shipments
         SET state = 'pushing', attempts = attempts + 1, last_error = NULL
       WHERE id = ${row.id}
         AND ( state IN ('failed','out_of_stock')
               OR (state = 'pushing'
                   AND (attempts = 0
                        OR updated_at < NOW() - INTERVAL ${STALE_PUSHING_MIN} MINUTE)) )`;
    if (claimed === 0) {
      return {
        result: mk(
          'failed',
          'Another worker is pushing this order right now — try again in a moment.',
        ),
        authFailed: false,
      };
    }

    // The order was read when the batch started. From the claim on its price is
    // locked, so read the COD again: FOR UPDATE waits for an edit in flight.
    const [fresh] = await this.db.$queryRaw<{ cod: Prisma.Decimal | null }[]>`
      SELECT COALESCE(final_total, grand_total) AS cod
        FROM orders WHERE id = ${o.id} FOR UPDATE`;
    if (fresh && num(fresh.cod) !== input.codAmount) {
      const again = buildQsPayload({ ...input, codAmount: num(fresh.cod) });
      if (again.ok) payload = again.payload;
    }

    const accountId = Number(row.account_id ?? picked);
    const r = await this.gateway.createOrder(accountId, payload, o.id);
    let awb: string | null = null;
    let recovered = false;
    if (r.ok) {
      awb = r.data.awb;
    } else if (r.code === '22' && typeof r.extra.awb === 'string') {
      // "Reference already created" — the earlier response was lost. Adopt it.
      awb = r.extra.awb;
      recovered = true;
    } else {
      const retryable = r.kind === 'network' || r.kind === 'protocol';
      await this.db.$executeRaw`
        UPDATE qs_shipments
           SET state = 'failed', last_error = ${r.message.slice(0, 500)},
               last_error_code = ${r.code ?? r.kind},
               request_json = ${JSON.stringify(payload)}
         WHERE id = ${row.id}`;
      await this.logRefusal(o, opts, `QS: ${r.message}`);
      return {
        result: mk('failed', `${r.message}${retryable ? ' (will retry)' : ''}`),
        authFailed: r.kind === 'auth',
      };
    }

    await this.db.$executeRaw`
      UPDATE qs_shipments
         SET awb = ${awb}, state = 'pushed', pushed_at = NOW(), last_error = NULL,
             last_error_code = NULL, request_json = ${JSON.stringify(payload)}
       WHERE id = ${row.id}`;
    await this.cancelPriceRequest(o.id);
    // The order now has an AWB — the orders list must show it at once.
    await this.orders.invalidateAwbWrite(o.id);
    await this.purgeStaleRows(o.id, epoch);
    const moved = opts.moveOrders
      ? await this.moveToDip(row, o.status, opts.actorId, opts.source)
      : false;
    return {
      result: mk(
        'pushed',
        recovered
          ? `Recovered existing QS parcel ${awb}.`
          : `Created at QS as ${awb}.`,
        { awb, moved },
      ),
      authFailed: false,
    };
  }

  /**
   * The order already has a parcel at QS: finish the move, and — when the parcel
   * was just carried over from an earlier epoch — read its status NOW and let
   * the order follow (it may already be delivered / returned), rather than
   * waiting for the cron.
   */
  private async finishExisting(
    o: OrderRow,
    row: ShipRow,
    opts: PushOptions,
    adopted: boolean,
    mk: (
      outcome: PushOutcome,
      message: string,
      extra?: Partial<PushResult>,
    ) => PushResult,
  ): Promise<PushResult> {
    const moved = opts.moveOrders
      ? await this.moveToDip(row, o.status, opts.actorId, opts.source)
      : false;
    if (adopted && opts.moveOrders) {
      try {
        const h = await this.tracking.pullHistory(row.id);
        if (h) {
          await this.applyStatus(
            row.id,
            {
              code: h.currentCode,
              substatus: h.currentSubstatus,
              updatedOn: h.updatedAt,
            },
            await this.settings.get(),
          );
        }
      } catch (e) {
        this.logger.warn(
          `Reused parcel ${row.awb}: status check failed — the cron will retry: ${(e as Error).message}`,
        );
      }
    }
    return mk(
      'already',
      adopted
        ? `Already at QS as ${row.awb} (reused after Reset).`
        : `Already at QS as ${row.awb}.`,
      { awb: row.awb, moved },
    );
  }

  /** Record why an order was NOT sent, without disturbing a shipment that is already live. */
  private async markBlocked(
    o: OrderRow,
    state: 'out_of_stock' | 'failed',
    message: string,
  ): Promise<void> {
    const epoch = Number(o.epoch);
    await this.db.$executeRaw`
      INSERT INTO qs_shipments (order_id, epoch, qs_reference, state, last_error)
      VALUES (${o.id}, ${epoch}, ${qsReference(o.id, epoch)}, ${state}, ${message.slice(0, 500)})
      ON DUPLICATE KEY UPDATE
        state = IF(state IN ('pushing','failed','out_of_stock'), VALUES(state), state),
        last_error = IF(state IN ('failed','out_of_stock'), VALUES(last_error), last_error)`;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // STOCK
  // ───────────────────────────────────────────────────────────────────────────

  // ───────────────────────────────────────────────────────────────────────────
  // MOVES (all through the mover port)
  // ───────────────────────────────────────────────────────────────────────────

  private async moveToDip(
    row: Pick<ShipRow, 'id' | 'order_moved_at'>,
    currentStatus: string,
    actorId: bigint,
    source: DispatchSource = 'auto',
  ): Promise<boolean> {
    if (row.order_moved_at) return true;
    if (currentStatus === 'dip') {
      await this.db.$executeRaw`
        UPDATE qs_shipments SET order_moved_at = NOW(), move_error = NULL WHERE id = ${row.id}`;
      return true;
    }
    const [s] = await this.db.$queryRaw<{ order_id: bigint }[]>`
      SELECT order_id FROM qs_shipments WHERE id = ${row.id}`;
    try {
      await this.mover.move(s.order_id, 'dip', actorId, source);
      await this.db.$executeRaw`
        UPDATE qs_shipments SET order_moved_at = NOW(), move_error = NULL WHERE id = ${row.id}`;
      return true;
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      await this.db.$executeRaw`
        UPDATE qs_shipments SET move_error = ${`WFD→DIP: ${msg}`} WHERE id = ${row.id}`;
      return false;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // SYNC — follow open parcels to delivered / returned
  // ───────────────────────────────────────────────────────────────────────────

  async syncOpen(limit = 500): Promise<{
    checked: number;
    delivered: number;
    returned: number;
    cancelled: number;
    unknownAwb: number;
    unrecognisedCodes: string[];
    error: string | null;
  }> {
    const cfg = await this.settings.get();
    const out = {
      checked: 0,
      delivered: 0,
      returned: 0,
      cancelled: 0,
      unknownAwb: 0,
      unrecognisedCodes: [] as string[],
      error: null as string | null,
    };
    // Oldest-polled first, so a backlog is worked fairly across runs.
    const open = await this.db.$queryRaw<ShipRow[]>`
      SELECT id, order_id, epoch, account_id, qs_reference, awb, state, attempts, order_moved_at
        FROM qs_shipments
       WHERE state = 'pushed' AND awb IS NOT NULL AND account_id IS NOT NULL
       ORDER BY COALESCE(last_polled_at, '1970-01-01'), id
       LIMIT ${limit}`;
    const unrecognised = new Set<string>();

    const byAccount = new Map<number, ShipRow[]>();
    for (const s of open) {
      const a = Number(s.account_id);
      const g = byAccount.get(a) ?? [];
      g.push(s);
      byAccount.set(a, g);
    }
    for (const [accountId, rows] of byAccount) {
      for (const part of chunk(rows, 100)) {
        const r = await this.gateway.bulkTracking(
          accountId,
          part.map((s) => s.awb!),
        );
        if (!r.ok) {
          out.error = r.message;
          break;
        }
        const byAwb = new Map(r.data.map((t) => [t.awb, t]));
        for (const s of part) {
          out.checked++;
          const t = byAwb.get(s.awb!);
          if (!t) {
            out.unknownAwb++;
            await this.db.$executeRaw`
            UPDATE qs_shipments SET last_polled_at = NOW(),
                   last_error = 'QS does not return this AWB in bulk tracking'
             WHERE id = ${s.id}`;
            continue;
          }
          const a = await this.applyStatus(s.id, t, cfg);
          if (!a.recognised) unrecognised.add(`${t.code}/${t.substatus}`);
          if (a.outcome === 'closed') {
            // The parcel just closed: store its final events once, now, because
            // the 6-hourly history sweep only covers shipments still open.
            void this.tracking.syncShipment(s.id);
            if (a.hold) out.cancelled++;
            else if (a.status === 'delivered') out.delivered++;
            else if (a.status === 'returned') out.returned++;
          }
        }
      }
    }
    out.unrecognisedCodes = [...unrecognised];
    if (out.unrecognisedCodes.length > 0) {
      this.logger.warn(
        `QS statuses not in the vocabulary (treated as no change, order stays in DIP): ${out.unrecognisedCodes.join(', ')}`,
      );
    }
    return out;
  }

  /**
   * THE ONE PLACE a QS status lands on our side — the 6-hourly sync and the
   * webhook both call it. Not final → record it, the order stays where it is.
   * delivered / returned → close the shipment (exactly once: `state = 'pushed'`
   * guard) and move the order to match. A QS cancel is a HOLD: the shipment is
   * marked `cancelled`, the order is left in DIP for a person to decide.
   */
  async applyStatus(
    shipmentId: bigint,
    t: { code: string; substatus: string; updatedOn: string | null },
    cfg: QsSettings,
  ): Promise<{
    outcome: 'open' | 'closed' | 'noop';
    status: 'dip' | 'delivered' | 'returned';
    hold: boolean;
    recognised: boolean;
  }> {
    // The stored status changes below on every path — drop the cached view of it.
    await this.orders.invalidateQsByShipment(shipmentId);
    const m = mapQsStatus(t.code, cfg.statusMap);
    if (!isFinal(m)) {
      await this.db.$executeRaw`
        UPDATE qs_shipments
           SET qs_status_code = ${t.code}, qs_substatus = ${t.substatus},
               qs_updated_on = ${t.updatedOn}, last_polled_at = NOW(), last_error = NULL
         WHERE id = ${shipmentId}`;
      return {
        outcome: 'open',
        status: 'dip',
        hold: false,
        recognised: m.recognised,
      };
    }
    const shipState = m.hold ? 'cancelled' : m.status;
    const won = await this.db.$executeRaw`
      UPDATE qs_shipments
         SET state = ${shipState}, qs_status_code = ${t.code},
             qs_substatus = ${t.substatus}, qs_updated_on = ${t.updatedOn},
             last_polled_at = NOW(), terminal_at = NOW(), last_error = NULL,
             move_error = ${
               m.hold
                 ? 'QS cancelled this parcel — the order is still open here and needs a decision.'
                 : null
             }
       WHERE id = ${shipmentId} AND state = 'pushed'`;
    if (won === 0) {
      return {
        outcome: 'noop',
        status: m.status,
        hold: m.hold,
        recognised: m.recognised,
      };
    }
    const actor = cfg.systemActorId;
    if (!m.hold && m.status !== 'dip' && cfg.enabled && actor) {
      await this.applyFinalMove(shipmentId, m.status, actor);
    }
    return {
      outcome: 'closed',
      status: m.status,
      hold: m.hold,
      recognised: m.recognised,
    };
  }

  /** delivered / returned → move the order to match, dragging it through DIP first if needed. */
  private async applyFinalMove(
    shipmentId: bigint,
    to: 'delivered' | 'returned',
    actorId: bigint,
  ): Promise<boolean> {
    const [s] = await this.db.$queryRaw<
      { order_id: bigint; order_moved_at: Date | null; status: string | null }[]
    >`
      SELECT s.order_id, s.order_moved_at, o.status
        FROM qs_shipments s LEFT JOIN orders o ON o.id = s.order_id
       WHERE s.id = ${shipmentId}`;
    try {
      if (s.status === to) {
        // Someone already moved it by hand — nothing to do but record that.
      } else {
        if (s.status === 'wfd')
          await this.mover.move(s.order_id, 'dip', actorId);
        else if (s.status !== 'dip') {
          throw new Error(
            `order is ${s.status ?? 'missing'}, cannot follow QS to ${to}`,
          );
        }
        await this.mover.move(s.order_id, to, actorId);
      }
      await this.db.$executeRaw`
        UPDATE qs_shipments
           SET final_moved_at = NOW(), order_moved_at = COALESCE(order_moved_at, NOW()),
               move_error = NULL
         WHERE id = ${shipmentId}`;
      return true;
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 480);
      await this.db.$executeRaw`
        UPDATE qs_shipments SET move_error = ${`→${to}: ${msg}`} WHERE id = ${shipmentId}`;
      return false;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // RECONCILE + CATCH-UP (the cron's other jobs)
  // ───────────────────────────────────────────────────────────────────────────

  /** Repair every half-finished state. Returns how many rows it advanced. */
  async reconcile(): Promise<{
    repushed: number;
    moved: number;
    finalised: number;
  }> {
    const cfg = await this.settings.get();
    const actor = cfg.systemActorId;
    const out = { repushed: 0, moved: 0, finalised: 0 };
    if (!cfg.enabled || !actor) return out;

    // 1. `pushing` rows whose process died: ask QS again (reference-idempotent).
    const stale = await this.db.$queryRaw<{ order_id: bigint }[]>`
      SELECT order_id FROM qs_shipments
       WHERE state = 'pushing' AND updated_at < NOW() - INTERVAL ${STALE_PUSHING_MIN} MINUTE
       LIMIT 200`;
    if (stale.length > 0) {
      const r = await this.pushOrders(
        stale.map((s) => s.order_id),
        {
          actorId: actor,
          moveOrders: true,
        },
      );
      out.repushed = r.filter(
        (x) => x.outcome === 'pushed' || x.outcome === 'already',
      ).length;
    }

    // 2. QS has the parcel, the order never left WFD.
    const unmoved = await this.db.$queryRaw<
      { id: bigint; order_moved_at: Date | null; status: string | null }[]
    >`
      SELECT s.id, s.order_moved_at, o.status
        FROM qs_shipments s JOIN orders o ON o.id = s.order_id
       WHERE s.state = 'pushed' AND s.awb IS NOT NULL AND s.order_moved_at IS NULL
         AND o.status IN ('wfd','dip') AND o.deleted_at IS NULL
       LIMIT 200`;
    for (const u of unmoved) {
      if (await this.moveToDip(u, u.status ?? '', actor)) out.moved++;
    }

    // 3. QS said delivered/returned, the order did not follow.
    const pending = await this.db.$queryRaw<{ id: bigint; state: string }[]>`
      SELECT id, state FROM qs_shipments
       WHERE state IN ('delivered','returned') AND final_moved_at IS NULL LIMIT 200`;
    for (const p of pending) {
      if (
        await this.applyFinalMove(
          p.id,
          p.state as 'delivered' | 'returned',
          actor,
        )
      ) {
        out.finalised++;
      }
    }
    return out;
  }

  /**
   * WFD orders nobody pushed (a human left them, the button failed, QS was down,
   * or they were out of stock last time). This is the "every 6 hours, move all
   * WFD" sweep, and it is also how an out-of-stock order gets retried once QS is
   * restocked.
   */
  async catchUpWfd(limit = 200): Promise<PushResult[]> {
    const cfg = await this.settings.get();
    if (!cfg.enabled || !cfg.systemActorId) return [];
    const rows = await this.db.$queryRaw<{ id: bigint }[]>(Prisma.sql`
      SELECT o.id
        FROM orders o
        JOIN countries c ON c.id = o.country_id
        JOIN qs_accounts a ON a.country_code = c.code AND a.enabled = 1
        LEFT JOIN qs_shipments s ON s.order_id = o.id AND s.epoch = o.epoch
       WHERE o.status = 'wfd' AND o.deleted_at IS NULL
         AND (s.id IS NULL
              OR s.state = 'out_of_stock'
              OR (s.state = 'failed' AND s.attempts < ${cfg.maxPushAttempts}))
       ORDER BY o.id
       LIMIT ${limit}`);
    if (rows.length === 0) return [];
    return this.pushOrders(
      rows.map((r) => r.id),
      {
        actorId: cfg.systemActorId,
        moveOrders: true,
      },
    );
  }

  /**
   * A person pressing WFD → DIP again is a deliberate retry: forgive the attempt
   * counter on those orders' unshipped rows so "gave up after N" never traps them.
   */
  async forgiveAttempts(orderIds: bigint[]): Promise<void> {
    if (orderIds.length === 0) return;
    await this.db.$executeRaw(Prisma.sql`
      UPDATE qs_shipments s
        JOIN orders o ON o.id = s.order_id AND o.epoch = s.epoch
         SET s.attempts = 0, s.state = 'failed', s.last_error = NULL
       WHERE s.order_id IN (${Prisma.join(orderIds)})
         AND s.awb IS NULL AND s.state IN ('failed','out_of_stock')`);
  }

  /** Reset the attempt counter so the next run (or a manual push) tries again. */
  async retry(shipmentIds: bigint[]): Promise<number> {
    if (shipmentIds.length === 0) return 0;
    return this.db.$executeRaw(Prisma.sql`
      UPDATE qs_shipments s
        JOIN orders o ON o.id = s.order_id AND o.epoch = s.epoch
         SET s.attempts = 0, s.state = 'failed', s.last_error = NULL
       WHERE s.id IN (${Prisma.join(shipmentIds)})
         AND s.awb IS NULL AND s.state IN ('failed','out_of_stock')`);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // reads
  // ───────────────────────────────────────────────────────────────────────────

  /** Orders (of these) whose CURRENT epoch already has an AWB at QS. */
  /**
   * Orders (of these) that ALREADY have a parcel at QS — in ANY epoch. A Reset
   * raises the epoch but does not un-ship the parcel (it may even be delivered
   * by now), so "has an AWB" is a fact about the ORDER, not about one epoch.
   */
  private async loadHeldAwbs(orders: OrderRow[]): Promise<Set<string>> {
    if (orders.length === 0) return new Set();
    const rows = await this.db.$queryRaw<{ order_id: bigint }[]>(
      Prisma.sql`
        SELECT DISTINCT order_id FROM qs_shipments
         WHERE order_id IN (${Prisma.join(orders.map((o) => o.id))})
           AND awb IS NOT NULL`,
    );
    return new Set(rows.map((r) => r.order_id.toString()));
  }

  /**
   * The order has a parcel from an EARLIER epoch (it was Reset): carry that AWB
   * onto the current epoch's row instead of creating a second parcel. The row is
   * (re)opened as `pushed` with its QS status cleared, so the very next status
   * check — done right after, below — applies whatever QS says now (e.g.
   * delivered) to the order.
   */
  private async adoptEarlierParcel(
    o: OrderRow,
    epoch: number,
  ): Promise<boolean> {
    const [prior] = await this.db.$queryRaw<
      { awb: string; account_id: number | null }[]
    >`SELECT awb, account_id FROM qs_shipments
       WHERE order_id = ${o.id} AND epoch <> ${epoch} AND awb IS NOT NULL
       ORDER BY epoch DESC, id DESC LIMIT 1`;
    if (!prior) return false;
    const [cur] = await this.db.$queryRaw<{ awb: string | null }[]>`
      SELECT awb FROM qs_shipments WHERE order_id = ${o.id} AND epoch = ${epoch}`;
    if (cur?.awb) return false; // already has its own
    await this.db.$executeRaw`
      INSERT INTO qs_shipments
        (order_id, epoch, account_id, qs_reference, awb, state, pushed_at)
      VALUES (${o.id}, ${epoch}, ${prior.account_id}, ${qsReference(o.id, epoch)},
              ${prior.awb}, 'pushed', NOW())
      ON DUPLICATE KEY UPDATE
        awb = VALUES(awb), account_id = VALUES(account_id), state = 'pushed',
        qs_status_code = NULL, qs_substatus = NULL, qs_updated_on = NULL,
        last_error = NULL, move_error = NULL, terminal_at = NULL,
        final_moved_at = NULL, order_moved_at = NULL,
        pushed_at = COALESCE(pushed_at, NOW())`;
    await this.cancelPriceRequest(o.id);
    await this.orders.invalidateAwbWrite(o.id);
    await this.purgeStaleRows(o.id, epoch);
    return true;
  }

  /** Never lets a failure here disturb a parcel QS already accepted. */
  private async cancelPriceRequest(orderId: bigint): Promise<void> {
    try {
      await cancelPendingPriceRequests(this.db, orderId, 'the order is at QS');
    } catch (e) {
      this.logger.error(
        `Order ${orderId}: price request not cancelled — ${(e as Error).message}`,
      );
    }
  }

  /**
   * A Reset raises the epoch and leaves the old epoch's un-shipped row behind
   * (failed / out_of_stock, no AWB). Once the order holds a parcel those rows
   * are dead history that nothing reads — drop them so one order = one live row.
   * Rows with an AWB (and their tracking events) are never touched.
   */
  private async purgeStaleRows(orderId: bigint, epoch: number): Promise<void> {
    await this.db.$executeRaw`
      DELETE FROM qs_shipments
       WHERE order_id = ${orderId} AND epoch <> ${epoch}
         AND awb IS NULL AND state IN ('failed','out_of_stock')`;
  }

  /**
   * OUR shelf, read-only, with a running balance across the batch. With the gate
   * armed, stock leaves the shelf on WFD → DIP — this stops us minting a QS
   * parcel for an order we could not then deduct. It is a PRE-check only: the
   * authoritative locked check is still `applyStock` inside the move.
   */
  private async checkLocalStock(
    orders: OrderRow[],
    items: Map<string, ItemRow[]>,
  ): Promise<Map<string, { ok: true } | { ok: false; message: string }>> {
    const out = new Map<
      string,
      { ok: true } | { ok: false; message: string }
    >();
    for (const o of orders) out.set(o.id.toString(), { ok: true });
    const managed = orders.filter(
      (o) => Number(o.stock_managed) === 1 && !o.stock_applied_at,
    );
    if (managed.length === 0) return out;

    const skuIds = [
      ...new Set(
        managed.flatMap((o) =>
          (items.get(o.id.toString()) ?? []).map((i) => i.sku_id.toString()),
        ),
      ),
    ].map((s) => BigInt(s));
    if (skuIds.length === 0) return out;
    const shelf = await this.db.$queryRaw<
      { id: bigint; code: string; stock: number | bigint }[]
    >(
      Prisma.sql`SELECT s.id, l.code, s.stock FROM product_skus s
                   JOIN sku_list l ON l.id = s.sku_list_id
                  WHERE s.id IN (${Prisma.join(skuIds)})`,
    );
    const balance = new Map(
      shelf.map((s) => [s.id.toString(), Number(s.stock)]),
    );
    const codes = new Map(shelf.map((s) => [s.id.toString(), s.code]));

    for (const o of [...managed].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const need = new Map<string, number>();
      for (const l of items.get(o.id.toString()) ?? []) {
        const k = l.sku_id.toString();
        need.set(k, (need.get(k) ?? 0) + Number(l.qty));
      }
      const short: string[] = [];
      for (const [k, n] of need) {
        const have = balance.get(k) ?? 0;
        if (have < n) {
          short.push(`${codes.get(k) ?? `#${k}`} (need ${n}, have ${have})`);
        }
      }
      if (short.length > 0) {
        out.set(o.id.toString(), {
          ok: false,
          message: `Not enough stock — ${short.join(', ')}`,
        });
      } else {
        for (const [k, n] of need) balance.set(k, (balance.get(k) ?? 0) - n);
      }
    }
    return out;
  }

  /** An attempt that died before it reached the order transition (which logs its own). */
  private async logRefusal(
    o: OrderRow,
    opts: PushOptions,
    message: string,
  ): Promise<void> {
    if (!opts.moveOrders) return;
    await this.attempts.record(
      o.id,
      opts.actorId,
      opts.source ?? 'auto',
      false,
      message,
    );
  }

  private async loadOrders(ids: bigint[]): Promise<Map<string, OrderRow>> {
    const rows = await this.db.$queryRaw<OrderRow[]>(Prisma.sql`
      SELECT o.id, o.epoch, o.status, o.client_name, o.client_phone,
             o.client_phone_e164, o.client_email,
             COALESCE(ci.name_en, o.client_city) AS city, ar.name_en AS area,
             o.client_address, o.client_national_address, o.client_lat, o.client_lng,
             COALESCE(o.final_total, o.grand_total) AS cod, co.code AS country_code,
             o.stock_managed, o.stock_applied_at, pf.id_prefix, pf.id_suffix
        FROM orders o
        JOIN countries co ON co.id = o.country_id
        LEFT JOIN cities ci ON ci.id = o.client_city_id
        LEFT JOIN areas ar ON ar.id = o.client_area_id
        LEFT JOIN profile_fees pf ON pf.id = COALESCE(o.fee_profile_id, o.drop_profile_id)
       WHERE o.id IN (${Prisma.join(ids)}) AND o.deleted_at IS NULL`);
    return new Map(rows.map((r) => [r.id.toString(), r]));
  }

  private async loadItems(orderIds: bigint[]): Promise<Map<string, ItemRow[]>> {
    const rows = await this.db.$queryRaw<ItemRow[]>(Prisma.sql`
      SELECT i.order_id, i.sku_id, l.code, i.qty, i.unit_price
        FROM order_items i JOIN product_skus s ON s.id = i.sku_id
        JOIN sku_list l ON l.id = s.sku_list_id
       WHERE i.order_id IN (${Prisma.join(orderIds)})
       ORDER BY i.order_id, i.id`);
    const m = new Map<string, ItemRow[]>();
    for (const r of rows) {
      const k = r.order_id.toString();
      (m.get(k) ?? m.set(k, []).get(k)!).push(r);
    }
    return m;
  }
}
