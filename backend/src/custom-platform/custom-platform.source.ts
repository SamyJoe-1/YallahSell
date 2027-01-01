import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ConfigService } from '@nestjs/config';
import { PUBLIC_STATUS, publicProductSql } from '../catalog/product-status';
import { parseImages, parseSpecs, parseVarietyKey } from '../catalog/catalog.product.service';
import { pickLocale } from '../catalog/catalog.mappers';
import { Locale } from '../catalog/catalog.models';
import type { FeedFilters } from './custom-platform.filters';
import type { CanonicalProduct, CanonicalSku } from './custom-platform.mapping';

interface ProductRow {
  id: number;
  title_ar: string;
  title_en: string;
  title_ru: string;
  description_ar: string | null;
  description_en: string | null;
  description_ru: string | null;
  details: string | null;
  images: string | null;
  thumbnail: string | null;
}

interface SkuRow {
  product_id: number;
  code: string;
  trader_price: Prisma.Decimal | string | null;
  stock: number;
  country: string;
  currency: string;
  variety_key: string | null;
}

/** A Services SKU has no storefront number: its stock is the real one. */
const STOCK = Prisma.sql`IF(s.sale_type = 'wholesale', s.stock, s.virtual_stock)`;

/** The SKUs are a second read: they can be switched off after the product was picked. */
const hasSkus = (p: CanonicalProduct): boolean => p.skus.length > 0;

/** One store's view of the catalogue: its language, its merchant and its filters. */
export interface FeedScope {
  locale: Locale;
  /** users.id of the merchant the store belongs to; the ONLY one whose Services SKUs may go out. */
  merchantId: bigint | null;
  filters: FeedFilters;
}

/**
 * Reads the accepted products we push, narrowed by the store's filters (156). Per
 * product, only the SKUs of the picked type and countries, on an active offer:
 * platform drop-shipping SKUs (no merchant, no seller share) of a product SHOWN on the
 * marketplace, and / or the store merchant's own Services SKUs.
 *   price = product_skus.trader_price  (owner's pick)
 *   stock = product_skus.virtual_stock (owner's pick — what the storefront shows);
 *           Services = the real stock, as the merchant sees it on the marketplace
 *
 * CACHE POLICY: none. Read once a day by the cron (cold path, must be current)
 * and once per preview/test by an admin. Batched by id cursor so 10k products
 * cost 2 queries per 500, never one per product.
 */
@Injectable()
export class CustomPlatformSource {
  private readonly logger = new Logger(CustomPlatformSource.name);
  private static readonly BATCH = 500;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly config: ConfigService,
  ) {}

  /** The first `limit` products these filters send — the preview and the test request. */
  async sample(scope: FeedScope, limit: number): Promise<CanonicalProduct[]> {
    return (await this.page(this.where(scope, true), scope, 0, limit)).filter(hasSkus);
  }

  /** How many products these filters send. */
  async count(scope: FeedScope): Promise<number> {
    const r = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM products p WHERE ${this.where(scope, true)}`;
    return Number(r[0].n);
  }

  /**
   * Every product of the scope, in id order, whatever its stock: the push applies the
   * availability filter itself, because it also depends on what was already sent.
   */
  async all(scope: FeedScope): Promise<CanonicalProduct[]> {
    const where = this.where(scope, false);
    const out: CanonicalProduct[] = [];
    let after = 0;
    for (;;) {
      const items = await this.page(where, scope, after, CustomPlatformSource.BATCH);
      out.push(...items.filter(hasSkus));
      if (items.length < CustomPlatformSource.BATCH) return out;
      after = Number(items[items.length - 1].id);
    }
  }

  /** The SKUs of product `p` that may go out (`s` = SKU, `o` = its offer, `c` = its country). */
  private sellable({ merchantId, filters: f }: FeedScope): Prisma.Sql {
    const ours = Prisma.sql`(${publicProductSql('p')} AND p.is_dropshipping = 1 AND s.sale_type = 'dropshipping' AND s.merchant_key = 0)`;
    // Hidden from the marketplace does not matter here: private stock usually is, and it only
    // goes to its owner. No merchant on the store = no Services SKU at all, never everybody's.
    const his =
      merchantId === null
        ? Prisma.sql`FALSE`
        : Prisma.sql`(p.is_wholesale = 1 AND s.sale_type = 'wholesale' AND s.merchant_key = ${merchantId})`;
    const lane = f.type === 'dropshipping' ? ours : f.type === 'services' ? his : Prisma.sql`(${ours} OR ${his})`;
    return Prisma.sql`${lane} AND s.owner_key = 0 AND s.active = 1 AND s.deleted_at IS NULL
         AND o.active = 1 AND o.deleted_at IS NULL
         ${f.countries.length ? Prisma.sql`AND c.code IN (${Prisma.join(f.countries)})` : Prisma.empty}`;
  }

  /** A product with no sellable SKU is never sent: receivers would get `skus: []`. */
  private where(scope: FeedScope, withAvailability: boolean): Prisma.Sql {
    const f = scope.filters;
    const hasSku = (extra: Prisma.Sql): Prisma.Sql => Prisma.sql`EXISTS (
      SELECT 1 FROM product_skus s
        JOIN countries c ON c.id = s.country_id
        JOIN product_country_offers o ON o.product_id = s.product_id AND o.country_id = s.country_id
       WHERE s.product_id = p.id AND ${this.sellable(scope)} ${extra})`;
    const inStock = hasSku(Prisma.sql`AND ${STOCK} > 0`);

    const and = [Prisma.sql`p.status = ${PUBLIC_STATUS} AND p.deleted_at IS NULL`, hasSku(Prisma.empty)];
    if (withAvailability && f.availability !== 'any')
      and.push(f.availability === 'yes' ? inStock : Prisma.sql`NOT ${inStock}`);
    if (f.categoryIds.length) and.push(Prisma.sql`p.category_id IN (${Prisma.join(f.categoryIds)})`);
    if (f.search) {
      const words = f.search.split(' ').map((w) => {
        const like = `%${w.replace(/[\\%_]/g, '\\$&')}%`;
        return Prisma.sql`(p.title_en LIKE ${like} OR p.title_ar LIKE ${like} OR p.title_ru LIKE ${like}
          OR EXISTS (SELECT 1 FROM sku_list k WHERE k.product_id = p.id AND k.code LIKE ${like}))`;
      });
      const byText = Prisma.join(words, ' AND ');
      and.push(/^\d{1,9}$/.test(f.search) ? Prisma.sql`(p.id = ${Number(f.search)} OR ${byText})` : byText);
    }
    return Prisma.join(and, ' AND ');
  }

  private async page(
    where: Prisma.Sql,
    scope: FeedScope,
    after: number,
    limit: number,
  ): Promise<CanonicalProduct[]> {
    const { locale } = scope;
    const rows = await this.db.$queryRaw<ProductRow[]>`
      SELECT p.id, p.title_ar, p.title_en, p.title_ru,
             p.description_ar, p.description_en, p.description_ru,
             p.details, p.images, p.thumbnail
        FROM products p
       WHERE ${where} AND p.id > ${after}
       ORDER BY p.id
       LIMIT ${limit}`;
    if (rows.length === 0) return [];

    const ids = rows.map((r) => Number(r.id));
    const skus = await this.db.$queryRaw<SkuRow[]>`
      SELECT s.product_id, l.code, s.trader_price, ${STOCK} AS stock, c.code AS country,
             c.currency_code AS currency, s.variety_key
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
        JOIN sku_list l ON l.id = s.sku_list_id
        JOIN countries c ON c.id = s.country_id
        JOIN product_country_offers o
          ON o.product_id = s.product_id AND o.country_id = s.country_id
       WHERE s.product_id IN (${Prisma.join(ids)})
         AND ${this.sellable(scope)}
       ORDER BY s.product_id, c.code, l.code, s.sale_type`;
    const byProduct = new Map<number, CanonicalSku[]>();
    for (const s of skus) {
      const k = Number(s.product_id);
      const list = byProduct.get(k) ?? [];
      list.push({
        sku: s.code,
        price: s.trader_price === null ? null : Number(s.trader_price),
        stock: Number(s.stock),
        country: s.country,
        currency: s.currency,
        variants: Object.fromEntries(parseVarietyKey(s.variety_key ?? '').map((v) => [v.key, v.value])),
      });
      byProduct.set(k, list);
    }

    return rows.map((r) => {
      const id = Number(r.id);
      const props: Record<string, string> = {};
      for (const s of parseSpecs(r.details, locale, this.logger)) props[s.key] = s.value;
      const skuList = byProduct.get(id) ?? [];
      const prices = skuList.map((k) => k.price).filter((v): v is number => v !== null);
      return {
        id: String(id),
        price: prices.length ? Math.min(...prices) : null,
        stock: skuList.reduce((n, k) => n + k.stock, 0),
        title: pickLocale(locale, { ar: r.title_ar, en: r.title_en, ru: r.title_ru }),
        description: pickLocale(locale, {
          ar: r.description_ar,
          en: r.description_en,
          ru: r.description_ru,
        }),
        properties: props,
        images: parseImages(r.images, r.thumbnail).map((u) => this.absolute(u)),
        skus: skuList,
        countries: [...new Set(skuList.map((k) => k.country))].sort(),
      };
    });
  }

  /** Stored media is `/uploads/...` on our API host; the other side needs a full link. */
  private absolute(u: string): string {
    if (/^https?:\/\//i.test(u)) return u;
    const base = this.config.get<string>('publicApiUrl') ?? '';
    return `${base}${u.startsWith('/') ? '' : '/'}${u}`;
  }
}
