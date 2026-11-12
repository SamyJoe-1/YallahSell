import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';
import { QsTrackingService } from './qs-tracking.service';
import { OrdersService } from '../orders/orders.service';
import { splitDecoratedId } from '../orders/order-prefix';

/** The header QS must send the token in (HTTP header names are case-insensitive). */
export const QS_WEBHOOK_HEADER = 'x-webhook-token';

const sha256 = (s: string): string =>
  createHash('sha256').update(s).digest('hex');

/**
 * Where the AWB sits in QS's webhook body.
 *
 * QS's ACTUAL payload (confirmed by the owner):
 *   {
 *     "trackingNumber":  "QS001396562",            ← the AWB — all we use
 *     "referenceNumber": "Client_Reference-12345", ← OUR reference (fallback lookup)
 *     "eventCode":       "delivered",
 *     "statusDetails":   "Delivered",
 *     "eventDate":       "2024-10-02 17:24:36"
 *   }
 * `eventCode` / `statusDetails` are NOT trusted to move an order — the status is
 * re-read from QS's own history API. They are only logged.
 * The other spellings below are kept as harmless fallbacks.
 */
const AWB_PATHS: ReadonlyArray<readonly string[]> = [
  ['trackingNumber'],
  ['awb'],
  ['waybill'],
  ['tracking_number'],
  ['params', 'orders', 'awb'],
  ['params', 'awb'],
  ['data', 'awb'],
  ['data', 'waybill'],
  ['data', 'tracking_number'],
  ['order', 'awb'],
  ['shipment', 'awb'],
];
const AWB_SHAPE = /^QS\d{6,}$/i;

/** Our own reference (`orderId` / `orderId-epoch`) as QS echoes it back. */
export function extractReference(body: unknown): string | null {
  const v =
    body && typeof body === 'object'
      ? (body as Record<string, unknown>).referenceNumber
      : undefined;
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 64) : null;
}

/**
 * 119/120 — QS echoes the reference we SENT, which may carry the profile's ID prefix
 * ("C8000003"), suffix ("8000003-SA"), or both ("C8000003-SA"), while `qs_reference`
 * (the lookup key) is the bare id / id-epoch.
 * So a reference is looked up as itself AND with any prefix/suffix stripped (any, not
 * just the current one: the profile may have been renamed since the push). The raw
 * form is always tried too, so a reference that only LOOKS prefixed ("sbx-170…")
 * still matches exactly as before.
 */
export function referenceKeys(reference: string | null): [string | null, string | null] {
  if (!reference) return [null, null];
  const decorated = splitDecoratedId(reference);
  if (decorated) return [reference, String(decorated.id)];
  return [reference, reference];
}

/** The event QS reports, for the log only. */
export function extractEvent(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const b = body as Record<string, unknown>;
  return [b.eventCode, b.statusDetails, b.eventDate]
    .filter((x) => typeof x === 'string' && x)
    .join(' · ')
    .slice(0, 200);
}

export function extractAwb(body: unknown): string | null {
  const get = (o: unknown, path: readonly string[]): unknown =>
    path.reduce<unknown>(
      (cur, k) =>
        cur && typeof cur === 'object'
          ? (cur as Record<string, unknown>)[k]
          : undefined,
      o,
    );
  for (const p of AWB_PATHS) {
    const v = get(body, p);
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 40);
  }
  // Last resort: any string value shaped like a QS AWB, depth-limited.
  const seen = new Set<unknown>();
  const scan = (o: unknown, depth: number): string | null => {
    if (depth > 5 || !o || typeof o !== 'object' || seen.has(o)) return null;
    seen.add(o);
    for (const v of Object.values(o as Record<string, unknown>)) {
      if (typeof v === 'string' && AWB_SHAPE.test(v.trim())) return v.trim();
      const hit = scan(v, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  return scan(body, 0);
}

/**
 * QS status webhook — "something changed on this AWB".
 *
 * The ONLY thing taken from the payload is the AWB. Everything else is fetched
 * from QS itself (status history), so a forged or replayed call can at worst
 * make us re-read the truth from QS: it can never set a status on its own.
 * Then:
 *   • the tracking log is updated (QsTrackingService.store — the one write path);
 *   • the order moves ONLY if QS now says delivered or returned (the same
 *     QsShipmentService.applyStatus the 6-hourly sync uses); anything else
 *     leaves the order in DIP.
 * Idempotent end to end: events are INSERT IGNORE, the final move is guarded on
 * `state = 'pushed'`, so duplicates and retries change nothing twice.
 */
@Injectable()
export class QsWebhookService {
  private readonly logger = new Logger(QsWebhookService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly settings: QsSettingsService,
    private readonly tracking: QsTrackingService,
    private readonly shipments: QsShipmentService,
    private readonly orders: OrdersService,
  ) {}

  /** New token; only its hash is stored. Returned once, for the URL. */
  async rotateToken(actorId: bigint): Promise<string> {
    const token = randomBytes(32).toString('hex');
    await this.db.$executeRaw`
      UPDATE qs_settings SET webhook_token_hash = ${sha256(token)},
             updated_by = ${actorId} WHERE id = 1`;
    return token;
  }

  async hasToken(): Promise<boolean> {
    const [r] = await this.db.$queryRaw<{ h: string | null }[]>`
      SELECT webhook_token_hash AS h FROM qs_settings WHERE id = 1`;
    return !!r?.h;
  }

  async verify(token: string | undefined): Promise<boolean> {
    token = token?.trim();
    if (!token || token.length < 20 || token.length > 200) return false;
    const [r] = await this.db.$queryRaw<{ h: string | null }[]>`
      SELECT webhook_token_hash AS h FROM qs_settings WHERE id = 1`;
    if (!r?.h) return false;
    const a = Buffer.from(sha256(token), 'hex');
    const b = Buffer.from(r.h, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Keep the raw call, so the real payload can be read once QS starts sending. */
  async logCall(
    summary: string,
    body: string,
    ok: boolean,
    error: string | null,
  ): Promise<void> {
    try {
      await this.db.$executeRaw`
        INSERT INTO qs_call_log (endpoint, http_status, ok, duration_ms, request, response, error)
        VALUES ('webhook', 200, ${ok ? 1 : 0}, 0, ${summary.slice(0, 2000)},
                ${body.slice(0, 4000)}, ${error ? error.slice(0, 500) : null})`;
    } catch (e) {
      this.logger.warn(
        `qs_call_log webhook write failed: ${(e as Error).message}`,
      );
    }
  }

  /**
   * Is this AWB (or, failing that, our reference) one of OUR parcels? One indexed
   * read, done BEFORE answering so the response can say so honestly.
   */
  async knows(awb: string, reference: string | null): Promise<boolean> {
    const [ref, bare] = referenceKeys(reference);
    const [r] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM qs_shipments
       WHERE awb = ${awb}
          OR (${ref} IS NOT NULL AND qs_reference IN (${ref}, ${bare}) AND awb IS NULL)`;
    return Number(r?.n ?? 0) > 0;
  }

  /** The work after the 200: re-read the AWB from QS, store it, move if final. */
  async handle(awb: string, reference: string | null = null): Promise<void> {
    try {
      let [s] = await this.db.$queryRaw<{ id: bigint; state: string }[]>`
        SELECT id, state FROM qs_shipments WHERE awb = ${awb}
         ORDER BY id DESC LIMIT 1`;
      if (!s && reference) {
        // QS knows the parcel under our reference but we never recorded its AWB
        // (e.g. the create answer was lost). Adopt the AWB onto that shipment.
        const [ref, bare] = referenceKeys(reference);
        [s] = await this.db.$queryRaw<{ id: bigint; state: string }[]>`
          SELECT id, state FROM qs_shipments
           WHERE qs_reference IN (${ref}, ${bare}) AND awb IS NULL LIMIT 1`;
        if (s) {
          await this.db.$executeRaw`
            UPDATE qs_shipments SET awb = ${awb} WHERE id = ${s.id} AND awb IS NULL`;
          const [o] = await this.db.$queryRaw<{ order_id: bigint }[]>`
            SELECT order_id FROM qs_shipments WHERE id = ${s.id}`;
          if (o) await this.orders.invalidateQs(BigInt(o.order_id));
        }
      }
      if (!s) {
        this.logger.warn(
          `QS webhook: AWB ${awb} is not one of ours — ignored.`,
        );
        return;
      }
      const h = await this.tracking.pullHistory(s.id);
      if (!h) return;
      if (s.state !== 'pushed') return; // already closed here — nothing to move
      const cfg = await this.settings.get();
      await this.shipments.applyStatus(
        s.id,
        {
          code: h.currentCode,
          substatus: h.currentSubstatus,
          updatedOn: h.updatedAt,
        },
        cfg,
      );
    } catch (e) {
      this.logger.error(`QS webhook ${awb} failed: ${(e as Error).message}`);
    }
  }
}
