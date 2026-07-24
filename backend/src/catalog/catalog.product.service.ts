import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import {
  BadgeColor,
  CountryOfferModel,
  Locale,
  MoneyModel,
  ProductDetailModel,
  ProductSkuModel,
  SkuSelectionModel,
  VarietyGroupModel,
  VarietyKind,
  VarietyValueModel,
} from './catalog.models';
import { pickLocale } from './catalog.mappers';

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
  private static readonly DETAIL_TTL = 600;
  /** Lookup tables change a few times a year; 1h is already conservative. */
  private static readonly LOOKUP_TTL = 3600;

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
          where: { active: true },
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

  /** "from→to" → the day ranges. ≤36 rows. */
  private async lanes(): Promise<
    Record<string, { dispatch: string; delivery: string }>
  > {
    return this.cache.getOrLoad(
      await this.key('lanes:all'),
      CatalogProductService.LOOKUP_TTL,
      async () => {
        const rows = await this.db.shippingLane.findMany({
          where: { active: true },
        });
        const out: Record<string, { dispatch: string; delivery: string }> = {};
        for (const r of rows) {
          out[`${r.fromCountryId}>${r.toCountryId}`] = {
            dispatch: range(r.dispatchMinDays, r.dispatchMaxDays),
            delivery: range(r.deliveryMinDays, r.deliveryMaxDays),
          };
        }
        return out;
      },
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Assembly
  // ───────────────────────────────────────────────────────────────────────────

  private async build(
    slug: string,
    locale: Locale,
  ): Promise<ProductDetailModel | null> {
    const row = await this.db.product.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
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
        category: {
          select: { slug: true, nameAr: true, nameEn: true, nameRu: true },
        },
        offers: {
          where: { active: true },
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
              // PLATFORM rows only. A seller's private share (owner_key != 0)
              // is his stock, not public availability — it must never appear on
              // the public product page.
              where: { active: true, ownerKey: 0n },
              orderBy: { id: 'asc' },
              select: {
                id: true,
                code: true,
                varietyKey: true,
                traderPrice: true,
                virtualStock: true,
                shipsFromCountryId: true,
              },
            },
          },
        },
      },
    });

    // `availability = false` means "not listed on the public marketplace" —
    // which since 005 is also how `seller_owned` products are excluded. A
    // direct URL hit on one must 404, not render.
    if (!row || !row.availability) return null;

    const [fees, lanes] = await Promise.all([this.fees(), this.lanes()]);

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

      const skus: ProductSkuModel[] = o.skus.map((s) => {
        // Platform SKUs are NOT NULL by DB CHECK; the ?? 0 is a type guard, not
        // a code path.
        const trader = s.traderPrice ?? new Prisma.Decimal(0);
        const landed = trader.plus(fee);
        return {
          id: String(s.id),
          code: s.code,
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
          stock: s.virtualStock,
          inStock: s.virtualStock > 0,
        };
      });

      const fromId = o.shipsFrom.id;
      const lane = lanes[`${fromId}>${o.countryId}`];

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
        fulfillmentFee: money(fee, cur, sym),
        logistics: {
          shipsFromCode: o.shipsFrom.code.toUpperCase(),
          shipsFromName: pickLocale(locale, {
            ar: o.shipsFrom.nameAr,
            en: o.shipsFrom.nameEn,
            ru: o.shipsFrom.nameRu,
          }),
          dispatchDays: lane?.dispatch,
          deliveryDays: lane?.delivery,
          domestic: fromId === o.countryId,
        },
        availableUnits: o.availableUnits,
        skus,
      });
    }

    return {
      id: String(row.id),
      slug: row.slug,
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
      thumbnail: row.thumbnail ?? undefined,
      images: parseImages(row.images, row.thumbnail),
      video: row.video ?? undefined,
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

function parseVarieties(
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
        image: typeof v.image === 'string' ? v.image : undefined,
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
function parseVarietyKey(varietyKey: string): SkuSelectionModel[] {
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
function parseSpecs(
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
function parseImages(raw: string | null, thumbnail: string | null): string[] {
  const parsed = safeParse(raw);
  const list: string[] = [];
  if (thumbnail) list.push(thumbnail);
  if (Array.isArray(parsed)) {
    for (const v of parsed) {
      if (typeof v === 'string' && v.trim() !== '' && !list.includes(v)) {
        list.push(v);
      }
    }
  }
  return list.slice(0, 12);
}
