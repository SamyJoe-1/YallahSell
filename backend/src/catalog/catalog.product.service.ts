import { Injectable, Logger } from '@nestjs/common';
import { absoluteUploadUrl } from '../common/public-urls';
import { Prisma } from '../prisma/catalog/generated';
import { PUBLIC_STATUS } from './product-status';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import {
  BadgeColor,
  CountryOfferModel,
  Locale,
  MoneyModel,
  OfferLogisticsModel,
  ProductDetailModel,
  ProductSkuModel,
  SkuSelectionModel,
  VarietyGroupModel,
  VarietyKind,
  VarietyValueModel,
} from './catalog.models';
import { pickLocale } from './catalog.mappers';
import { verifyPrivateLinkToken } from './private-link';

/**
 * A cached `shipping_lanes` row: durations already range-formatted, and the
 * ORIGIN COUNTRY'S LABEL denormalized onto it.
 *
 * The label lives here rather than being resolved at render time because a SKU
 * may ship from a country this product does not sell into — that country is not
 * in the page's own result set, and looking it up per SKU is a query per SKU on
 * the hottest read in the catalog. The lane table is ≤36 rows cached for an
 * hour, so carrying four extra strings on it costs nothing and removes the
 * lookup entirely.
 */
interface LaneInfo {
  fromCountryId: number;
  toCountryId: number;
  fromCode: string;
  fromNameAr: string;
  fromNameEn: string;
  fromNameRu: string;
  dispatch: string;
  delivery: string;
}

/**
 * Product detail read path.
 *
 * ONE database read assembles the whole page: product → offers → country →
 * SKUs, plus two tiny lookup tables (`country_fees`, `shipping_lanes`) that are
 * six and ≤36 rows respectively and are served from their own long-lived cache
 * entries. Everything else — the combination graph, the cost breakdown, the
 * suggested price band — is computed in memory from rows already loaded.
 *
 * There is deliberately NO per-country and NO per-SKU query anywhere. The
 * entire offer set ships in one document so that switching the country chip on
 * the client is local state rather than a round trip.
 */
@Injectable()
export class CatalogProductService {
  private readonly logger = new Logger(CatalogProductService.name);

  private static readonly NS = 'catalog';
  /**
   * 7d. A product document changes when someone edits the product, and that
   * edit bumps `ver:catalog` in the same flow — so freshness is event-driven
   * and the TTL is not a staleness control. At ~10k products × 3 locales this
   * namespace is the largest in Redis (~30k keys), which is the only reason
   * it is not longer: 7d bounds how long a MISSED invalidation could serve a
   * wrong price, and lets `allkeys-lru` reclaim products nobody visits.
   */
  private static readonly DETAIL_TTL = 604_800;
  /**
   * 5m, private (Information tab) documents only. They embed the merchant's
   * up-sell / cross-sell config, whose writes bump the `sellcfg` namespace and
   * NOT `catalog` — so unlike the public document, invalidation cannot be
   * relied on here and TTL is the freshness bound. Tiny keyspace, cold path.
   */
  private static readonly PRIVATE_TTL = 300;
  /**
   * 30d. Countries, categories and collections change monthly at most — the
   * previous 1h re-derived an identical list 24 times a day, forever. Handful
   * of keys, invalidated on write like everything else.
   */
  private static readonly LOOKUP_TTL = 2_592_000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private async key(suffix: string): Promise<string> {
    const v = await this.cache.version(CatalogProductService.NS);
    return `catalog:v${v}:${suffix}`;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Public entry point
  // ───────────────────────────────────────────────────────────────────────────

  async bySlug(
    slug: string,
    locale: Locale,
  ): Promise<ProductDetailModel | null> {
    return this.cache.getOrLoad(
      await this.key(`product:${slug}:${locale}`),
      CatalogProductService.DETAIL_TTL,
      () => this.build(slug, locale),
    );
  }

  /**
   * `/p/<token>` — the unlisted view of an approved-but-hidden product.
   *
   * Cache policy: key `product-private:<slug>:<merchant>:<locale>` in the
   * `catalog` namespace, 7d TTL like the public document; freshness comes from
   * the same `ver:catalog` bump every catalog mutation already performs, so an
   * edit reaches this page exactly when it reaches the public one. Null (bad
   * token, unknown/unapproved/archived product) is cached too — the loader is
   * cheap and a probe of garbage tokens must not become a query per request;
   * the HMAC check runs BEFORE the cache, so an unsigned token never even
   * creates a key.
   */
  async byPrivateToken(
    token: string,
    slug: string,
    locale: Locale,
  ): Promise<ProductDetailModel | null> {
    const claims = verifyPrivateLinkToken(token, slug);
    if (!claims) return null;
    return this.cache.getOrLoad(
      await this.key(
        `product-private:${claims.slug}:${claims.merchantId}:${locale}`,
      ),
      CatalogProductService.PRIVATE_TTL,
      () =>
        this.build(claims.slug, locale, { merchantId: claims.merchantId }),
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Lookup tables — small, hot, and cached whole rather than row by row
  // ───────────────────────────────────────────────────────────────────────────

  /** countryId → summed fee + markup band. Six rows. */
  private async fees(): Promise<
    Record<number, { fee: string; minBp: number; maxBp: number }>
  > {
    return this.cache.getOrLoad(
      await this.key('fees:all'),
      CatalogProductService.LOOKUP_TTL,
      async () => {
        const rows = await this.db.countryFee.findMany({
          where: { active: true, deletedAt: null },
        });
        const out: Record<
          number,
          { fee: string; minBp: number; maxBp: number }
        > = {};
        for (const r of rows) {
          // Summed HERE, once, on the server. `delivery_fee` and
          // `callcenter_fee` never travel to a client in separable form.
          out[r.countryId] = {
            fee: r.deliveryFee.plus(r.callcenterFee).toFixed(2),
            minBp: r.markupMinBp,
            maxBp: r.markupMaxBp,
          };
        }
        return out;
      },
    );
  }

  /**
   * The lane table, indexed two ways — ≤36 rows, one cached load for both.
   *
   * `byId`    — a SKU that picked its own lane (`shipping_lane_id`).
   * `byRoute` — the offer default, and any SKU that inherits it.
   *
   * Two indexes rather than a find(): this runs once per SKU on every product
   * render, and a linear scan there is a scan ×40 SKUs ×N requests.
   */
  private async lanes(): Promise<{
    byId: Record<string, LaneInfo>;
    byRoute: Record<string, LaneInfo>;
  }> {
    return this.cache.getOrLoad(
      await this.key('lanes:all'),
      CatalogProductService.LOOKUP_TTL,
      async () => {
        const rows = await this.db.shippingLane.findMany({
          where: { active: true, deletedAt: null },
          include: {
            fromCountry: {
              select: { code: true, nameAr: true, nameEn: true, nameRu: true },
            },
          },
        });
        const byId: Record<string, LaneInfo> = {};
        const byRoute: Record<string, LaneInfo> = {};
        for (const r of rows) {
          const info: LaneInfo = {
            fromCountryId: r.fromCountryId,
            toCountryId: r.toCountryId,
            fromCode: r.fromCountry.code,
            fromNameAr: r.fromCountry.nameAr,
            fromNameEn: r.fromCountry.nameEn,
            fromNameRu: r.fromCountry.nameRu,
            dispatch: range(r.dispatchMinDays, r.dispatchMaxDays),
            delivery: range(r.deliveryMinDays, r.deliveryMaxDays),
          };
          byId[String(r.id)] = info;
          byRoute[`${r.fromCountryId}>${r.toCountryId}`] = info;
        }
        return { byId, byRoute };
      },
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Assembly
  // ───────────────────────────────────────────────────────────────────────────

  private async build(
    slug: string,
    locale: Locale,
    priv?: { merchantId: string },
  ): Promise<ProductDetailModel | null> {
    // Private view of a MERCHANT link: that merchant's own Services (wholesale)
    // SKUs replace the platform drop-shipping ones. Admin link (`0`) keeps the
    // platform SKUs — it must never carry any merchant's stock, because the
    // link itself is shareable.
    const merchantSkus = priv !== undefined && priv.merchantId !== '0';
    const skuWhere: Prisma.ProductSkuWhereInput = merchantSkus
      ? {
          active: true,
          saleType: 'wholesale',
          merchantId: BigInt(priv.merchantId),
          deletedAt: null,
        }
      : priv
        ? // Admin link: EVERY platform-owned SKU (any sale type, active or
          // not) — the owner sees the whole product, incl. wholesale rows.
          { ownerKey: 0n, deletedAt: null }
        : {
            active: true,
            ownerKey: 0n,
            saleType: 'dropshipping',
            deletedAt: null,
          };

    const row = await this.db.product.findUnique({
      // `findUnique` accepts only the unique field, so the archived check
      // cannot live here — it is applied to the result below. Fetching one row
      // by unique key and discarding it is cheaper than the findFirst this
      // would otherwise become, which cannot use the unique index as directly.
      where: { slug },
      select: {
        id: true,
        slug: true,
        deletedAt: true,
        status: true,
        isDropshipping: true,
        titleAr: true,
        titleEn: true,
        titleRu: true,
        descriptionAr: true,
        descriptionEn: true,
        descriptionRu: true,
        details: true,
        varieties: true,
        thumbnail: true,
        images: true,
        video: true,
        badge: true,
        badgeColor: true,
        availability: true,
        showPrice: true,
        showRequest: true,
        category: {
          select: { slug: true, nameAr: true, nameEn: true, nameRu: true },
        },
        offers: {
          // Nested reads need their own filter: a client extension hooks only
          // top-level operations, so nothing global can reach in here.
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
          select: {
            countryId: true,
            shipsFromCountryId: true,
            deliveryFeeOverride: true,
            callcenterFeeOverride: true,
            markupMinBp: true,
            markupMaxBp: true,
            availableUnits: true,
            country: {
              select: {
                id: true,
                code: true,
                nameAr: true,
                nameEn: true,
                nameRu: true,
                currencyCode: true,
                currencySymbol: true,
                exchangeRate: true,
                flagSvg: true,
              },
            },
            shipsFrom: {
              select: {
                id: true,
                code: true,
                nameAr: true,
                nameEn: true,
                nameRu: true,
              },
            },
            skus: {
              // PLATFORM DROP-SHIPPING rows only. Two exclusions, both hard:
              //
              //  • ownerKey != 0 — a seller's private share of our stock. His
              //    stock, not public availability.
              //  • saleType != 'dropshipping' — a `wholesale` row (labelled
              //    "Services" in the admin). The marketplace is 100%
              //    drop-shipping; a Services SKU must NEVER surface here, even
              //    when it is the only SKU the product has. Without this filter
              //    a product whose sole SKU is `wholesale` printed that SKU's
              //    code, cost and floor price on the public Drop-shipping tab
              //    (schema: "wholesale rows never reach the storefront").
              // (Private merchant link: swapped for that merchant's wholesale
              // rows — see `skuWhere` above.)
              where: skuWhere,
              orderBy: { id: 'asc' },
              select: {
                id: true,
                skuList: { select: { code: true } },
                varietyKey: true,
                traderPrice: true,
                virtualStock: true,
                stock: true,
                showPrice: true,
                // 007: the lane this SKU actually travels. NULL = inherit the
                // offer's. `shipsFromCountryId` is deliberately NOT selected —
                // it is the deprecated column and reading it here is what let
                // the two sources of truth drift in the first place.
                shippingLaneId: true,
              },
            },
          },
        },
      },
    });

    // Marketplace visibility is `status` AND `availability` (owner-confirmed):
    // `status` is the approval workflow's yes/no, `availability` is the
    // "Shown"/"Hidden" storefront toggle an admin sets on the product (see
    // StatusPage.tsx / `setProductAvailability`). Both are required; an
    // unapproved OR a hidden product does not exist as far as the public is
    // concerned — it 404s exactly like a product that does not exist.
    //
    // `isDropshipping` is deliberately NOT checked here any more. It used to
    // be half the gate (012: "the marketplace is 100% drop-shipping"), but
    // that blocked Services/wholesale products from ever having a public page
    // at all. It is now a pure fulfillment-type dimension (in-house vs
    // services) — a Services product with a public page simply has no
    // drop-shipping SKUs, which the Dropshipping tab handles with a
    // placeholder rather than blank content.
    // `deletedAt` is checked HERE rather than in the where clause above,
    // because findUnique accepts only the unique field. An archived product
    // must 404 exactly like a non-existent one — never render, never redirect,
    // and never leak the fact that it once existed.
    //
    // PRIVATE VIEW: `availability` is the one gate it lifts — that is its whole
    // purpose (an approved product held off the marketplace). Approval and
    // archival still apply in full, so a rejected/pending/deleted product is
    // not reachable even with a validly signed link.
    if (
      !row ||
      row.status !== PUBLIC_STATUS ||
      (!priv && !row.availability) ||
      row.deletedAt !== null
    ) {
      return null;
    }

    const [fees, lanes] = await Promise.all([this.fees(), this.lanes()]);

    // Merchant Information view: his up-sell prices and cross-sell edges for the
    // SKUs on this page. Two bounded reads on this product's SKU ids, only on
    // this cold, cached path — never on the public document.
    const ext = {
      up: new Map<bigint, Prisma.Decimal>(),
      cross: new Map<bigint, Array<{ code: string; price: Prisma.Decimal }>>(),
    };
    if (merchantSkus && priv) {
      const mKey = BigInt(priv.merchantId);
      const skuIds = row.offers.flatMap((o) => o.skus.map((k) => k.id));
      if (skuIds.length) {
        const [ups, edges] = await Promise.all([
          this.db.productSellPrice.findMany({
            where: {
              merchantKey: mKey,
              skuId: { in: skuIds },
              active: true,
              deletedAt: null,
              upSellPrice: { not: null },
            },
            select: { skuId: true, upSellPrice: true },
          }),
          this.db.skuCrossSell.findMany({
            where: {
              merchantKey: mKey,
              sourceSkuId: { in: skuIds },
              active: true,
              deletedAt: null,
            },
            select: { sourceSkuId: true, targetSkuId: true, unitPrice: true },
          }),
        ]);
        for (const u of ups) ext.up.set(u.skuId, u.upSellPrice!);
        if (edges.length) {
          const targets = await this.db.productSku.findMany({
            where: { id: { in: [...new Set(edges.map((e) => e.targetSkuId))] } },
            select: { id: true, skuList: { select: { code: true } } },
          });
          const codeOf = new Map(targets.map((t) => [t.id, t.skuList.code]));
          for (const e of edges) {
            const code = codeOf.get(e.targetSkuId);
            if (!code) continue;
            const list = ext.cross.get(e.sourceSkuId) ?? [];
            list.push({ code, price: e.unitPrice });
            ext.cross.set(e.sourceSkuId, list);
          }
        }
      }
    }

    const varieties = parseVarieties(row.varieties, locale, this.logger);

    const offers: CountryOfferModel[] = [];
    for (const o of row.offers) {
      const feeRow = fees[o.countryId];

      // An unconfigured country falls back to a zero fee rather than being
      // dropped: hiding the country would look like "we don't ship there",
      // which is a worse lie than a visibly missing fee. Loud in the log.
      if (!feeRow) {
        this.logger.warn(
          `country_fees missing for country_id=${o.countryId} (product ${row.slug})`,
        );
      }

      const fee = new Prisma.Decimal(
        o.deliveryFeeOverride && o.callcenterFeeOverride
          ? o.deliveryFeeOverride.plus(o.callcenterFeeOverride).toFixed(2)
          : (feeRow?.fee ?? '0.00'),
      );
      // Multiplier of landed cost in basis points: 22000 = 220% = "+120%".
      const minBp = o.markupMinBp ?? feeRow?.minBp ?? 22000;
      const maxBp = o.markupMaxBp ?? feeRow?.maxBp ?? 27000;

      const cur = o.country.currencyCode;
      const sym = o.country.currencySymbol;

      // The offer's own lane: the default every SKU inherits unless it picked
      // its own, and what the country strip shows when the offer has no SKUs.
      const offerLane = lanes.byRoute[`${o.shipsFromCountryId}>${o.countryId}`];
      if (!offerLane) {
        // Same honest-degradation rule as country_fees: a missing lane must not
        // hide the country. Defaults render, and the gap is loud in the log.
        this.logger.warn(
          `shipping_lanes missing for ${o.shipsFromCountryId}>${o.countryId} (product ${row.slug})`,
        );
      }

      /**
       * Ships From / Dispatch / Delivery for one lane. Every label is read off
       * the lane itself; the offer's own `shipsFrom` is used only when no lane
       * row exists at all, which is the degraded case warned about above.
       */
      const logisticsFor = (
        lane: LaneInfo | undefined,
      ): OfferLogisticsModel => {
        const fromId = lane?.fromCountryId ?? o.shipsFromCountryId;
        return {
          shipsFromCode: (lane?.fromCode ?? o.shipsFrom.code).toUpperCase(),
          shipsFromName: pickLocale(locale, {
            ar: lane?.fromNameAr ?? o.shipsFrom.nameAr,
            en: lane?.fromNameEn ?? o.shipsFrom.nameEn,
            ru: lane?.fromNameRu ?? o.shipsFrom.nameRu,
          }),
          dispatchDays: lane?.dispatch,
          deliveryDays: lane?.delivery,
          domestic: fromId === o.countryId,
        };
      };

      const skus: ProductSkuModel[] = o.skus.map((s) => {
        // A SKU that picked its own lane overrides the offer default. The FK
        // guarantees that lane's destination IS this SKU's country, so no
        // validation is needed here — the database already refused the wrong
        // ones at write time.
        const lane = s.shippingLaneId
          ? (lanes.byId[String(s.shippingLaneId)] ?? offerLane)
          : offerLane;
        // Platform SKUs are NOT NULL by DB CHECK; the ?? 0 is a type guard, not
        // a code path.
        const trader = s.traderPrice ?? new Prisma.Decimal(0);
        const landed = trader.plus(fee);
        return {
          id: String(s.id),
          code: s.skuList.code,
          varietyKey: s.varietyKey,
          selection: parseVarietyKey(s.varietyKey),
          traderPrice: money(trader, cur, sym),
          costToDoor: money(landed, cur, sym),
          // Basis points ÷ 10000, in Decimal. Doing this with floats is how a
          // price band renders 2241.9999999998.
          suggestedMin: money(
            landed.times(minBp).dividedBy(10000),
            cur,
            sym,
          ),
          suggestedMax: money(
            landed.times(maxBp).dividedBy(10000),
            cur,
            sym,
          ),
          // "On request" is the PRODUCT'S call (`products.show_request`), not
          // the per-SKU bookkeeping flag (`product_skus.on_request` — set by
          // 023 to mark "no figure ever saved" and never meant to drive the
          // storefront label). TRUE hides the real count for every SKU on
          // this product and shows "On Request" instead.
          // Merchant's own Information view: his REAL units, never masked by
          // the product's public "on request" switch.
          // ANY private link (`/p/<token>/…`, admin `0` or merchant) is a
          // deliberate share: the link itself is the only secret, so the
          // "on request" stock gate and the 017 price gate are both off.
          // They apply only on the public listing of non-hidden products.
          stock: merchantSkus
            ? s.stock
            : priv
              ? s.virtualStock
              : row.showRequest
                ? 0
                : s.virtualStock,
          inStock: merchantSkus
            ? s.stock > 0
            : priv
              ? s.virtualStock > 0
              : row.showRequest
                ? false
                : s.virtualStock > 0,
          onRequest: priv ? false : row.showRequest,
          // SKU override wins when set; otherwise inherit the product's
          // default (017). Resolved here, once, so no client re-implements
          // the inheritance rule. Private links bypass it.
          showPrice: priv ? true : (s.showPrice ?? row.showPrice),
          logistics: logisticsFor(lane),
          ...(merchantSkus
            ? {
                upSellPrice: ext.up.get(s.id)
                  ? money(ext.up.get(s.id)!, cur, sym)
                  : undefined,
                crossSells: (ext.cross.get(s.id) ?? []).map((c) => ({
                  code: c.code,
                  unitPrice: money(c.price, cur, sym),
                })),
              }
            : {}),
        };
      });

      offers.push({
        countryCode: o.country.code.toUpperCase(),
        countryName: pickLocale(locale, {
          ar: o.country.nameAr,
          en: o.country.nameEn,
          ru: o.country.nameRu,
        }),
        flagSvg: o.country.flagSvg ?? undefined,
        currencyCode: cur,
        currencySymbol: sym ?? undefined,
        // Local units per 1 USD. Omitted for a USD country or a non-positive
        // rate so the client's USD toggle simply does not render.
        usdRate:
          cur !== 'USD' && o.country.exchangeRate.greaterThan(0)
            ? o.country.exchangeRate.toString()
            : undefined,
        fulfillmentFee: money(fee, cur, sym),
        // Offer-level logistics is now the DEFAULT, not the truth: it is what a
        // SKU inherits and what renders before one is selected. The buy box
        // must read `sku.logistics` once a SKU is chosen — see ProductSkuModel.
        logistics: logisticsFor(offerLane),
        availableUnits: o.availableUnits,
        skus,
      });
    }

    // A dropshipping-flagged product with zero platform dropshipping SKUs
    // across every offer is a genuinely broken listing (nothing to sell) —
    // still 404 that case. A Services-only product (`isDropshipping = false`)
    // is EXPECTED to carry zero dropshipping SKUs by construction (its SKUs
    // are all `saleType: 'wholesale'`, filtered out above) and must NOT 404
    // here — its public page exists so the storefront can show the Services
    // tab and the Dropshipping-tab placeholder message, owner-confirmed.
    if (
      !priv &&
      row.isDropshipping &&
      !offers.some((o) => o.skus.length > 0)
    ) {
      return null;
    }

    return {
      id: String(row.id),
      slug: row.slug,
      isDropshipping: row.isDropshipping,
      title: pickLocale(locale, {
        ar: row.titleAr,
        en: row.titleEn,
        ru: row.titleRu,
      }),
      description:
        pickLocale(locale, {
          ar: row.descriptionAr,
          en: row.descriptionEn,
          ru: row.descriptionRu,
        }) || undefined,
      thumbnail: absoluteUploadUrl(row.thumbnail),
      images: parseImages(row.images, row.thumbnail),
      video: absoluteUploadUrl(row.video),
      badge: row.badge ?? undefined,
      badgeColor: (row.badgeColor as BadgeColor | null) ?? undefined,
      categorySlug: row.category?.slug,
      categoryName: row.category
        ? pickLocale(locale, {
            ar: row.category.nameAr,
            en: row.category.nameEn,
            ru: row.category.nameRu,
          })
        : undefined,
      varieties,
      specs: parseSpecs(row.details, locale, this.logger),
      offers,
      ...(priv ? { privateView: true } : {}),
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Parsing. Every function here is TOTAL: a malformed blob degrades to an empty
// result and a warning, never an exception. These columns are LongText that
// MySQL does not validate, so a single bad row must not be able to 500 the
// product page — or, worse, the listing that embeds it.
// ─────────────────────────────────────────────────────────────────────────────

function money(
  amount: Prisma.Decimal,
  currencyCode: string,
  currencySymbol: string | null,
): MoneyModel {
  return {
    amount: amount.toFixed(2),
    currencyCode,
    currencySymbol: currencySymbol ?? undefined,
  };
}

function range(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`;
}

function safeParse(raw: string | null): unknown {
  if (!raw || raw.trim() === '') return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Localized string, or a plain string, or nothing. */
function label(v: unknown, locale: Locale, fallback: string): string {
  if (typeof v === 'string' && v.trim() !== '') return v;
  if (isRecord(v)) {
    const got = pickLocale(locale, {
      ar: typeof v.ar === 'string' ? v.ar : undefined,
      en: typeof v.en === 'string' ? v.en : undefined,
      ru: typeof v.ru === 'string' ? v.ru : undefined,
    });
    if (got) return got;
  }
  return fallback;
}

/** `#abc` / `#aabbcc` only. Anything else is not rendered as a colour. */
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
function hex(v: unknown): string | undefined {
  return typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : undefined;
}

/**
 * Legacy fallback ONLY. Rows written before `type` existed get a guess from the
 * key name; rows that declare a type always win. Even when this fires, a value
 * still needs its own `hex` to render as a swatch — a group whose values carry
 * no colour degrades to chips rather than to grey blobs.
 */
const COLOR_KEYS = new Set([
  'color',
  'colors',
  'colour',
  'colours',
  'لون',
  'الوان',
  'الألوان',
  'اللون',
  'цвет',
]);

export function parseVarieties(
  raw: string | null,
  locale: Locale,
  logger: Logger,
): VarietyGroupModel[] {
  const parsed = safeParse(raw);
  if (parsed === null) return [];
  if (!Array.isArray(parsed)) {
    logger.warn('products.varieties is not an array — ignored');
    return [];
  }

  const groups: VarietyGroupModel[] = [];
  const seenKeys = new Set<string>();

  for (const g of parsed) {
    if (!isRecord(g)) continue;
    const key = typeof g.key === 'string' ? g.key.trim().toLowerCase() : '';
    if (!key || seenKeys.has(key)) continue;

    const rawValues = Array.isArray(g.values) ? g.values : [];
    const values: VarietyValueModel[] = [];
    const seenValues = new Set<string>();

    for (const v of rawValues) {
      if (!isRecord(v)) continue;
      const value = typeof v.v === 'string' ? v.v.trim().toLowerCase() : '';
      if (!value || seenValues.has(value)) continue;
      seenValues.add(value);
      values.push({
        value,
        label: label(v.label, locale, value),
        hex: hex(v.hex),
        hex2: hex(v.hex2),
        image: typeof v.image === 'string' ? absoluteUploadUrl(v.image) : undefined,
      });
    }
    if (values.length === 0) continue;

    // Resolve `kind` ONCE, here. The client is never handed a decision it
    // would have to make with a heuristic of its own.
    let kind: VarietyKind;
    const declared = typeof g.type === 'string' ? g.type.toLowerCase() : '';
    if (declared === 'swatch' || declared === 'chip' || declared === 'image') {
      kind = declared as VarietyKind;
    } else if (COLOR_KEYS.has(key)) {
      kind = VarietyKind.swatch;
    } else {
      kind = VarietyKind.chip;
    }
    // A swatch with nothing to paint is a chip. This is the guard that stops a
    // colour NAME from being rendered as a colour.
    if (kind === VarietyKind.swatch && !values.some((v) => v.hex)) {
      kind = VarietyKind.chip;
    }
    if (kind === VarietyKind.image && !values.some((v) => v.image)) {
      kind = VarietyKind.chip;
    }

    seenKeys.add(key);
    groups.push({ key, label: label(g.label, locale, key), kind, values });
  }
  return groups;
}

/** `color:black|size:m` → [{key:'color',value:'black'}, …]. */
export function parseVarietyKey(varietyKey: string): SkuSelectionModel[] {
  if (!varietyKey) return [];
  const out: SkuSelectionModel[] = [];
  for (const part of varietyKey.split('|')) {
    const i = part.indexOf(':');
    if (i <= 0) continue;
    out.push({ key: part.slice(0, i), value: part.slice(i + 1) });
  }
  return out;
}

/**
 * `details` stays what it always was — free-form spec rows for the description
 * panel. It has no role in SKU selection; that is `varieties`, which is why 005
 * added a separate column instead of overloading this one.
 */
export function parseSpecs(
  raw: string | null,
  locale: Locale,
  logger: Logger,
): SkuSelectionModel[] {
  const parsed = safeParse(raw);
  if (parsed === null) return [];

  const out: SkuSelectionModel[] = [];
  if (Array.isArray(parsed)) {
    for (const r of parsed) {
      if (!isRecord(r)) continue;
      const k = label(r.key ?? r.label ?? r.name, locale, '');
      const v = label(r.value ?? r.val, locale, '');
      if (k && v) out.push({ key: k, value: v });
    }
  } else if (isRecord(parsed)) {
    for (const [k, v] of Object.entries(parsed)) {
      const val = label(v, locale, typeof v === 'number' ? String(v) : '');
      if (k && val) out.push({ key: k, value: val });
    }
  } else {
    logger.warn('products.details has an unexpected shape — ignored');
  }
  return out.slice(0, 40); // bounded: a runaway blob must not bloat the page
}

/**
 * Gallery. The thumbnail is guaranteed to be first and never duplicated, so the
 * client can render `images[0]` as the opening frame without its own fallback
 * chain.
 */
export function parseImages(raw: string | null, thumbnail: string | null): string[] {
  const parsed = safeParse(raw);
  const list: string[] = [];
  const abs = (u: string): string => absoluteUploadUrl(u) ?? u;
  if (thumbnail) list.push(abs(thumbnail));
  if (Array.isArray(parsed)) {
    for (const raw of parsed) {
      const v = typeof raw === 'string' ? abs(raw) : raw;
      if (typeof v === 'string' && v.trim() !== '' && !list.includes(v)) {
        list.push(v);
      }
    }
  }
  return list.slice(0, 12);
}
