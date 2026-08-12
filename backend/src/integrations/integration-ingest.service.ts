import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { invertMapping, type MappingDocument } from './integration-keys';

export interface AcceptedDelivery {
  integrationId: string;
  /** Stored spelling: `shopify` | `easy-order` | `custom` | `google-sheet`. */
  type: string;
  raw: Buffer;
  headers: Record<string, string>;
  receivedAt: Date;
}

/**
 * Turning an accepted payload into a lead.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE FOUR HANDLERS ARE INTENTIONALLY UNFINISHED
 * ═════════════════════════════════════════════════════════════════════════════
 * They stop at the point where a lead row would be written, because the Orders
 * / Leads schema does not exist yet — that is the next section. Everything
 * BEFORE that point is complete and running:
 *
 *   • the request is authenticated, HMAC-verified and deduplicated (controller)
 *   • the integration, its country, its market and its product scope are known
 *   • the payload is parsed and normalised into `NormalisedOrder`
 *   • the delivery is counted, so the dashboard shows the connection working
 *
 * That boundary is deliberate. It means a merchant can paste the webhook URL
 * into Shopify TODAY, place a test order, and watch the connection verify
 * itself and its counter move — so the plumbing is proven before there is
 * anywhere to put the result. The alternative, stubbing the whole endpoint,
 * would leave every layer unexercised until the day Orders lands and then
 * present all of it as new, untested surface at once.
 *
 * WHAT REMAINS, for whoever picks this up:
 *   1. resolve each line's SKU CODE against `integration_products` (join on
 *      `product_skus.code` scoped by `sale_type` + `merchant_key` — the unique
 *      key `uq_sku_code_scope` exists for exactly this lookup)
 *   2. resolve city/area against the integration's country
 *   3. decrement stock with the atomic conditional UPDATE (doctrine §5) —
 *      NEVER a SELECT followed by a write
 *   4. insert the lead + its line items in ONE transaction
 *   5. duplicate-phone detection, which the old app did per company per week
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS IS FIRE-AND-FORGET
 * ═════════════════════════════════════════════════════════════════════════════
 * The controller has already replied 200. This runs after, so it must never
 * throw into a dead request: every path is caught and logged. When steps 1–5
 * above arrive they will need a real queue with retries and a dead-letter —
 * at which point `accept()` becomes an enqueue and this class becomes the
 * consumer. The signature is already shaped for that (one serializable
 * argument, no request objects), so that change does not reach the controller.
 */
@Injectable()
export class IntegrationIngestService {
  private static readonly logger = new Logger(IntegrationIngestService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async accept(delivery: AcceptedDelivery): Promise<void> {
    try {
      await this.countDelivery(delivery);

      const parsed = this.parseBody(delivery.raw);
      if (!parsed) {
        IntegrationIngestService.logger.warn(
          `Integration ${delivery.integrationId}: body was not JSON — nothing to ingest.`,
        );
        return;
      }

      // The URL spelling, which is what the controller passes through — see
      // TYPE_TO_URL. Deliberately NOT Prisma's member names: this value comes
      // off the route, not out of the database.
      switch (delivery.type) {
        case 'shopify':
          await this.fromShopify(delivery, parsed);
          break;
        case 'easy-order':
          await this.fromEasyOrder(delivery, parsed);
          break;
        case 'custom':
          await this.fromCustom(delivery, parsed);
          break;
        case 'google-sheet':
          await this.fromGoogleSheet(delivery, parsed);
          break;
        default:
          IntegrationIngestService.logger.warn(
            `Integration ${delivery.integrationId}: unknown type ${delivery.type}`,
          );
      }
    } catch (e) {
      // The HTTP response is long gone. Swallowing here is the difference
      // between one lost order and an unhandled rejection taking the process
      // down with every in-flight request on it.
      IntegrationIngestService.logger.error(
        `Ingest failed for integration ${delivery.integrationId}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * Move the counters the dashboard reads.
   *
   * `increment`, not read-then-write: two webhooks landing in the same
   * millisecond must produce 2, and a SELECT-then-UPDATE produces 1. The same
   * atomicity rule that governs stock (doctrine §5) applies to a counter, and
   * a counter is where people forget it because being wrong is invisible.
   */
  private async countDelivery(delivery: AcceptedDelivery): Promise<void> {
    await this.db.integration.update({
      where: { id: delivery.integrationId },
      data: {
        ordersReceived: { increment: 1 },
        lastReceivedAt: delivery.receivedAt,
      },
    });
    await this.cache.bumpVersion('int');
  }

  private parseBody(raw: Buffer): Record<string, unknown> | null {
    if (raw.length === 0) return null;
    try {
      const value: unknown = JSON.parse(raw.toString('utf8'));
      return value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // The four handlers
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * SHOPIFY — fixed payload shape, so no mapping document.
   *
   * Only `orders/create` is of interest; the old controller checked
   * `X-Shopify-Topic` and returned 404 for anything else, which taught Shopify
   * to retry every unrelated topic it sends. Ignored quietly here instead.
   */
  private async fromShopify(
    delivery: AcceptedDelivery,
    body: Record<string, any>,
  ): Promise<void> {
    const topic = delivery.headers['x-shopify-topic'];
    if (topic && topic !== 'orders/create') return;

    const ship = body.shipping_address ?? body.billing_address ?? {};
    const order: NormalisedOrder = {
      reference: String(body.order_number ?? body.number ?? body.id ?? ''),
      name: [ship.first_name, ship.last_name].filter(Boolean).join(' ').trim(),
      phone: this.cleanPhone(ship.phone ?? body.phone ?? body.customer?.phone),
      city: ship.city ?? null,
      area: ship.province ?? null,
      address: [ship.address1, ship.address2, ship.city, ship.province, ship.zip]
        .filter(Boolean)
        .join(', '),
      total: this.num(body.total_price),
      currency: body.currency ?? null,
      lines: (body.line_items ?? []).map((li: any) => ({
        sku: li.sku ?? null,
        quantity: this.int(li.quantity, 1),
        price: this.num(li.price),
      })),
      extras: { financial_status: body.financial_status ?? null },
    };

    this.pending(delivery, order);
  }

  /** EASY-ORDER — fixed shape, taken from the old controller's field reads. */
  private async fromEasyOrder(
    delivery: AcceptedDelivery,
    body: Record<string, any>,
  ): Promise<void> {
    const order: NormalisedOrder = {
      reference: String(body.id ?? ''),
      name: body.full_name ?? null,
      phone: this.cleanPhone(body.phone),
      city: body.city ?? null,
      area: null,
      address: body.address ?? null,
      total: this.num(body.cost ?? body.total_cost),
      currency: null,
      lines: (body.cart_items ?? []).map((it: any) => ({
        sku: it.product?.sku ?? null,
        quantity: this.int(it.quantity, 1),
        price: this.num(it.price ?? it.product?.sale_price ?? it.product?.price),
      })),
      extras: {},
    };

    this.pending(delivery, order);
  }

  /**
   * CUSTOM — HIS vocabulary, translated through the stored mapping.
   *
   * This is the handler the whole `document` design exists for: his payload
   * calls the product field whatever he calls it, and the mapping is what turns
   * that into ours. `invertMapping` produces theirs→ours once per delivery; the
   * line-item map is applied per item so a top-level field named `qty` cannot
   * capture a line's quantity.
   */
  private async fromCustom(
    delivery: AcceptedDelivery,
    body: Record<string, any>,
  ): Promise<void> {
    const row = await this.db.integration.findUnique({
      where: { id: delivery.integrationId },
      include: { custom: true },
    });
    const doc = row?.custom?.document as MappingDocument | undefined;
    if (!doc) {
      IntegrationIngestService.logger.warn(
        `Integration ${delivery.integrationId}: custom type with no mapping document.`,
      );
      return;
    }

    const { fields, products } = invertMapping(doc);
    const read = (ourKey: string): unknown => {
      for (const [theirParam, mapped] of fields) {
        if (mapped === ourKey) return body[theirParam];
      }
      return undefined;
    };

    const rawLines: any[] = Array.isArray(body.products)
      ? body.products
      : Array.isArray(body.Products)
        ? body.Products
        : Array.isArray(body.items)
          ? body.items
          : [];

    const param = (ourKey: string): string | null => {
      for (const [theirParam, mapped] of products) {
        if (mapped === ourKey) return theirParam;
      }
      return null;
    };
    const skuParam = param('SKU');
    const qtyParam = param('Pieces');
    const priceParam = param('Price');

    const order: NormalisedOrder = {
      reference: this.str(read('Reference')),
      name: this.str(read('Name')),
      phone: this.cleanPhone(read('Phone')),
      city: this.str(read('City')),
      area: this.str(read('Area')),
      address: this.str(read('Address')),
      total: this.num(read('COD Amount')),
      currency: null,
      lines: rawLines.map((li) => ({
        sku: skuParam ? this.str(li?.[skuParam]) : null,
        quantity: qtyParam ? this.int(li?.[qtyParam], 1) : 1,
        price: priceParam ? this.num(li?.[priceParam]) : null,
      })),
      // Everything he mapped that is not one of our canonical slots rides
      // along under his own naming — the old controller's trailing `$other`
      // loop, preserved.
      extras: this.extras(fields, body),
    };

    this.pending(delivery, order);
  }

  /**
   * GOOGLE-SHEET — not a webhook.
   *
   * Reached only by the poller, which does not exist yet: the sheet and its
   * column mapping are saved and validated, and reading rows out of Drive is
   * the same unfinished boundary as the three above. Present so the switch in
   * `accept()` is total and a future poller has one obvious place to call.
   */
  private async fromGoogleSheet(
    delivery: AcceptedDelivery,
    _body: Record<string, unknown>,
  ): Promise<void> {
    IntegrationIngestService.logger.log(
      `Integration ${delivery.integrationId}: Google Sheets import is not wired up yet.`,
    );
  }

  /**
   * The boundary. A normalised order exists and has nowhere to go.
   *
   * Logged at `log` and not `warn`: this is the designed state of the feature
   * today, not a fault, and burying a real warning under thousands of these
   * would be the actual damage.
   */
  private pending(delivery: AcceptedDelivery, order: NormalisedOrder): void {
    IntegrationIngestService.logger.log(
      `Integration ${delivery.integrationId}: parsed order ref=${order.reference ?? '—'} ` +
        `phone=${order.phone ? 'yes' : 'no'} lines=${order.lines.length} total=${order.total ?? '—'} ` +
        `— held pending the Orders section.`,
    );
  }

  // ── Coercion helpers ───────────────────────────────────────────────────────
  //
  // Every one of these takes `unknown` and returns something safe. The payload
  // is attacker-controlled: a field that is a number in the docs arrives as an
  // object, an array, or a 10MB string when someone is probing, and the parse
  // must not throw two layers down inside a `.trim()`.

  private str(v: unknown): string | null {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') return v.trim().slice(0, 500) || null;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return null;
  }

  private num(v: unknown): string | null {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
    // Kept as a STRING all the way to the database: these are money, and a
    // float that has been through JSON is not the number that was sent.
    return Number.isFinite(n) ? n.toFixed(2) : null;
  }

  private int(v: unknown, fallback: number): number {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 && n < 100_000 ? n : fallback;
  }

  /** Digits and a leading +, nothing else. Same rule as the old controller. */
  private cleanPhone(v: unknown): string | null {
    const s = this.str(v);
    if (!s) return null;
    const cleaned = s.replace(/[^0-9+]/g, '');
    return cleaned.length >= 6 ? cleaned.slice(0, 32) : null;
  }

  private extras(
    fields: Map<string, string>,
    body: Record<string, unknown>,
  ): Record<string, string> {
    const canonical = new Set([
      'Reference', 'Name', 'Phone', 'City', 'Area', 'Address', 'COD Amount',
    ]);
    const out: Record<string, string> = {};
    for (const [theirParam, ourKey] of fields) {
      if (canonical.has(ourKey)) continue;
      const value = this.str(body[theirParam]);
      if (value) out[ourKey] = value;
    }
    return out;
  }
}

/** What every handler produces, whatever the platform called its fields. */
interface NormalisedOrder {
  reference: string | null;
  name: string | null;
  phone: string | null;
  city: string | null;
  area: string | null;
  address: string | null;
  /** Decimal STRING. Never a float — see `num()`. */
  total: string | null;
  currency: string | null;
  lines: Array<{
    sku: string | null;
    quantity: number;
    price: string | null;
  }>;
  extras: Record<string, unknown>;
}
