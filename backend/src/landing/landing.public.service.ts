import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { GeoService } from '../geo/geo.service';
import { AppException } from '../common/errors/app.exception';
import { OrderCreateService } from '../orders/order-create.service';
import { OrderItemsService } from '../orders/order-items.service';
import type { OrderType } from '../orders/order-status';
import { Locale } from '../catalog/catalog.models';
import {
  parseVarieties,
  parseVarietyKey,
} from '../catalog/catalog.product.service';
import { readPixels } from './landing.pixels';
import { readOffers, totalFor } from './landing.offers';
import { LandingFunnelService } from './landing.funnel.service';
import { StoreBillingService } from '../store-billing/store-billing.service';
import { LandingGuardService, type Visitor } from './landing.guard.service';
import {
  LandingOrderInput,
  LandingOrderResultModel,
  LandingPublicModel,
} from './landing.models';

/**
 * The PUBLIC half of Landing Pages: what a stranger sees, and what a stranger
 * can do.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ EVERY METHOD HERE IS REACHABLE WITHOUT AUTHENTICATION
 * ═════════════════════════════════════════════════════════════════════════════
 * That is the point of the file, and it is why the dashboard's read paths are
 * NOT reused: `LandingService` returns rows shaped for a seller, and a shared
 * mapper is how a merchant's cost basis eventually reaches his own customer.
 * Nothing in `LandingPublicModel` carries a trader price, a floor, a
 * commission, a fee profile, a merchant id or a status.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (§5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 *   key   `cat:lp:v{N}:page:{slug}` — the whole composed payload.
 *   TTL   6h. NOT the freshness mechanism: every dashboard write bumps `lp` and
 *         publishes the `landing:page` tag to the storefront. The ceiling only
 *         bounds the damage of a missed invalidation on a page that is the
 *         target of paid traffic, where a stale price costs real money.
 *   miss  single-flight through `getOrLoad`, so an ad campaign hitting a cold
 *         key at 10k concurrent requests is ONE loader call, not a stampede.
 *
 * A MISS AND AN UNPUBLISHED PAGE ARE THE SAME ANSWER. `page()` returns null for
 * an unknown slug and for a pending, rejected or archived one alike — a seller's
 * unpublished draft URL must not be confirmable by probing, exactly as the
 * catalogue treats an unlisted product.
 */
@Injectable()
export class LandingPublicService {
  private static readonly logger = new Logger(LandingPublicService.name);
  private static readonly NS = 'lp';
  private static readonly TTL = 6 * 60 * 60;

  /**
   * Order-form page ceiling, per fixed window: a distributed flood at one
   * seller's URL, which no per-identity limit sees at all. (Per IP / device /
   * phone rules live in `LandingGuardService`, 104.)
   *
   * One landing page
   * taking 120 orders a minute is either the best day in company history or an
   * attack — and the honest handling of that ambiguity is to slow it down and
   * log it, not to drop it silently.
   */
  private static readonly WINDOW_SEC = 60;
  private static readonly MAX_PER_PAGE = 120;

  /**
   * How long to wait for an in-flight duplicate to finish writing its order.
   * Three tries at 150ms — long enough to cover a normal insert, short enough
   * that a customer never sits on a spinner because of it.
   */
  private static readonly CLAIM_RETRIES = 3;
  private static readonly CLAIM_WAIT_MS = 150;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly geo: GeoService,
    private readonly orders: OrderCreateService,
    private readonly items: OrderItemsService,
    private readonly storefront: StorefrontPublisherService,
    private readonly funnel: LandingFunnelService,
    private readonly guard: LandingGuardService,
    private readonly billing: StoreBillingService,
  ) {}

  /* ══════════════════════════════════════════════════════════════════════
   * READ
   * ══════════════════════════════════════════════════════════════════════ */

  async page(slug: string): Promise<LandingPublicModel | null> {
    // Normalised before it becomes a cache key: `/lp/Summer-Offer` and
    // `/lp/summer-offer` are one page, and letting case through would give one
    // page two cache entries and two SEO identities.
    const key = slug.trim().toLowerCase();
    if (!key || key.length > 160) return null;

    const v = await this.cache.version(LandingPublicService.NS);
    return this.cache.getOrLoad(
      `cat:lp:v${v}:page:${key}`,
      LandingPublicService.TTL,
      () => this.compose(key),
    );
  }

  private async compose(slug: string): Promise<LandingPublicModel | null> {
    const row = await this.db.landingPage.findFirst({
      // THE public predicate, in one place. `status = approved AND deletedAt IS
      // NULL` is the only way to be live; there is no second door.
      where: { slug, status: 'approved', deletedAt: null },
      include: {
        skus: { orderBy: { sortOrder: 'asc' } },
        product: { select: { varieties: true } },
        country: {
          select: {
            id: true,
            currencyCode: true,
            currencySymbol: true,
            phoneCode: true,
          },
        },
      },
    });
    if (!row) return null;

    const locale = row.locale === 'ar' ? Locale.ar : Locale.en;

    // The SKU rows behind the priced ones. Read here rather than joined,
    // because `landing_page_skus.sku_id` is a soft reference (it sits in two
    // composite FKs and a Prisma scalar may belong to only one relation) —
    // see the model comment.
    const skuIds = row.skus.map((s) => s.skuId);
    const catalogSkus = skuIds.length
      ? await this.db.productSku.findMany({
          where: { id: { in: skuIds }, deletedAt: null },
          select: {
            id: true,
            skuList: { select: { code: true } },
            varietyKey: true,
            virtualStock: true,
            onRequest: true,
            active: true,
          },
        })
      : [];
    const bySku = new Map(catalogSkus.map((s) => [s.id.toString(), s]));

    const [cities, dialCodes, store] = await Promise.all([
      this.geo.cities(row.countryId),
      this.geo.dialCodes(),
      // 083 — the seller's live store, so the page can link back to it. Part
      // of this cached document: a store write bumps `lp` like a page write.
      this.db.merchantStore.findFirst({
        where: {
          merchantId: row.merchantId,
          active: true,
          OR: [{ countryId: row.countryId }, { countryId: null }],
        },
        select: { slug: true, name: true },
      }),
    ]);

    const money = (d: Prisma.Decimal) => ({
      amount: d.toFixed(2),
      currencyCode: row.country.currencyCode,
      currencySymbol: row.country.currencySymbol ?? undefined,
    });

    const skus = row.skus
      .map((s) => {
        const cat = bySku.get(s.skuId.toString());
        // A SKU that has since been archived or deactivated is DROPPED, not
        // rendered as sold out: it is no longer a thing we can ship, and an
        // out-of-stock row a customer can still select is a lead the
        // call-center has to cancel.
        if (!cat || !cat.active) return null;
        return {
          id: s.skuId.toString(),
          code: cat.skuList.code,
          varietyKey: cat.varietyKey,
          selection: parseVarietyKey(cat.varietyKey),
          price: money(s.price),
          compareAtPrice: s.compareAtPrice ? money(s.compareAtPrice) : null,
          // "On request" stock (023) has never been counted, and a brand-new
          // SKU's zero must not read as sold out to a paying visitor.
          inStock: cat.onRequest ? true : cat.virtualStock > 0,
          imageIndex: s.imageIndex,
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    // A page with nothing buyable left is not a page. Treated as missing, so
    // the storefront renders its 404 rather than an empty gallery with a form
    // that cannot succeed.
    if (!skus.length) {
      LandingPublicService.logger.warn(
        `Landing page ${row.id} (/lp/${slug}) has no sellable SKUs left — serving 404.`,
      );
      return null;
    }

    return {
      id: row.id,
      slug: row.slug,
      template: row.template as never,
      locale: row.locale as never,
      merchantName: row.merchantName,
      merchantMark: row.merchantMark,
      theme: row.theme as never,
      title: row.title,
      badge: row.badge,
      images: row.images as never,
      varieties: parseVarieties(
        row.product.varieties,
        locale,
        LandingPublicService.logger,
      ),
      skus,
      trust: row.trust as never,
      payments: row.payments as never,
      // DERIVED, not stored (see the migration header): a city added next month
      // appears on a page built last year, and both reads are reference-tier
      // Redis GETs rather than queries.
      cities: cities.map((c) => (locale === Locale.ar ? c.nameAr : c.nameEn)),
      phoneCodes: dialCodes.map((d) => d.phoneCode!).filter(Boolean),
      defaultPhoneCode: row.country.phoneCode ?? '',
      reviews: (row.reviews as never) ?? null,
      details: row.details as never,
      editorial: (row.editorial as never) ?? null,
      footerHtml: row.footerHtml,
      offerEndsAt: row.offerEndsAt ? row.offerEndsAt.toISOString() : null,
      freeShipping: row.freeShipping,
      flags: row.flags as never,
      copy: (row.copyOverrides as never) ?? null,
      pixels: readPixels(row.pixels) as never,
      offers: readOffers(row.offers),
      whatsapp: row.whatsapp,
      thankYouMessage: row.thankYouMessage,
      store: store ?? null,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * WRITE — the guest's COD order
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Place an order from a landing page.
   *
   * ═══════════════════════════════════════════════════════════════════════
   * THE FOUR RULES THIS PATH EXISTS TO ENFORCE
   * ═══════════════════════════════════════════════════════════════════════
   *  1. THE PRICE COMES FROM THE DATABASE. The payload carries a SKU code and
   *     a quantity, never an amount. A client-supplied price on a public
   *     endpoint is an invitation to buy a 400-riyal product for 4.
   *  2. THE SKU MUST BE ON THIS PAGE. Resolved through `landing_page_skus`, so
   *     a crafted payload cannot order a product this page never listed — and
   *     the composite FKs mean it could not even have been stored against the
   *     wrong pool or country.
   *  3. IT IS IDEMPOTENT, IN THE DATABASE. See `landing_order_keys`: the claim
   *     is a primary key, not a cache entry, because "have I already created
   *     this order?" is a mutation decision and §5.1 forbids answering it from
   *     a cache.
   *  4. IT REUSES THE ORDER LAYER WHOLE. `OrderCreateService` and
   *     `OrderItemsService` already own phone normalisation, client upsert,
   *     order shape, pricing and rollups. A second implementation of any of
   *     that, on the one door nobody is watching, is how the two drift.
   */
  async submitOrder(
    input: LandingOrderInput,
    visitor: Visitor,
  ): Promise<LandingOrderResultModel> {
    await this.rateLimit(input.landingPageId);
    // 104 — the abuse engine runs BEFORE any validation, so failed attempts
    // count too. It needs the page's owner (scope + country lock + WhatsApp).
    const owner = await this.db.landingPage.findFirst({
      where: { id: input.landingPageId, deletedAt: null },
      select: { merchantId: true, countryId: true },
    });
    let whatsapp: string | null = null;
    if (owner) {
      const store = await this.db.merchantStore.findFirst({
        where: { merchantId: owner.merchantId, OR: [{ countryId: owner.countryId }, { countryId: null }] },
        select: { allowedCountries: true, whatsapp: true },
      });
      whatsapp = store?.whatsapp ?? null;
      await this.guard.preflight(
        { ...visitor, captchaToken: input.captchaToken, deviceId: input.deviceId, fingerprint: input.fingerprint },
        {
          merchantId: owner.merchantId,
          pageId: input.landingPageId,
          phoneCode: input.phoneCode,
          phone: input.phone,
          allowedCountries: store?.allowedCountries,
        },
      );
    }
    return this.placeOrder(input, {
      quota: true,
      visitor: { ...visitor, deviceId: input.deviceId, fingerprint: input.fingerprint },
      whatsapp,
    });
  }

  /**
   * The order write itself, without the public rate limit — also the path a
   * seller's "convert abandoned checkout" takes (083), with the lead's own
   * session key as the idempotency key, so the customer finishing the same form
   * afterwards gets the SAME order back instead of a second one.
   */
  async placeOrder(
    input: LandingOrderInput,
    opts: { quota: boolean; visitor?: Visitor | null; whatsapp?: string | null } = {
      quota: false,
    },
  ): Promise<LandingOrderResultModel> {
    const page = await this.db.landingPage.findFirst({
      where: {
        id: input.landingPageId,
        status: 'approved',
        deletedAt: null,
      },
      select: {
        id: true,
        slug: true,
        merchantId: true,
        market: true,
        countryId: true,
        feeProfileId: true,
        locale: true,
        offers: true,
      },
    });
    // Same message for "no such page" and "not published": the endpoint must
    // not become a way to test whether a draft slug exists.
    if (!page) {
      // The only way a customer reaches this branch is by loading a page that
      // `page()` served out of cache — a real visitor never has a dead page's
      // id otherwise. That is itself the signal the TTL can't give us: bump
      // `lp` and nudge the storefront NOW rather than leaving this slug to
      // serve the same stale "available" payload to the next visitor for the
      // rest of the cache window.
      await this.cache.bumpVersion(LandingPublicService.NS);
      this.storefront.publish(['landing:page']);
      throw AppException.validation('This offer is no longer available.');
    }

    const line = await this.resolveLine(page.id, input.skuCode);
    // 083 — the quantity ladder, priced by the SAME function the editor
    // validated it with. Never from the client.
    const total = totalFor(line.price, input.quantity, readOffers(page.offers));
    const type = await this.orderTypeFor(page.market, page.feeProfileId);
    const cityId = await this.resolveCity(page.countryId, input.city, page.locale);

    // 103/104 — blocklist always (also on a seller's convert); the daily
    // per-phone quota only on the public door, and AFTER validation so a
    // malformed request never burns a real customer's allowance.
    await this.guard.assertPhoneAllowed(
      page.merchantId,
      input.phoneCode,
      input.phone,
      opts.visitor ?? null,
      { quota: opts.quota, whatsapp: opts.whatsapp },
    );

    // ── Claim the idempotency key BEFORE any order is written ─────────────
    const claimed = await this.claim(input.idempotencyKey, page.id);
    if (claimed) return claimed;

    let created: { id: string };
    try {
      created = await this.orders.create(
        {
          type,
          // The order belongs to the SELLER; the actor is the seller too. There
          // is no signed-in user to attribute this to, and inventing a system
          // account would put a name in the audit trail that never acted.
          merchantId: page.merchantId,
          countryId: page.countryId,
          feeProfileId: page.feeProfileId,
          clientName: input.fullName,
          phoneCode: input.phoneCode,
          phone: input.phone,
          cityId,
          address: input.address,
        },
        page.merchantId,
      );

      const orderId = BigInt(created.id);

      // The line, then the declared total. `addItem` ignores a price on a
      // `primary` line by design — what the customer pays is an ORDER-level
      // figure the seller declares, which is exactly what a landing page's
      // price is.
      await this.items.addItem(
        { orderId, skuId: line.skuId, kind: 'primary', qty: input.quantity },
        page.merchantId,
      );
      await this.items.setPrimaryTotal(
        orderId,
        total.toFixed(2),
        page.merchantId,
      );

      await this.db.$transaction([
        this.db.order.update({
          where: { id: orderId },
          data: {
            landingPageId: page.id,
            // The ad attribution, verbatim. Stored as an opaque object and
            // never queried BY its contents — a key that needs filtering has
            // earned a column, exactly as `Order.extraJson` says.
            extraJson: input.utm?.length
              ? (Object.fromEntries(
                  input.utm.map((u) => [u.key, u.value]),
                ) as never)
              : undefined,
          },
        }),
        // Denormalized counters, moved with `increment` so two orders in the
        // same millisecond produce 2.
        this.db.landingPage.update({
          where: { id: page.id },
          data: {
            ordersCount: { increment: 1 },
            lastOrderAt: new Date(),
          },
        }),
        this.db.landingOrderKey.update({
          where: { idempotencyKey: input.idempotencyKey },
          data: { orderId },
        }),
      ]);
      // 105 — queue the order for the hourly store-fee run (never throws).
      void this.billing.enqueue(page.merchantId, orderId);
    } catch (e) {
      // RELEASE THE CLAIM. A claim with no order means "that submission
      // failed", and leaving it standing would refuse the customer's genuine
      // retry for as long as the sweep window — on the one screen where a
      // refused retry is a lost sale.
      await this.db.landingOrderKey
        .delete({ where: { idempotencyKey: input.idempotencyKey } })
        .catch(() => undefined);
      throw e;
    }

    // The seller's list shows `ordersCount`, so HIS cached document is stale —
    // and only his. This used to `bumpVersion('lp')`, which also threw away
    // every PUBLIC page and store document in the namespace on every single
    // order: at 10k orders a day, a full cold rebuild of every live landing
    // page under ad traffic, ten thousand times, for a counter on one seller's
    // dashboard. Now it deletes exactly the one key that changed.
    const v = await this.cache.version(LandingPublicService.NS);
    await this.cache.del(`cat:lp:v${v}:user:${page.merchantId}`);
    await this.funnel.orderPlaced(
      { id: page.id, merchantId: page.merchantId },
      input.idempotencyKey,
      BigInt(created.id),
      total,
    );

    return { ...created, duplicate: false };
  }

  /**
   * The priced line, resolved from the page's own offer.
   *
   * Two lookups and not a join, for the reason in `LandingPageSku`: `skuId` is
   * a soft reference. The code is matched against `product_skus` FIRST and then
   * intersected with this page's rows — so a valid code for some other page
   * resolves to nothing here rather than to a price.
   */
  async resolveLine(
    pageId: string,
    code: string,
  ): Promise<{ skuId: bigint; price: Prisma.Decimal }> {
    const rows = await this.db.landingPageSku.findMany({
      where: { landingPageId: pageId },
      select: { skuId: true, price: true },
    });
    if (!rows.length) {
      throw AppException.validation('This offer is no longer available.');
    }

    const sku = await this.db.productSku.findFirst({
      where: {
        id: { in: rows.map((r) => r.skuId) },
        skuList: { code },
        active: true,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!sku) {
      throw AppException.validation('Please choose an available option.');
    }

    const row = rows.find((r) => r.skuId === sku.id)!;
    return { skuId: row.skuId, price: row.price };
  }

  /**
   * Which kind of order this page produces.
   *
   * `dropshipping` → `drop_shipping`, which takes no fee profile and buys from
   * platform stock. Everything else is the merchant working his own goods, and
   * the TYPE is read off the pinned profile's `operation` — `profile_operation`
   * is 1:1 with the three non-drop-shipping order types by construction, which
   * is the same equality `OrderCreateService.resolveContext` asserts.
   */
  async orderTypeFor(
    market: string,
    feeProfileId: number | null,
  ): Promise<OrderType> {
    if (market === 'dropshipping') return 'drop_shipping';
    if (!feeProfileId) {
      // Unreachable through the editor (`LandingService.resolveFeeProfile`),
      // and refused loudly here rather than defaulted — a guessed order type
      // decides whether we hold this merchant's stock and his money.
      throw AppException.validation('This offer is not configured for orders.');
    }
    const profile = await this.db.profileFee.findUnique({
      where: { id: feeProfileId },
      select: { operation: true },
    });
    if (!profile) {
      throw AppException.validation('This offer is not configured for orders.');
    }
    return profile.operation as OrderType;
  }

  /**
   * The customer picked a city NAME from the list this page published, so it is
   * matched back to its row. Case- and space-insensitive, in both languages,
   * because the page renders whichever the offer's locale asked for.
   *
   * An unmatched name is REFUSED rather than stored as free text: the city is
   * what routes the parcel, and a delivery company cannot ship to a spelling.
   */
  async resolveCity(
    countryId: number,
    name: string,
    locale: string,
  ): Promise<bigint> {
    const cities = await this.geo.cities(countryId);
    const needle = name.trim().toLowerCase();
    const hit = cities.find(
      (c) =>
        c.nameEn.trim().toLowerCase() === needle ||
        c.nameAr.trim().toLowerCase() === needle,
    );
    if (!hit) {
      LandingPublicService.logger.warn(
        `Landing order rejected: city "${name}" not found in country ${countryId} (locale ${locale})`,
      );
      throw AppException.validation('Please choose your city from the list.');
    }
    return hit.id;
  }

  /**
   * Take the idempotency key, or hand back what it already produced.
   *
   * Returns the previous result when this key has already been used, and
   * `null` when the claim is fresh and the caller should go on to write.
   */
  async claim(
    key: string,
    pageId: string,
  ): Promise<LandingOrderResultModel | null> {
    try {
      await this.db.landingOrderKey.create({
        data: { idempotencyKey: key, landingPageId: pageId },
      });
      return null;
    } catch (e) {
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2002'
      ) {
        throw e;
      }
    }

    // Somebody has this key. Either their order is written (return it) or they
    // are still writing it (wait briefly, then refuse rather than double-book).
    for (let i = 0; i < LandingPublicService.CLAIM_RETRIES; i++) {
      const row = await this.db.landingOrderKey.findUnique({
        where: { idempotencyKey: key },
        select: { orderId: true },
      });
      // The claim was released by a failed attempt — this submission is a
      // genuine retry of something that never succeeded, so let it through.
      if (!row) return this.claim(key, pageId);
      if (row.orderId) {
        return { id: row.orderId.toString(), duplicate: true };
      }
      await new Promise((r) =>
        setTimeout(r, LandingPublicService.CLAIM_WAIT_MS),
      );
    }

    throw AppException.conflict(
      'Your order is already being placed. Give it a moment before trying again.',
    );
  }

  /**
   * Fixed-window limits, per IP and per page. See the constants for why both.
   *
   * When Redis is away `incrWindow` counts in this process instead (per
   * instance, bounded) — customers still order, a flood still hits a ceiling.
   */
  async rateLimit(pageId: string): Promise<void> {
    // 104 — the per-IP part moved to the abuse engine (burst rule: more than
    // 3 attempts a minute → strike). What stays here is the hard ceiling on a
    // distributed flood at ONE page, which no per-identity rule can see.
    const window = LandingPublicService.WINDOW_SEC;
    const bucket = Math.floor(Date.now() / 1000 / window);
    const byPage = await this.cache.incrWindow(`rl:lp:page:${pageId}:${bucket}`, window);
    if (byPage > LandingPublicService.MAX_PER_PAGE) {
      LandingPublicService.logger.warn(
        `Landing page flooded: page=${pageId} (${byPage} in ${window}s)`,
      );
      throw AppException.validation(
        'This page is very busy right now. Please try again shortly.',
      );
    }
  }
}
