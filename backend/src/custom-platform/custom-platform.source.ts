import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ConfigService } from '@nestjs/config';
import { publicProductSql } from '../catalog/product-status';
import { parseImages, parseSpecs, parseVarietyKey } from '../catalog/catalog.product.service';
import { pickLocale } from '../catalog/catalog.mappers';
import { Locale } from '../catalog/catalog.models';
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
  virtual_stock: number;
  country: string;
  currency: string;
  variety_key: string | null;
}

/**
 * Reads the products we push: the marketplace gate (accepted + live + shown)
 * AND `is_dropshipping = 1`. Per product, its platform drop-shipping SKUs only
 * (no merchant, no seller share), on an active offer.
 *   price = product_skus.trader_price  (owner's pick)
 *   stock = product_skus.virtual_stock (owner's pick — what the storefront shows)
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

  /** First pushable product — the preview and the test request. */
  async first(locale: Locale): Promise<CanonicalProduct | null> {
    let after = 0;
    for (;;) {
      const pg = await this.page(after, 50, locale);
      if (pg.items[0]) return pg.items[0];
      if (pg.scanned < 50) return null;
      after = pg.lastId;
    }
  }

  /** Every pushable product, in id order. */
  async all(locale: Locale): Promise<CanonicalProduct[]> {
    const out: CanonicalProduct[] = [];
    let after = 0;
    for (;;) {
      const pg = await this.page(after, CustomPlatformSource.BATCH, locale);
      out.push(...pg.items);
      if (pg.scanned < CustomPlatformSource.BATCH) break;
      after = pg.lastId;
    }
    return out;
  }

  /** `scanned` / `lastId` count every row read (cursor), `items` only the sellable ones. */
  private async page(
    after: number,
    limit: number,
    locale: Locale,
  ): Promise<{ scanned: number; lastId: number; items: CanonicalProduct[] }> {
    const rows = await this.db.$queryRaw<ProductRow[]>`
      SELECT p.id, p.title_ar, p.title_en, p.title_ru,
             p.description_ar, p.description_en, p.description_ru,
             p.details, p.images, p.thumbnail
        FROM products p
       WHERE ${publicProductSql('p')} AND p.is_dropshipping = 1 AND p.id > ${after}
       ORDER BY p.id
       LIMIT ${limit}`;
    if (rows.length === 0) return { scanned: 0, lastId: after, items: [] };

    const ids = rows.map((r) => Number(r.id));
    const skus = await this.db.$queryRaw<SkuRow[]>`
      SELECT s.product_id, l.code, s.trader_price, s.virtual_stock, c.code AS country,
             c.currency_code AS currency, s.variety_key
        FROM product_skus s
        JOIN sku_list l ON l.id = s.sku_list_id
        JOIN countries c ON c.id = s.country_id
        JOIN product_country_offers o
          ON o.product_id = s.product_id AND o.country_id = s.country_id
       WHERE s.product_id IN (${Prisma.join(ids)})
         AND s.sale_type = 'dropshipping' AND s.owner_key = 0 AND s.merchant_key = 0
         AND s.active = 1 AND s.deleted_at IS NULL
         AND o.active = 1 AND o.deleted_at IS NULL
       ORDER BY s.product_id, c.code, l.code`;
    const byProduct = new Map<number, CanonicalSku[]>();
    for (const s of skus) {
      const k = Number(s.product_id);
      const list = byProduct.get(k) ?? [];
      list.push({
        sku: s.code,
        price: s.trader_price === null ? null : Number(s.trader_price),
        stock: Number(s.virtual_stock),
        country: s.country,
        currency: s.currency,
        variants: Object.fromEntries(parseVarietyKey(s.variety_key ?? '').map((v) => [v.key, v.value])),
      });
      byProduct.set(k, list);
    }

    // Cursor must advance past EVERY row read, including ones dropped below.
    const lastId = Number(rows[rows.length - 1].id);
    const mapped = rows.map((r) => {
      const id = Number(r.id);
      const props: Record<string, string> = {};
      for (const s of parseSpecs(r.details, locale, this.logger)) props[s.key] = s.value;
      const skuList = byProduct.get(id) ?? [];
      const prices = skuList.map((k) => k.price).filter((v): v is number => v !== null);
      const product: CanonicalProduct = {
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
      return { id, product };
    });
    // A product with no active drop-shipping SKU (no offer in any country, SKU
    // inactive, ...) has nothing to sell: pushing it gives receivers `skus: []`.
    return {
      scanned: rows.length,
      lastId,
      items: mapped.map((m) => m.product).filter((p) => p.skus.length > 0),
    };
  }

  /** Stored media is `/uploads/...` on our API host; the other side needs a full link. */
  private absolute(u: string): string {
    if (/^https?:\/\//i.test(u)) return u;
    const base = this.config.get<string>('publicApiUrl') ?? '';
    return `${base}${u.startsWith('/') ? '' : '/'}${u}`;
  }
}
