import {
  parseImages,
  parseVarietyKey,
} from '../catalog/catalog.product.service';
import { shopifyImageUrl, type ShopifyProduct } from './shopify-export';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import {
  AdminCitiesArgs,
  AdminAreasArgs,
  AdminCountriesArgs,
  AdminLanesArgs,
  AdminProductsArgs,
  AdminServiceRequestsArgs,
  AdminTradersArgs,
} from './admin.args';
import {
  AdminCityPageModel,
  AdminAreaPageModel,
  AdminCountryDetailModel,
  AdminCountryPageModel,
  AdminLanePageModel,
  AdminLaneRowModel,
  AdminProductPageModel,
  AdminServiceRequestPageModel,
  AdminTraderPageModel,
} from './admin.models';
import { numericIds, orderBy, paginate, resolveDateWindow } from './admin.util';
import { intId, searchWhere } from '../common/search-query';
import { CacheService } from '../cache/cache.service';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
import { AdminProductStatsService } from './admin.product-stats';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { mintPrivateLinkToken } from '../catalog/private-link';
import {
  PRODUCT_STATUSES,
  type ProductStatus,
} from '../catalog/product-status';

/** "0–1" / "3" — one formatter, so no screen invents its own range. */
function range(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`;
}

/**
 * Products / Countries / Exchange Rates / Shipping Lanes.
 *
 * All three read the CATALOG database, which is a separate Prisma client from
 * the auth database — hence a separate service rather than more methods on
 * AdminUsersService. Nothing here joins across the two; a screen that needs
 * both composes them in the resolver.
 */
/** One live SKU as the Products export needs it. */
export interface ExportSkuRow {
  code: string;
  stock: number;
  price?: string;
  currencyCode: string;
  countryName: string;
  supplyModel: 'Drop-shipping' | 'Wholesale';
}

/** Most distinct terms one pasted product search will match. */
const MAX_BULK_TOKENS = 500;
/** Longest search still treated as a phrase (text arm). See loadProducts. */
const MAX_PHRASE_WORDS = 6;

@Injectable()
export class AdminCatalogService {
  private readonly logger = new Logger(AdminCatalogService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly counts: AdminCountService,
    private readonly reads: AdminReadCacheService,
    private readonly productStats: AdminProductStatsService,
    private readonly cache: CacheService,
  ) {}

  // ── Products ───────────────────────────────────────────────────────────────

  /**
   * Path of the unlisted `/p/<token>` page for a product (approved but hidden).
   *
   * `merchantId` null = staff caller → admin link (platform view). A merchant
   * caller gets a link bound to HIS id, and only for a product he is linked to
   * (≥1 live wholesale SKU of his) — the same "his product" definition the list
   * scope uses. Not cached: one indexed PK read + one EXISTS on a click.
   * Ineligible and unknown collapse to the same NotFound.
   */
  async privateLinkPath(
    productId: number,
    merchantId: bigint | null,
  ): Promise<string> {
    const p = await this.db.product.findFirst({
      where: { id: productId, deletedAt: null, status: 'accepted_admin' },
      select: { slug: true },
    });
    const linked =
      p !== null &&
      (merchantId === null ||
        (await this.db.productSku.count({
          where: {
            productId,
            merchantId,
            saleType: 'wholesale',
            deletedAt: null,
          },
          take: 1,
        })) > 0);
    if (!p || !linked) throw AppException.notFound('Product not found.');

    const token = mintPrivateLinkToken({
      merchantId: merchantId === null ? '0' : merchantId.toString(),
      slug: p.slug,
    });
    if (!token) {
      throw new AppException(
        ErrorCode.INTERNAL,
        'Private links are not configured on this server.',
      );
    }
    return `/p/${token}/${p.slug}`;
  }

  private static readonly PRODUCT_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.ProductOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    title: (dir) => ({ titleEn: dir }),
    id: (dir) => ({ id: dir }),
    sortOrder: (dir) => ({ sortOrder: dir }),
    slug: (dir) => ({ slug: dir }),
    category: (dir) => ({ category: { nameEn: dir } }),
    listed: (dir) => ({ availability: dir }),
    // Sorting by "type" means grouping the marketplace-eligible rows together,
    // which is the drop-shipping flag — the wholesale flag is the secondary
    // key so Both and Wholesale do not interleave arbitrarily.
    supply: (dir) => ({ isDropshipping: dir }),
    // `skus` and `stock` sort on the OFFER rollups, which is why those columns
    // are denormalized in the first place: a live SUM() over product_skus per
    // row cannot be an ORDER BY on a ten-million-row table.
    markets: (dir) => ({ offers: { _count: dir } }),
  };

  /**
   * Cache policy — `admin:v{admincount}:read:products.list:{hash}`, TTL 24h,
   * invalidated by the `admincount` bump that every product write, status
   * transition and archive/restore already performs.
   *
   * The key carries the RESOLVED date window rather than the preset name, so
   * a "this month" view cannot serve last month's rows after midnight on the
   * 1st. Same reasoning as `AdminAccessService.roles`.
   */
  /** Sorts over order data that no product column holds (Products Stats). */
  private static readonly ACTIVITY_SORTS = ['orders', 'stock', 'activity'];

  /** True when a list request depends on order data, not just the catalogue. */
  static usesActivity(args: AdminProductsArgs): boolean {
    return (
      args.status === 'busy' ||
      args.status === 'idle' ||
      AdminCatalogService.ACTIVITY_SORTS.includes(args.sort ?? '')
    );
  }

  async products(args: AdminProductsArgs): Promise<AdminProductPageModel> {
    return this.reads.read(
      'products.list',
      {
        args,
        // Order writes do not bump the admin namespace.
        activity: AdminCatalogService.usesActivity(args)
          ? await this.productStats.stamp()
          : undefined,
        window: resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo),
      },
      [],
      () => this.loadProducts(args),
    );
  }

  /** Ids of the Dropshipping products a merchant picked. Cap guards the IN list. */
  private async savedProductIds(merchantIds: bigint[]): Promise<Set<number>> {
    if (merchantIds.length === 0) return new Set();
    try {
      const rows = await this.db.$queryRawUnsafe<Array<{ product_id: number }>>(
        `SELECT DISTINCT product_id FROM merchant_saved_products WHERE merchant_id IN (${merchantIds.map(() => '?').join(',')}) LIMIT 5000`,
        ...merchantIds,
      );
      return new Set(rows.map((r) => Number(r.product_id)));
    } catch (e) {
      // Migration 108 not applied yet: fall back to the pre-108 behaviour (the
      // merchant's own-SKU products only) instead of failing the whole list.
      this.logger.error(
        `merchant_saved_products unreadable — run catalog:migrate (108): ${(e as Error).message}`,
      );
      return new Set();
    }
  }

  private async rankByActivity(
    where: Prisma.ProductWhereInput,
    args: AdminProductsArgs,
  ): Promise<number[]> {
    const allTime = args.period === 'all';
    const [products, activity] = await Promise.all([
      this.db.product.findMany({ where, select: { id: true, status: true } }),
      this.productStats.all(allTime),
    ]);
    const stats = new Map(activity.map((s) => [s.productId, s]));
    const key = (p: { id: number; status: ProductStatus }): number => {
      const s = stats.get(p.id);
      if (args.sort === 'stock') return s?.stockNet ?? 0;
      if (args.sort === 'orders') {
        return (allTime ? s?.ordersTotal : s?.orders48h) ?? 0;
      }
      // Status: Pending, then Idle, then Active.
      if (p.status !== 'accepted_admin') return 0;
      return s && s.orders48h > 0 ? 2 : 1;
    };
    const sign = args.dir === 'asc' ? 1 : -1;
    return products
      .map((p) => ({ id: p.id, key: key(p) }))
      .sort((a, b) => (a.key - b.key) * sign || b.id - a.id)
      .map((p) => p.id);
  }

  private async loadProducts(
    args: AdminProductsArgs,
  ): Promise<AdminProductPageModel> {
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    // Archived rows are excluded from every admin LIST. They are not gone —
    // the Archive section is where they live, and restoring one puts it back
    // here. A list that mixed them in would make "why is this country still
    // showing" the first support question after any delete.
    const where: Prisma.ProductWhereInput = { deletedAt: null };

    // Explicit row selection (checked rows → Export). Narrows to exactly these
    // ids; every other filter still applies on top.
    const picked = numericIds(args.ids);
    if (picked) where.id = { in: picked };

    // A checked-rows export means "exactly these rows". Applying the date
    // window on top would silently drop any picked product created outside it,
    // which is why the client also hides the date control once rows are ticked.
    if (!picked && (w.gte || w.lt)) {
      where.createdAt = {
        ...(w.gte && { gte: w.gte }),
        ...(w.lt && { lt: w.lt }),
      };
    }
    if (args.search?.trim()) {
      const q = args.search.trim();
      const tokens = [...new Set(q.split(/[\s,]+/).filter(Boolean))].slice(
        0,
        MAX_BULK_TOKENS,
      );
      // Text arm: every word must match SOME column (AND across words, OR
      // across columns), so word order and which column holds a word do not
      // matter. Digits only → the product id and nothing else.
      const textWhere = searchWhere<Prisma.ProductWhereInput>(
        tokens.join(' '),
        (w) => [
          { titleEn: { contains: w } },
          { titleAr: { contains: w } },
          { titleRu: { contains: w } },
          { slug: { contains: w } },
          { code: { contains: w } },
          { keywords: { contains: w } },
          { badge: { contains: w } },
          { descriptionEn: { contains: w } },
          { descriptionAr: { contains: w } },
          { descriptionRu: { contains: w } },
          { category: { nameEn: { contains: w } } },
          { category: { nameAr: { contains: w } } },
          { product_skus: { some: { skuList: { code: { contains: w } } } } },
        ],
        (id) => {
          const n = intId(id);
          return n === null ? null : { id: n };
        },
      );

      if (tokens.length > 1) {
        // 2+ tokens: a pasted column of product ids / SKU codes is a bulk
        // lookup, a phrase like "Natural Afghan Hair" is a text search — and
        // the two cannot be told apart reliably (codes need not contain a
        // digit), so BOTH arms run and their results are OR-ed. A code list
        // never satisfies the text arm (one product would have to match every
        // distinct code at once), and a phrase never matches a code exactly,
        // so neither pollutes the other. All-digit lists skip the text arm:
        // "12 45" as words would match titles and descriptions everywhere.
        // Each bulk arm is an indexed `IN` (products PK; product_skus.code
        // leads uq_sku_code_scope).
        const ids = tokens.filter((t) => /^\d+$/.test(t)).map(Number);
        const codes = tokens.filter((t) => !/^\d+$/.test(t));
        const or: Prisma.ProductWhereInput[] = [];
        if (ids.length) or.push({ id: { in: ids } });
        if (codes.length) {
          or.push({ code: { in: codes } });
          or.push({
            product_skus: { some: { skuList: { code: { in: codes } } } },
          });
        }
        // The text arm costs ~3 relation joins PER WORD, and MySQL joins at
        // most 61 tables per statement — so only a short phrase may run it. A
        // pasted list of codes never reads as a phrase anyway.
        if (
          codes.length &&
          tokens.length <= MAX_PHRASE_WORDS &&
          textWhere &&
          'AND' in textWhere
        ) {
          or.push({ AND: textWhere.AND });
        }
        where.OR = or;
      } else if (textWhere) {
        Object.assign(where, textWhere);
      }
    }
    if (args.categoryId) where.categoryId = args.categoryId;
    if (args.categoryIds?.length) where.categoryId = { in: args.categoryIds };
    if (args.availability !== undefined) where.availability = args.availability;
    // Combined Status filter: pipeline statuses, plus listed/hidden which are
    // "approved" split by the storefront toggle. Unknown values are ignored.
    // Products Stats: its three states. Active / Idle split the approved
    // products by whether anything ordered them in the last 48h.
    if (args.status === 'busy' || args.status === 'idle') {
      const busy = (await this.productStats.all(false))
        .filter((s) => s.orders48h > 0)
        .map((s) => s.productId);
      where.status = 'accepted_admin';
      const and = Array.isArray(where.AND)
        ? where.AND
        : where.AND
          ? [where.AND]
          : [];
      where.AND = [
        ...and,
        { id: args.status === 'busy' ? { in: busy } : { notIn: busy } },
      ];
    } else if (args.status === 'unapproved') {
      where.status = { not: 'accepted_admin' };
    } else if (args.status === 'listed' || args.status === 'hidden') {
      where.status = 'accepted_admin';
      where.availability = args.status === 'listed';
    } else if (
      args.status &&
      (PRODUCT_STATUSES as readonly string[]).includes(args.status)
    ) {
      where.status = args.status as ProductStatus;
    }
    // Country and stock are properties of the OFFER, not the product, so they
    // filter through the relation rather than through a denormalized column
    // that would then have to be kept true on every SKU write.
    if (args.countryCode) {
      where.offers = {
        some: {
          active: true,
          country: { code: args.countryCode.toUpperCase() },
        },
      };
    }
    // "Show me this merchant's products." A merchant is on a product when he
    // has at least one live wholesale SKU on it — the same definition the
    // Products tab of his profile uses, so the two screens can never disagree
    // about what he stocks.
    //
    // `some` compiles to an EXISTS over idx_sku_merchant (merchant_id, active,
    // product_id): index-only, and it stops at the first matching row rather
    // than counting his whole catalog to answer a yes/no question.
    // Merchant "My Products": ALSO include the Dropshipping products he picked
    // (`merchant_saved_products`). The picked set is read first (PK prefix
    // scan, capped) and OR-ed with his own-SKU rule via an AND-wrapped group so
    // it can never collide with the search arm's `where.OR` above.
    // 127 — an agency's explicit set. A picked merchant INTERSECTS it (never
    // replaces it): a merchant outside the set yields an empty owner list.
    const scopeIds = args.agencyMerchantIds?.map((s) => BigInt(s)) ?? null;
    let ownerIds: bigint[] | null = args.merchantId
      ? [BigInt(args.merchantId)]
      : null;
    if (scopeIds) {
      ownerIds = ownerIds
        ? ownerIds.filter((i) => scopeIds.some((s) => s === i))
        : scopeIds;
    }
    let savedIds: Set<number> | null = null;
    if (ownerIds && (args.savedByMerchantId || scopeIds)) {
      savedIds = await this.savedProductIds(ownerIds);
    }
    if (ownerIds) {
      const own: Prisma.ProductWhereInput = {
        product_skus: {
          some: {
            merchantId: { in: ownerIds },
            active: true,
            deletedAt: null,
          },
        },
      };
      if (savedIds && savedIds.size > 0) {
        const and = Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : [];
        where.AND = [...and, { OR: [own, { id: { in: [...savedIds] } }] }];
      } else {
        where.product_skus = own.product_skus;
      }
    }
    if (args.saleType) {
      // A deliberate OR-free pair of equalities: "wholesale" means "has the
      // wholesale flag", NOT "is wholesale-only" — a Both product belongs in
      // both filters, because it genuinely is both.
      if (args.saleType === 'dropshipping') where.isDropshipping = true;
      if (args.saleType === 'wholesale') where.isWholesale = true;
    }
    // The product-level assignment (`product_traders`), not a per-SKU one —
    // matches what the Basic Info step's Assigned Traders checklist sets.
    if (args.traderIds?.length) {
      where.traders = { some: { traderId: { in: args.traderIds } } };
    }
    if (args.inStock !== undefined) {
      where.offers = {
        ...(where.offers as Prisma.ProductCountryOfferListRelationFilter),
        some: {
          ...((where.offers as { some?: object })?.some ?? {}),
          availableUnits: args.inStock ? { gt: 0 } : { equals: 0 },
        },
      };
    }

    if (args.hasOrders !== undefined) {
      // All time, any status. Staff read the stored flag (139); a merchant or
      // agency (or a picked merchant) is answered from THOSE merchants' orders.
      const ordered: Prisma.ProductWhereInput = {
        product_skus: {
          some: {
            orderItems: {
              some: {
                order: {
                  deletedAt: null,
                  merchantId: { in: ownerIds ?? [] },
                },
              },
            },
          },
        },
      };
      const and = Array.isArray(where.AND)
        ? where.AND
        : where.AND
          ? [where.AND]
          : [];
      where.AND = [
        ...and,
        !ownerIds
          ? { hasOrders: args.hasOrders }
          : args.hasOrders
            ? ordered
            : { NOT: ordered },
      ];
    }

    // A scoped order filter counts live orders, which do not bump the admin
    // count namespace — so that count is keyed on the `reports` version too.
    const countKey =
      args.hasOrders === undefined || !ownerIds
        ? where
        : { where, orders: await this.cache.version('reports') };
    const total = await this.counts.count('products', countKey, () =>
      this.db.product.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    // A sort over order data ranks every matching id first, then loads the page.
    const ranked = AdminCatalogService.ACTIVITY_SORTS.includes(args.sort ?? '')
      ? (await this.rankByActivity(where, args)).slice(skip, skip + take)
      : null;

    const found = await this.db.product.findMany({
      where: ranked ? { id: { in: ranked } } : where,
      orderBy: orderBy(
        AdminCatalogService.PRODUCT_SORTS,
        args.sort,
        args.dir,
        'createdAt',
      ),
      skip: ranked ? 0 : skip,
      take,
      select: {
        id: true,
        slug: true,
        titleEn: true,
        titleAr: true,
        thumbnail: true,
        isDropshipping: true,
        isWholesale: true,
        availability: true,
        perishable: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        createdBy: true,
        category: { select: { nameEn: true } },
        offers: {
          where: { active: true },
          orderBy: { sortOrder: 'asc' },
          select: {
            countryId: true,
            minTraderPrice: true,
            skuCount: true,
            availableUnits: true,
            country: {
              select: {
                code: true,
                nameEn: true,
                flagSvg: true,
                currencyCode: true,
                currencySymbol: true,
              },
            },
          },
        },
        traders: {
          select: { trader: { select: { id: true, name: true, code: true } } },
        },
      },
    });

    const byId = new Map(found.map((p) => [p.id, p]));
    const rows = ranked ? ranked.flatMap((id) => byId.get(id) ?? []) : found;

    const mapped = rows.map((p) => {
      // Cheapest offer across countries. Computed in memory from rows already
      // loaded — a MIN() subquery per product row is the query this shape
      // exists to avoid.
      const priced = p.offers.filter((o) => o.minTraderPrice !== null);
      const cheapest = priced.reduce<(typeof priced)[number] | undefined>(
        (best, o) =>
          !best || o.minTraderPrice!.lessThan(best.minTraderPrice!) ? o : best,
        undefined,
      );
      return {
        id: String(p.id),
        slug: p.slug,
        title: p.titleEn,
        titleAr: p.titleAr ?? undefined,
        thumbnail: p.thumbnail ?? undefined,
        categoryName: p.category?.nameEn ?? undefined,
        isDropshipping: p.isDropshipping,
        isWholesale: p.isWholesale,
        availability: p.availability,
        perishable: p.perishable,
        status: p.status,
        countryCodes: p.offers.map((o) => o.country.code.toUpperCase()),
        markets: p.offers.map((o) => ({
          code: o.country.code.toUpperCase(),
          name: o.country.nameEn,
          flagSvg: o.country.flagSvg || undefined,
        })),
        traders: (p.traders ?? []).map((pt) => ({
          id: pt.trader.id,
          name: pt.trader.name,
          code: pt.trader.code,
        })),
        skuCount: p.offers.reduce((n, o) => n + o.skuCount, 0),
        availableUnits: p.offers.reduce((n, o) => n + o.availableUnits, 0),
        fromPrice: cheapest?.minTraderPrice?.toFixed(2),
        currencyCode: cheapest?.country.currencyCode,
        currencySymbol:
          cheapest?.country.currencySymbol ?? cheapest?.country.currencyCode,
        // Filled below from the wholesale SKU rows (Services side).
        servicesUnits: 0,
        servicesPrice: undefined as string | undefined,
        servicesCurrencySymbol: undefined as string | undefined,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        createdById: p.createdBy === null ? undefined : String(p.createdBy),
        createdByLabel: undefined as string | undefined,
        source: savedIds
          ? savedIds.has(p.id)
            ? 'marketplace'
            : 'services'
          : (undefined as string | undefined),
      };
    });

    // Services ("wholesale") fallback for the Price column (035): a product
    // with no drop-shipping price shows the merchant's lowest configured
    // selling price instead. Bounded to this page — one indexed `IN` over the
    // ≤ perPage rows that actually need it, never a per-row lookup. A wholesale
    // product still missing a price is left NULL; the UI renders "(-)".
    const needsFallback = mapped.filter((r) => !r.fromPrice && r.isWholesale);
    if (needsFallback.length) {
      const sellPrices = await this.db.productSellPrice.findMany({
        where: {
          productId: { in: needsFallback.map((r) => Number(r.id)) },
          sellPrice: { not: null },
          active: true,
          deletedAt: null,
        },
        select: {
          productId: true,
          sellPrice: true,
          country: { select: { currencyCode: true, currencySymbol: true } },
        },
      });
      const best = new Map<
        number,
        { price: Prisma.Decimal; currency: string; symbol: string }
      >();
      for (const sp of sellPrices) {
        const current = best.get(sp.productId);
        if (!current || sp.sellPrice!.lessThan(current.price)) {
          best.set(sp.productId, {
            price: sp.sellPrice!,
            currency: sp.country.currencyCode,
            symbol: sp.country.currencySymbol ?? sp.country.currencyCode,
          });
        }
      }
      for (const r of needsFallback) {
        const hit = best.get(Number(r.id));
        if (hit) {
          r.fromPrice = hit.price.toFixed(2);
          r.currencyCode = hit.currency;
          r.currencySymbol = hit.symbol;
        }
      }
    }

    // Services (wholesale) stock + price for the Stock / Price columns. The
    // offer rollups above are DROP-SHIPPING ONLY by design (see
    // `syncOfferRollups`), so Services numbers cannot come from them — read
    // straight off the wholesale SKU rows instead: ONE grouped query bounded to
    // this page's ids (idx on product_id), never a lookup per row.
    //
    // Scope: when a merchant is pinned (a merchant caller always is — see
    // `adminProducts` — or staff filtering by merchant) only HIS rows count. An
    // unscoped staff view sums every merchant's, which is the staff truth.
    // Rule (owner): drop-shipping numbers win when they exist; Services fill in
    // only when there are none. Services STOCK = sum of all its SKUs; Services
    // PRICE = the FIRST SKU's (lowest id) — not the cheapest. Two bounded
    // queries on this page's ids: a grouped SUM + MIN(id), then those first
    // SKUs by primary key.
    const pageIds = mapped.map((r) => Number(r.id));
    const svcGroups = pageIds.length
      ? await this.db.productSku.groupBy({
          by: ['productId'],
          where: {
            productId: { in: pageIds },
            saleType: 'wholesale',
            active: true,
            deletedAt: null,
            ...(args.merchantId ? { merchantId: BigInt(args.merchantId) } : {}),
          },
          _sum: { stock: true },
          _min: { id: true },
        })
      : [];
    if (svcGroups.length) {
      const firsts = await this.db.productSku.findMany({
        where: { id: { in: svcGroups.map((g) => g._min.id!) } },
        select: { id: true, traderPrice: true, countryId: true },
      });
      const firstById = new Map(firsts.map((f) => [f.id, f]));
      const src = new Map(rows.map((p) => [p.id, p]));
      for (const g of svcGroups) {
        const r = mapped.find((m) => Number(m.id) === g.productId);
        if (!r) continue;
        r.servicesUnits = g._sum.stock ?? 0;
        const first = firstById.get(g._min.id!);
        const offer = src
          .get(g.productId)
          ?.offers.find((o) => o.countryId === first?.countryId);
        if (first?.traderPrice && offer) {
          r.servicesPrice = first.traderPrice.toFixed(2);
          r.servicesCurrencySymbol =
            offer.country.currencySymbol ?? offer.country.currencyCode;
        }
      }
    }

    return { rows: mapped, pageInfo: info };
  }

  /**
   * Every SKU (active or not, not deleted) for a page of products, grouped by product id — for the Products
   * export, which shows the FIRST SKU on the product row and every SKU on the
   * "SKUs" sheet.
   *
   * A bounded follow-up on the ≤ perPage ids just fetched (one indexed `IN` on
   * `product_skus.productId`), never a per-row query and never joined onto the
   * hot list query. Per product the order is: drop-shipping before Services
   * (drop-shipping numbers win when both exist, same rule as the list's
   * Stock/Price), then lowest id — so "first SKU" is stable and matches the
   * Services price rule. `merchantId` scopes to that merchant's own wholesale
   * rows, exactly like the list's `merchantId` filter, so a merchant's export
   * never carries another merchant's stock.
   */
  async skusForProducts(
    productIds: number[],
    merchantId?: string,
  ): Promise<Map<number, ExportSkuRow[]>> {
    const out = new Map<number, ExportSkuRow[]>();
    if (productIds.length === 0) return out;
    const rows = await this.db.productSku.findMany({
      where: {
        productId: { in: productIds },
        deletedAt: null,
        ...(merchantId
          ? { saleType: 'wholesale' as const, merchantId: BigInt(merchantId) }
          : {}),
      },
      orderBy: { id: 'asc' },
      select: {
        productId: true,
        skuList: { select: { code: true } },
        stock: true,
        traderPrice: true,
        saleType: true,
        country: { select: { nameEn: true, currencyCode: true } },
      },
    });
    for (const r of rows) {
      const list = out.get(r.productId) ?? [];
      list.push({
        code: r.skuList.code,
        stock: r.stock,
        price: r.traderPrice?.toFixed(2),
        currencyCode: r.country.currencyCode,
        countryName: r.country.nameEn,
        supplyModel:
          r.saleType === 'dropshipping' ? 'Drop-shipping' : 'Wholesale',
      });
      out.set(r.productId, list);
    }
    // Stable partition: drop-shipping rows first, id order kept inside each.
    for (const [id, list] of out) {
      out.set(id, [
        ...list.filter((s) => s.supplyModel === 'Drop-shipping'),
        ...list.filter((s) => s.supplyModel !== 'Drop-shipping'),
      ]);
    }
    return out;
  }

  /**
   * Full records for the Shopify export, in the order of `productIds`. Cold
   * path, no cache. `merchantId` narrows the SKUs like `skusForProducts`.
   *
   * `filters` are the list filters that also describe a SKU. The product query
   * only picks products (a Both product is rightly in "drop-shipping"), so
   * without them here the file carries the SKUs the filter excluded.
   */
  async shopifyProducts(
    productIds: number[],
    merchantId?: string,
    filters: Pick<AdminProductsArgs, 'saleType' | 'countryCode' | 'inStock'> = {},
  ): Promise<ShopifyProduct[]> {
    const { saleType, countryCode, inStock } = filters;
    if (productIds.length === 0) return [];
    const rows = await this.db.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        slug: true,
        titleEn: true,
        titleAr: true,
        descriptionEn: true,
        descriptionAr: true,
        keywords: true,
        price: true,
        compareAtPrice: true,
        thumbnail: true,
        images: true,
        status: true,
        availability: true,
        category: { select: { nameEn: true } },
        offers: { where: { active: true }, select: { countryId: true } },
        product_skus: {
          where: {
            deletedAt: null,
            active: true,
            ...(merchantId
              ? {
                  saleType: 'wholesale' as const,
                  merchantId: BigInt(merchantId),
                }
              : {}),
            // After the merchant pin: merchant + drop-shipping matches nothing
            // rather than widening what a merchant can read.
            ...(saleType === 'dropshipping' || saleType === 'wholesale'
              ? { saleType: saleType as 'dropshipping' | 'wholesale' }
              : {}),
            ...(countryCode
              ? { country: { code: countryCode.toUpperCase() } }
              : {}),
            ...(inStock === undefined
              ? {}
              : { stock: inStock ? { gt: 0 } : { equals: 0 } }),
          },
          // Enum order puts drop-shipping first, so it wins a duplicate variant.
          orderBy: [{ saleType: 'asc' }, { id: 'asc' }],
          select: {
            countryId: true,
            varietyKey: true,
            stock: true,
            traderPrice: true,
            skuList: { select: { code: true } },
            country: { select: { nameEn: true, currencyCode: true } },
          },
        },
      },
    });
    const byId = new Map(rows.map((p) => [p.id, p]));
    return productIds.flatMap((id) => {
      const p = byId.get(id);
      if (!p) return [];
      // A country switched off on the product keeps its SKU rows.
      const live = new Set(p.offers.map((o) => o.countryId));
      return [
        {
          handle: p.slug,
          title: p.titleEn || p.titleAr,
          body: p.descriptionEn || p.descriptionAr || '',
          type: p.category?.nameEn ?? '',
          tags: p.keywords ?? '',
          published: p.status === 'accepted_admin' && p.availability,
          compareAtPrice: p.compareAtPrice?.toFixed(2) ?? '',
          images: parseImages(p.images, p.thumbnail).map(shopifyImageUrl),
          variants: p.product_skus.filter((s) => live.has(s.countryId)).map((s) => ({
            sku: s.skuList.code,
            options: parseVarietyKey(s.varietyKey),
            country: s.country.nameEn,
            currency: s.country.currencyCode,
            price: (s.traderPrice ?? p.price)?.toFixed(2) ?? '',
            stock: s.stock,
          })),
        },
      ];
    });
  }

  // ── Countries & exchange rates ─────────────────────────────────────────────

  private static readonly COUNTRY_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.CountryOrderByWithRelationInput
  > = {
    sortOrder: (dir) => ({ sortOrder: dir }),
    name: (dir) => ({ nameEn: dir }),
    code: (dir) => ({ code: dir }),
    currency: (dir) => ({ currencyCode: dir }),
    rate: (dir) => ({ exchangeRate: dir }),
    // usdPerUnit is 1/rate, so it is exactly the reverse ordering of `rate`.
    // Sorting by the derived value means flipping the direction, never
    // computing the inverse for every row just to order by it.
    usdPerUnit: (dir) => ({ exchangeRate: dir === 'asc' ? 'desc' : 'asc' }),
    products: (dir) => ({ productsCount: dir }),
    active: (dir) => ({ active: dir }),
    lanesIn: (dir) => ({ lanesTo: { _count: dir } }),
  };

  /**
   * Serves BOTH "All Countries" and "Exchange Rate" — same rows, different
   * columns. Two resolvers returning two shapes of the same six records would
   * be two things to keep in agreement for no gain.
   *
   * `countries` has no `created_at`, so the date filter does not apply here and
   * the UI hides the date control for this page.
   */
  /**
   * Cache policy — TTL 24h, `admincount` namespace. Countries change on the
   * order of months; this list was re-queried on every visit to the screen.
   * No date window: the table has no `created_at` (see above).
   */
  async countries(args: AdminCountriesArgs): Promise<AdminCountryPageModel> {
    return this.reads.read('countries.list', args, [], () =>
      this.loadCountries(args),
    );
  }

  private async loadCountries(
    args: AdminCountriesArgs,
  ): Promise<AdminCountryPageModel> {
    // Archived rows are excluded from every admin LIST. They are not gone —
    // the Archive section is where they live, and restoring one puts it back
    // here. A list that mixed them in would make "why is this country still
    // showing" the first support question after any delete.
    const where: Prisma.CountryWhereInput = { deletedAt: null };
    const picked = numericIds(args.ids);
    if (picked) where.id = { in: picked };
    Object.assign(
      where,
      searchWhere<Prisma.CountryWhereInput>(
        args.search,
        (q) => [
          { nameEn: { contains: q } },
          { nameAr: { contains: q } },
          { code: { contains: q } },
          { currencyCode: { contains: q } },
        ],
        (id) => {
          const n = intId(id);
          return n === null ? null : { id: n };
        },
      ),
    );
    if (args.active !== undefined) where.active = args.active;

    const total = await this.counts.count('countries', where, () =>
      this.db.country.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.country.findMany({
      where,
      orderBy: orderBy(
        AdminCatalogService.COUNTRY_SORTS,
        args.sort,
        args.dir,
        'sortOrder',
      ),
      skip,
      take,
      select: {
        id: true,
        code: true,
        nameEn: true,
        nameAr: true,
        flagSvg: true,
        image: true,
        sortOrder: true,
        currencyCode: true,
        currencySymbol: true,
        exchangeRate: true,
        rateUpdatedAt: true,
        active: true,
        productsCount: true,
        fees: {
          select: { deliveryFee: true, rtoFee: true, callcenterFee: true },
        },
        _count: { select: { lanesTo: true } },
      },
    });

    // Cities per country are a plain grouped count; areas hang off cities, so
    // they need one grouped join for the whole page (never one query per row).
    const ids = rows.map((c) => c.id);
    const [cityCounts, areaCounts] = ids.length
      ? await Promise.all([
          this.db.city.groupBy({
            by: ['countryId'],
            where: { countryId: { in: ids }, deletedAt: null },
            _count: { _all: true },
          }),
          this.db.$queryRaw<Array<{ country_id: number; n: bigint }>>(
            Prisma.sql`SELECT c.country_id AS country_id, COUNT(*) AS n
                        FROM areas a JOIN cities c ON c.id = a.city_id
                        WHERE c.country_id IN (${Prisma.join(ids)})
                          AND a.deleted_at IS NULL AND c.deleted_at IS NULL
                        GROUP BY c.country_id`,
          ),
        ])
      : [[], []];
    const citiesBy = new Map(
      cityCounts.map((r) => [r.countryId, r._count._all]),
    );
    const areasBy = new Map(
      areaCounts.map((r) => [Number(r.country_id), Number(r.n)]),
    );

    return {
      rows: rows.map((c) => ({
        id: String(c.id),
        code: c.code.toUpperCase(),
        name: c.nameEn,
        nameAr: c.nameAr || undefined,
        flagSvg: c.flagSvg || undefined,
        image: c.image || undefined,
        sortOrder: c.sortOrder,
        currencyCode: c.currencyCode,
        currencySymbol: c.currencySymbol ?? undefined,
        exchangeRate: c.exchangeRate.toFixed(6),
        rateUpdatedAt: c.rateUpdatedAt?.toISOString(),
        // Inverted here, not in the client: two screens dividing by a rate is
        // two chances to divide by zero. A zero rate is bad data, and the
        // honest render of bad data is "—", not Infinity.
        usdPerUnit: c.exchangeRate.isZero()
          ? '—'
          : new Prisma.Decimal(1).dividedBy(c.exchangeRate).toFixed(6),
        active: c.active,
        productsCount: c.productsCount,
        inboundLanes: c._count.lanesTo,
        citiesCount: citiesBy.get(c.id) ?? 0,
        areasCount: areasBy.get(c.id) ?? 0,
        fulfillmentFee: c.fees
          ? c.fees.deliveryFee.plus(c.fees.callcenterFee).toFixed(2)
          : undefined,
        deliveryFee: c.fees ? c.fees.deliveryFee.toFixed(2) : undefined,
        rtoFee: c.fees ? c.fees.rtoFee.toFixed(2) : undefined,
        callcenterFee: c.fees ? c.fees.callcenterFee.toFixed(2) : undefined,
      })),
      pageInfo: info,
    };
  }

  // ── Cities / Areas ─────────────────────────────────────────────────────────

  private static readonly CITY_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.CityOrderByWithRelationInput
  > = {
    sortOrder: (dir) => ({ sortOrder: dir }),
    name: (dir) => ({ nameEn: dir }),
    country: (dir) => ({ country: { nameEn: dir } }),
    active: (dir) => ({ active: dir }),
  };

  private static readonly AREA_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.AreaOrderByWithRelationInput
  > = {
    sortOrder: (dir) => ({ sortOrder: dir }),
    name: (dir) => ({ nameEn: dir }),
    city: (dir) => ({ city: { nameEn: dir } }),
    active: (dir) => ({ active: dir }),
  };

  /**
   * Cache policy — the admin read namespace (bumped by every catalog write),
   * keyed by the full filter. Cities change a few times a year.
   */
  async cities(args: AdminCitiesArgs): Promise<AdminCityPageModel> {
    return this.reads.read('cities.list', args, [], () =>
      this.loadCities(args),
    );
  }

  private async loadCities(args: AdminCitiesArgs): Promise<AdminCityPageModel> {
    const where: Prisma.CityWhereInput = {
      deletedAt: null,
      country: { deletedAt: null },
    };
    const picked = numericIds(args.ids);
    if (picked) where.id = { in: picked.map(BigInt) };
    if (args.countryId) where.countryId = args.countryId;
    if (args.active !== undefined) where.active = args.active;
    Object.assign(
      where,
      searchWhere<Prisma.CityWhereInput>(
        args.search,
        (q) => [{ nameEn: { contains: q } }, { nameAr: { contains: q } }],
        (id) => ({ id }),
      ),
    );

    const total = await this.counts.count('cities', where, () =>
      this.db.city.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.city.findMany({
      where,
      orderBy: orderBy(
        AdminCatalogService.CITY_SORTS,
        args.sort,
        args.dir,
        'sortOrder',
      ),
      skip,
      take,
      select: {
        id: true,
        nameEn: true,
        nameAr: true,
        countryId: true,
        active: true,
        sortOrder: true,
        country: { select: { nameEn: true, code: true, flagSvg: true } },
      },
    });

    const ids = rows.map((r) => r.id);
    const areaCounts = ids.length
      ? await this.db.area.groupBy({
          by: ['cityId'],
          where: { cityId: { in: ids }, deletedAt: null },
          _count: { _all: true },
        })
      : [];
    const areasBy = new Map(areaCounts.map((r) => [r.cityId, r._count._all]));

    return {
      rows: rows.map((r) => ({
        id: String(r.id),
        nameEn: r.nameEn,
        nameAr: r.nameAr,
        countryId: r.countryId,
        countryName: r.country.nameEn,
        countryCode: r.country.code.toUpperCase(),
        flagSvg: r.country.flagSvg || undefined,
        active: r.active,
        sortOrder: r.sortOrder,
        areasCount: areasBy.get(r.id) ?? 0,
      })),
      pageInfo: info,
    };
  }

  async areas(args: AdminAreasArgs): Promise<AdminAreaPageModel> {
    return this.reads.read('areas.list', args, [], () => this.loadAreas(args));
  }

  private async loadAreas(args: AdminAreasArgs): Promise<AdminAreaPageModel> {
    const where: Prisma.AreaWhereInput = {
      deletedAt: null,
      city: { deletedAt: null },
    };
    const picked = numericIds(args.ids);
    if (picked) where.id = { in: picked.map(BigInt) };
    if (args.cityId) where.cityId = BigInt(args.cityId);
    if (args.countryId)
      where.city = { deletedAt: null, countryId: args.countryId };
    if (args.active !== undefined) where.active = args.active;
    Object.assign(
      where,
      searchWhere<Prisma.AreaWhereInput>(
        args.search,
        (q) => [{ nameEn: { contains: q } }, { nameAr: { contains: q } }],
        (id) => ({ id }),
      ),
    );

    const total = await this.counts.count('areas', where, () =>
      this.db.area.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.area.findMany({
      where,
      orderBy: orderBy(
        AdminCatalogService.AREA_SORTS,
        args.sort,
        args.dir,
        'sortOrder',
      ),
      skip,
      take,
      select: {
        id: true,
        nameEn: true,
        nameAr: true,
        cityId: true,
        active: true,
        sortOrder: true,
        city: {
          select: {
            nameEn: true,
            countryId: true,
            country: { select: { nameEn: true } },
          },
        },
      },
    });

    return {
      rows: rows.map((r) => ({
        id: String(r.id),
        nameEn: r.nameEn,
        nameAr: r.nameAr,
        cityId: String(r.cityId),
        cityName: r.city.nameEn,
        countryId: r.city.countryId,
        countryName: r.city.country.nameEn,
        active: r.active,
        sortOrder: r.sortOrder,
      })),
      pageInfo: info,
    };
  }

  /**
   * ONE country, in the full shape `AdminCountryDetailModel` declares — for
   * the three edit screens that moved off a single combined dialog onto their
   * own routes/forms (identity, currency, fees). Each screen reads only the
   * slice it needs and writes back through its own mutation; see
   * `CountryInput`'s docblock for why the write side is split this way.
   */
  async country(id: number): Promise<AdminCountryDetailModel> {
    return this.reads.read('countries.one', { id }, [], () =>
      this.loadCountry(id),
    );
  }

  private async loadCountry(id: number): Promise<AdminCountryDetailModel> {
    const row = await this.db.country.findFirst({
      // Soft-deleted countries are gone from every admin surface; editing one
      // through a stale bookmark would write fields onto a row the Archive
      // screen owns.
      where: { id, deletedAt: null },
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        nameRu: true,
        code: true,
        flagSvg: true,
        image: true,
        active: true,
        sortOrder: true,
        currencyCode: true,
        currencySymbol: true,
        exchangeRate: true,
        fees: {
          select: {
            deliveryFee: true,
            rtoFee: true,
            callcenterFee: true,
          },
        },
      },
    });
    if (!row) throw AppException.notFound('That country does not exist.');

    return {
      id: String(row.id),
      nameAr: row.nameAr,
      nameEn: row.nameEn,
      nameRu: row.nameRu,
      code: row.code.toUpperCase(),
      flagSvg: row.flagSvg || undefined,
      image: row.image ?? undefined,
      active: row.active,
      sortOrder: row.sortOrder,
      currencyCode: row.currencyCode,
      currencySymbol: row.currencySymbol ?? undefined,
      exchangeRate: row.exchangeRate.toFixed(6),
      deliveryFee: row.fees?.deliveryFee.toFixed(2),
      rtoFee: row.fees?.rtoFee.toFixed(2),
      callcenterFee: row.fees?.callcenterFee.toFixed(2),
    };
  }

  // ── Traders / Sellers ─────────────────────────────────────────────────────

  private static readonly TRADER_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.TraderOrderByWithRelationInput
  > = {
    name: (dir) => ({ name: dir }),
    code: (dir) => ({ code: dir }),
    active: (dir) => ({ active: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  /**
   * Cache policy — TTL 24h, `admincount` namespace. Traders are reference data;
   * any catalog write (which bumps `admincount`) immediately invalidates this.
   */
  async traders(args: AdminTradersArgs): Promise<AdminTraderPageModel> {
    return this.reads.read('traders.list', args, [], () =>
      this.loadTraders(args),
    );
  }

  private async loadTraders(
    args: AdminTradersArgs,
  ): Promise<AdminTraderPageModel> {
    const where: Prisma.TraderWhereInput = {
      deletedAt: null,
      ...(args.active !== undefined ? { active: args.active } : {}),
      ...(args.search?.trim()
        ? {
            OR: [
              { name: { contains: args.search.trim() } },
              { code: { contains: args.search.trim() } },
            ],
          }
        : {}),
    };

    const total = await this.counts.count('traders', where, () =>
      this.db.trader.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.trader.findMany({
      where,
      orderBy: orderBy(
        AdminCatalogService.TRADER_SORTS,
        args.sort,
        args.dir,
        'name',
      ),
      skip,
      take,
    });

    return {
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        active: r.active,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      pageInfo: info,
    };
  }

  // ── Shipping lanes ─────────────────────────────────────────────────────────

  /**
   * Grouped BY DESTINATION, paginated over destinations.
   *
   * "What can reach KSA" is both the admin's question and the SKU form's
   * dropdown, so the API answers it directly. A flat from→to list would push
   * the grouping into the UI, and the export would then disagree with the
   * screen — the two would be assembling the same answer twice.
   *
   * Lane count is bounded by countries², and countries is a handful. The whole
   * table is read and grouped in memory; the pagination is over the grouped
   * result so the page numbers mean "countries", which is what is listed.
   */
  /** Cache policy — TTL 24h, `admincount` namespace. See `countries`. */
  async lanes(args: AdminLanesArgs): Promise<AdminLanePageModel> {
    return this.reads.read('lanes.list', args, [], () => this.loadLanes(args));
  }

  private async loadLanes(args: AdminLanesArgs): Promise<AdminLanePageModel> {
    // Archived rows are excluded from every admin LIST. They are not gone —
    // the Archive section is where they live, and restoring one puts it back
    // here. A list that mixed them in would make "why is this country still
    // showing" the first support question after any delete.
    const where: Prisma.CountryWhereInput = { deletedAt: null };
    Object.assign(
      where,
      searchWhere<Prisma.CountryWhereInput>(
        args.search,
        (q) => [{ nameEn: { contains: q } }, { code: { contains: q } }],
        (id) => {
          const n = intId(id);
          return n === null ? null : { id: n };
        },
      ),
    );
    if (args.toCountryCode) where.code = args.toCountryCode.toUpperCase();

    const total = await this.counts.count('countries', where, () =>
      this.db.country.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const countries = await this.db.country.findMany({
      where,
      // Reuses the country whitelist: the lane list IS a country list, and
      // `origins` maps to the inbound-lane count, so "sort by origins" is
      // `lanesTo._count` — ordered in SQL, before the LIMIT, not after it.
      orderBy: orderBy<Prisma.CountryOrderByWithRelationInput>(
        {
          ...AdminCatalogService.COUNTRY_SORTS,
          destination: (dir) => ({ nameEn: dir }),
          origins: (dir) => ({ lanesTo: { _count: dir } }),
        },
        args.sort,
        args.dir,
        'sortOrder',
      ),
      skip,
      take,
      select: {
        id: true,
        code: true,
        nameEn: true,
        flagSvg: true,
        lanesTo: {
          where: args.active === undefined ? {} : { active: args.active },
          orderBy: { fromCountryId: 'asc' },
          select: {
            id: true,
            active: true,
            fromCountryId: true,
            dispatchMinDays: true,
            dispatchMaxDays: true,
            deliveryMinDays: true,
            deliveryMaxDays: true,
            fromCountry: {
              select: { id: true, code: true, nameEn: true, flagSvg: true },
            },
            // Blast radius: how much live stock is pinned to this exact lane.
            // This is what makes "can I delete it" answerable from the list.
            _count: { select: { skus: true } },
          },
        },
      },
    });

    const rows: AdminLaneRowModel[] = countries.map((c) => {
      const origins = c.lanesTo.map((l) => ({
        id: String(l.id),
        fromCountryId: l.fromCountryId,
        code: l.fromCountry.code.toUpperCase(),
        name: l.fromCountry.nameEn,
        flagSvg: l.fromCountry.flagSvg || undefined,
        dispatchDays: range(l.dispatchMinDays, l.dispatchMaxDays),
        deliveryDays: range(l.deliveryMinDays, l.deliveryMaxDays),
        dispatchMinDays: l.dispatchMinDays,
        dispatchMaxDays: l.dispatchMaxDays,
        deliveryMinDays: l.deliveryMinDays,
        deliveryMaxDays: l.deliveryMaxDays,
        active: l.active,
        domestic: l.fromCountryId === c.id,
        skuCount: l._count.skus,
      }));
      return {
        countryId: String(c.id),
        countryCode: c.code.toUpperCase(),
        countryName: c.nameEn,
        flagSvg: c.flagSvg || undefined,
        // Domestic first, then alphabetical: the in-country lane is the one an
        // admin looks for, and it should not move as origins are added.
        origins: origins.sort((a, b) =>
          a.domestic === b.domestic
            ? a.name.localeCompare(b.name)
            : a.domestic
              ? -1
              : 1,
        ),
        originCount: origins.length,
        // Two live gaps surfaced as columns rather than left to be discovered
        // as a product page rendering "0–1 / 1–3" defaults for a route nobody
        // ever configured.
        unreachable: origins.length === 0,
        domesticMissing: !origins.some((o) => o.domestic),
      };
    });

    return { rows, pageInfo: info };
  }

  /**
   * The SKU form's lane dropdown: every ACTIVE lane that reaches one country.
   *
   * This is the UX half of the composite FK added in migration 007 — the
   * database already refuses a lane whose destination is wrong, and this makes
   * the impossible options un-offerable rather than merely rejected.
   */
  async lanesInto(countryId: number): Promise<AdminLaneRowModel['origins']> {
    // Fires on every open of the SKU form. Shipping lanes are configuration
    // that changes when a logistics contract changes — monthly at the fastest.
    return this.reads.read('lanes.into', { countryId }, [], () =>
      this.loadLanesInto(countryId),
    );
  }

  private async loadLanesInto(
    countryId: number,
  ): Promise<AdminLaneRowModel['origins']> {
    const lanes = await this.db.shippingLane.findMany({
      where: { toCountryId: countryId, active: true, deletedAt: null },
      orderBy: { fromCountryId: 'asc' },
      select: {
        id: true,
        active: true,
        fromCountryId: true,
        dispatchMinDays: true,
        dispatchMaxDays: true,
        deliveryMinDays: true,
        deliveryMaxDays: true,
        fromCountry: { select: { code: true, nameEn: true, flagSvg: true } },
        _count: { select: { skus: true } },
      },
    });
    return lanes.map((l) => ({
      id: String(l.id),
      fromCountryId: l.fromCountryId,
      code: l.fromCountry.code.toUpperCase(),
      name: l.fromCountry.nameEn,
      flagSvg: l.fromCountry.flagSvg || undefined,
      dispatchDays: range(l.dispatchMinDays, l.dispatchMaxDays),
      deliveryDays: range(l.deliveryMinDays, l.deliveryMaxDays),
      dispatchMinDays: l.dispatchMinDays,
      dispatchMaxDays: l.dispatchMaxDays,
      deliveryMinDays: l.deliveryMinDays,
      deliveryMaxDays: l.deliveryMaxDays,
      active: l.active,
      domestic: l.fromCountryId === countryId,
      skuCount: l._count.skus,
    }));
  }

  // ── Services Requests ──────────────────────────────────────────────────────

  private static readonly SR_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.ServiceRequestOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    id: (dir) => ({ id: dir }),
    name: (dir) => ({ name: dir }),
    status: (dir) => ({ status: dir }),
  };

  /**
   * Parse `AdminListArgs.ids` (checked-rows export) into BigInt — `numericIds`
   * only yields `number`, and `service_requests.id` is BIGINT UNSIGNED.
   */
  private static srIds(ids?: readonly string[]): bigint[] | undefined {
    const nums = numericIds(ids);
    return nums?.map((n) => BigInt(n));
  }

  /**
   * Cache policy — `admin:v{admincount}:read:service-requests.list:{hash}`,
   * TTL 24h, orphaned by the `admincount` bump that `updateServiceRequest`
   * and every archive/restore already perform. No viewer-dependent shape (the
   * screen is one grant, `service-requests.view`, admin-only), so `[]` caps.
   *
   * The resolved date window goes in the key, not the preset name — a "today"
   * view must not serve yesterday's rows after midnight.
   */
  async serviceRequests(
    args: AdminServiceRequestsArgs,
  ): Promise<AdminServiceRequestPageModel> {
    return this.reads.read(
      'service-requests.list',
      {
        args,
        window: resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo),
      },
      [],
      () => this.loadServiceRequests(args),
    );
  }

  private async loadServiceRequests(
    args: AdminServiceRequestsArgs,
  ): Promise<AdminServiceRequestPageModel> {
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);

    // Archived leads live in the Archive section, never in this list.
    const where: Prisma.ServiceRequestWhereInput = { deletedAt: null };

    const picked = AdminCatalogService.srIds(args.ids);
    if (picked) where.id = { in: picked };

    if (!picked && (w.gte || w.lt)) {
      where.createdAt = {
        ...(w.gte && { gte: w.gte }),
        ...(w.lt && { lt: w.lt }),
      };
    }

    if (args.status) {
      where.status = args.status as Prisma.ServiceRequestWhereInput['status'];
    }

    // Two booleans, not an enum. `full` = both ticked.
    if (args.service === 'logistics') where.wantsLogistics = true;
    else if (args.service === 'callcenter') where.wantsCallcenter = true;
    else if (args.service === 'full') {
      where.wantsLogistics = true;
      where.wantsCallcenter = true;
    }

    if (args.countryCode) {
      // Uppercased to match the rest of this service (`countries.code` is
      // written uppercase by AdminCrudService); the collation is `_ci` anyway.
      where.country = { code: args.countryCode.toUpperCase() };
    }

    if (args.hasAccount !== undefined) {
      where.userId = args.hasAccount ? { not: null } : null;
    }

    Object.assign(
      where,
      searchWhere<Prisma.ServiceRequestWhereInput>(
        args.search,
        (q) => [
          { name: { contains: q } },
          { phone: { contains: q } },
          { email: { contains: q } },
        ],
        (id) => ({ id }),
      ),
    );

    const total = await this.counts.count('service-requests', where, () =>
      this.db.serviceRequest.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.serviceRequest.findMany({
      where,
      orderBy: orderBy(
        AdminCatalogService.SR_SORTS,
        args.sort,
        args.dir,
        'createdAt',
      ),
      skip,
      take,
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        wantsLogistics: true,
        wantsCallcenter: true,
        note: true,
        status: true,
        source: true,
        locale: true,
        createdAt: true,
        updatedAt: true,
        productId: true,
        countryId: true,
        userId: true,
        // Same catalog database since the clone, so these resolve in the one
        // query — no batched cross-client loader needed (contrast the users
        // soft-ref elsewhere, which really is a second pool).
        product: { select: { slug: true, titleEn: true } },
        country: { select: { code: true, nameEn: true } },
        users: {
          select: { first_name: true, last_name: true, username: true },
        },
      },
    });

    return {
      rows: rows.map((r) => ({
        id: String(r.id),
        name: r.name,
        phone: r.phone,
        email: r.email ?? undefined,
        wantsLogistics: r.wantsLogistics,
        wantsCallcenter: r.wantsCallcenter,
        note: r.note ?? undefined,
        status: r.status,
        source: r.source,
        locale: r.locale,
        productId: r.productId != null ? String(r.productId) : undefined,
        productTitle: r.product?.titleEn ?? undefined,
        productSlug: r.product?.slug ?? undefined,
        countryCode: r.country?.code?.toUpperCase() ?? undefined,
        countryName: r.country?.nameEn ?? undefined,
        userId: r.userId != null ? String(r.userId) : undefined,
        userLabel: r.users
          ? [r.users.first_name, r.users.last_name]
              .filter(Boolean)
              .join(' ')
              .trim() || r.users.username
          : undefined,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      pageInfo: info,
    };
  }
}
