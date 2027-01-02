import { Injectable } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { numericIds, orderBy, paginate } from '../admin/admin.util';
import { liveRates } from '../common/db/live-rates';
import { AppException } from '../common/errors/app.exception';
import { merchantRef } from '../common/merchant-ref';
import { intId, searchWhere } from '../common/search-query';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, PurchaseSkuKind } from '../prisma/catalog/generated';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { PurchaseContacts } from './purchase-contacts';
import { maskCost, maskOwner, type PurchaseCaps } from './purchases.access';
import { PURCHASE_TTL, PurchasesCache } from './purchases.cache';
import { purchaseWindow } from './purchases.time';
import type {
  PurchaseProductsArgs,
  SavePurchasePricingInput,
} from './purchases.inputs';
import type {
  PurchaseOfferModel,
  PurchasePriceModel,
  PurchaseProductPageModel,
  PurchaseSkuChoiceModel,
  PurchaseSupplierProductModel,
} from './purchases.models';

/** Products an order may use: approved by an admin and not archived. */
export const APPROVED = { status: 'accepted_admin', deletedAt: null } as const;
const MAX_SUPPLIER_PRODUCTS = 200;
const MAX_OFFERS = 200;

/** `{"Colour":"Red","Size":"XL"}` -> `Red / XL`. */
export function variantText(json: string | null): string | null {
  if (!json) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') return null;
    const parts = Object.values(parsed).filter(
      (v): v is string => typeof v === 'string' && v.trim() !== '',
    );
    return parts.length
      ? parts
          .map((p) => p.trim())
          .join(' / ')
          .slice(0, 190)
      : null;
  } catch {
    return null;
  }
}

/**
 * What the products table shows of one product's prices (newest first). Selling
 * and buying may be saved apart, so a side the shown row lacks is taken from
 * the next row that has it, and that row is not counted as one more. Quantity
 * offers stay in the pricing pop-up. `supplierId` puts that supplier's own price
 * first and leaves the other suppliers out.
 */
export function shownPrice(
  all: readonly PurchasePriceModel[],
  supplierId: number | null = null,
): {
  price: PurchasePriceModel | null;
  count: number;
} {
  const prices = all.filter(
    (p) =>
      p.minQty === 1 &&
      (supplierId === null ||
        p.supplierId === null ||
        p.supplierId === supplierId),
  );
  const first = (
    has: (p: PurchasePriceModel) => boolean,
  ): PurchasePriceModel | undefined =>
    prices.find((p) => p.supplierId === supplierId && has(p)) ??
    prices.find(has);
  const row = first(() => true);
  if (!row) return { price: null, count: 0 };
  const buying = row.buying ? row : first((p) => p.buying !== null);
  const selling = row.selling ? row : first((p) => p.selling !== null);
  const used = new Set([row, buying ?? row, selling ?? row]);
  return {
    price: {
      ...row,
      buying: buying?.buying ?? null,
      buyingCurrency: (buying ?? row).buyingCurrency,
      selling: selling?.selling ?? null,
      sellingCurrency: (selling ?? row).sellingCurrency,
    },
    count: prices.length - used.size + 1,
  };
}

/** Most ordered first. Equal ones keep the order they came in. */
export const byOrders = (
  ids: readonly number[],
  orders: Record<number, number>,
): number[] => [...ids].sort((a, b) => (orders[b] ?? 0) - (orders[a] ?? 0));

export function kindOf(
  saleType: string,
  merchantId: bigint | null,
  inHouse: readonly bigint[],
): PurchaseSkuKind {
  if (saleType === 'dropshipping') return 'dropshipping';
  return merchantId !== null && inHouse.includes(merchantId)
    ? 'cold'
    : 'service';
}

@Injectable()
export class PurchaseProductsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: PurchasesCache,
    private readonly inHouse: InHouseMerchantsService,
    private readonly activity: ActivityService,
    private readonly contacts: PurchaseContacts,
  ) {}

  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.ProductOrderByWithRelationInput
  > = {
    id: (dir) => ({ id: dir }),
    title: (dir) => ({ titleEn: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  /** Platform rows of one type, on alias `s`. A seller's private units never count. */
  private static kindSql(
    type: PurchaseSkuKind | undefined,
    inHouse: readonly bigint[],
  ): Prisma.Sql {
    const live = Prisma.sql`s.deleted_at IS NULL AND s.owner_key = 0`;
    const cold = inHouse.length
      ? Prisma.sql`s.merchant_id IN (${Prisma.join([...inHouse])})`
      : Prisma.sql`1 = 0`;
    if (!type) return live;
    if (type === 'dropshipping')
      return Prisma.sql`${live} AND s.sale_type = 'dropshipping'`;
    if (type === 'cold')
      return Prisma.sql`${live} AND s.sale_type = 'wholesale' AND ${cold}`;
    return Prisma.sql`${live} AND s.sale_type = 'wholesale' AND NOT (${cold})`;
  }

  private static kindWhere(
    type: PurchaseSkuKind | undefined,
    inHouse: readonly bigint[],
  ): Prisma.ProductSkuWhereInput {
    const live: Prisma.ProductSkuWhereInput = { deletedAt: null, ownerKey: 0 };
    if (!type) return live;
    if (type === 'dropshipping') return { ...live, saleType: 'dropshipping' };
    return {
      ...live,
      saleType: 'wholesale',
      merchantId:
        type === 'cold' ? { in: [...inHouse] } : { notIn: [...inHouse] },
    };
  }

  async list(
    args: PurchaseProductsArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseProductPageModel> {
    const window = purchaseWindow(args);
    const inHouse = await this.inHouse.ids();
    return this.cache.read(
      'products',
      caps,
      { args, window, cold: inHouse.map(String) },
      PURCHASE_TTL.list,
      () => this.load(args, caps, inHouse),
    );
  }

  private async load(
    args: PurchaseProductsArgs,
    caps: PurchaseCaps,
    inHouse: bigint[],
  ): Promise<PurchaseProductPageModel> {
    const w = purchaseWindow(args);
    const picked = numericIds(args.ids);
    const kind = PurchaseProductsService.kindWhere(args.type, inHouse);
    const and: Prisma.ProductWhereInput[] = [APPROVED];
    if (picked) and.push({ id: { in: picked } });
    else if (w.gte || w.lt) and.push({ createdAt: w });
    if (args.type) and.push({ product_skus: { some: kind } });
    if (args.categoryIds?.length)
      and.push({ categoryId: { in: args.categoryIds } });
    if (args.countryCode) {
      const code = args.countryCode.toUpperCase();
      and.push({ product_skus: { some: { ...kind, country: { code } } } });
    }
    if (args.inStock !== undefined && args.inStock !== null) {
      const has = { product_skus: { some: { ...kind, stock: { gt: 0 } } } };
      and.push(args.inStock ? has : { NOT: has });
    }
    if (args.priced !== undefined || args.supplierId) {
      const rows = await this.db.purchasePrice.findMany({
        where: args.supplierId
          ? { OR: [{ supplierId: args.supplierId }, { supplierId: null }] }
          : {},
        distinct: ['productId'],
        select: { productId: true },
      });
      const ids = rows.map((r) => r.productId);
      and.push({ id: args.priced === false ? { notIn: ids } : { in: ids } });
    }
    const text = searchWhere<Prisma.ProductWhereInput>(
      args.search,
      (word) => [
        { titleEn: { contains: word } },
        { titleAr: { contains: word } },
        {
          product_skus: {
            some: { deletedAt: null, skuList: { code: { startsWith: word } } },
          },
        },
      ],
      (id) => {
        const n = intId(id);
        const sku = {
          product_skus: {
            some: { deletedAt: null, skuList: { code: String(id) } },
          },
        };
        return n === null ? sku : { OR: [{ id: n }, sku] };
      },
    );
    if (text) and.push(text);

    const where = { AND: and };
    // No column picked: the products on most purchase orders, then the newest.
    const ranked =
      args.sort && args.sort in PurchaseProductsService.SORTS
        ? null
        : byOrders(
            (
              await this.db.product.findMany({
                where,
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                select: { id: true },
              })
            ).map((p) => p.id),
            await this.countOrders(),
          );
    const total = ranked?.length ?? (await this.db.product.count({ where }));
    const { skip, take, info } = paginate(args, total);
    const page = ranked?.slice(skip, skip + take);
    const found = await this.db.product.findMany({
      where: page ? { id: { in: page } } : where,
      orderBy: [
        orderBy(
          PurchaseProductsService.SORTS,
          args.sort,
          args.dir,
          'createdAt',
        ),
        { id: 'desc' },
      ],
      skip: page ? 0 : skip,
      take,
      select: {
        id: true,
        slug: true,
        titleEn: true,
        titleAr: true,
        thumbnail: true,
        availability: true,
        category: { select: { nameEn: true } },
        offers: {
          where: { active: true },
          orderBy: { sortOrder: 'asc' },
          select: {
            country: {
              select: { id: true, code: true, nameEn: true, nameAr: true },
            },
          },
        },
      },
    });
    const rows = page
      ? found.sort((a, b) => page.indexOf(a.id) - page.indexOf(b.id))
      : found;
    const ids = rows.map((r) => r.id);
    const [skus, kinds, prices] = await Promise.all([
      this.firstSkus(ids, args.type, inHouse),
      this.kindsOf(ids, inHouse),
      this.pricesOf(ids, caps),
    ]);
    return {
      pageInfo: info,
      rows: rows.map((p) => {
        const sku = skus.get(p.id);
        const shown = shownPrice(prices.get(p.id) ?? [], args.priceFor);
        return {
          id: p.id,
          slug: p.slug,
          title: p.titleEn,
          titleAr: p.titleAr,
          thumbnail: p.thumbnail,
          categoryName: p.category?.nameEn ?? null,
          availability: p.availability,
          markets: p.offers.map((o) => o.country),
          skuCode: sku?.code ?? null,
          skuStock: sku?.stock ?? 0,
          kinds: kinds.get(p.id) ?? [],
          price: shown.price,
          pricesCount: shown.count,
        };
      }),
    };
  }

  /** Purchase orders holding each product, any status but cancelled. */
  private async countOrders(): Promise<Record<number, number>> {
    const rows = await this.db.$queryRaw<{ id: number; n: bigint }[]>`
      SELECT i.product_id AS id, COUNT(DISTINCT i.order_id) AS n
        FROM purchase_order_items i JOIN purchase_orders o ON o.id = i.order_id
       WHERE o.deleted_at IS NULL AND o.status <> 'cancelled'
       GROUP BY i.product_id`;
    return Object.fromEntries(rows.map((r) => [Number(r.id), Number(r.n)]));
  }

  /**
   * First SKU per product. Its number is that type's units on the SKU, or the
   * whole physical total when no type is picked.
   */
  private async firstSkus(
    productIds: number[],
    type: PurchaseSkuKind | undefined,
    inHouse: bigint[],
  ): Promise<Map<number, { code: string; stock: number }>> {
    if (productIds.length === 0) return new Map();
    const kind = PurchaseProductsService.kindSql(type, inHouse);
    const ids = Prisma.join(productIds);
    const rows = await this.db.$queryRaw<
      {
        productId: number;
        code: string;
        total: number;
        typed: Prisma.Decimal | null;
      }[]
    >`
      SELECT f.product_id AS productId, sl.code, sl.stock AS total,
             (SELECT SUM(s.stock) FROM product_skus s
               WHERE s.sku_list_id = f.sku_list_id AND ${kind}) AS typed
        FROM product_skus f
        JOIN sku_list sl ON sl.id = f.sku_list_id
       WHERE f.id IN (SELECT MIN(s.id) FROM product_skus s
                       WHERE s.product_id IN (${ids}) AND ${kind} GROUP BY s.product_id)`;
    return new Map(
      rows.map((r) => [
        Number(r.productId),
        { code: r.code, stock: Number(type ? (r.typed ?? 0) : r.total) },
      ]),
    );
  }

  /** The types each product has, in the order the page lists them. */
  private async kindsOf(
    productIds: number[],
    inHouse: bigint[],
  ): Promise<Map<number, PurchaseSkuKind[]>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.db.productSku.groupBy({
      by: ['productId', 'saleType', 'merchantId'],
      where: {
        ...PurchaseProductsService.kindWhere(undefined, inHouse),
        productId: { in: productIds },
      },
    });
    const has = new Map<number, Set<PurchaseSkuKind>>();
    for (const r of rows) {
      const set = has.get(r.productId) ?? new Set();
      has.set(r.productId, set.add(kindOf(r.saleType, r.merchantId, inHouse)));
    }
    const order = Object.values(PurchaseSkuKind);
    return new Map(
      [...has].map(([id, set]) => [id, order.filter((k) => set.has(k))]),
    );
  }

  /** Newest first, per product. */
  private async pricesOf(
    productIds: number[],
    caps: PurchaseCaps,
    where: Prisma.PurchasePriceWhereInput = {},
  ): Promise<Map<number, PurchasePriceModel[]>> {
    const out = new Map<number, PurchasePriceModel[]>();
    if (productIds.length === 0) return out;
    const rows = await this.db.purchasePrice.findMany({
      where: {
        AND: [{ productId: { in: productIds } }, where],
      },
      include: { supplier: { select: { name: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    });
    const hide = await this.contacts.hider(caps);
    for (const r of rows) {
      const list = out.get(r.productId) ?? [];
      list.push({
        id: r.id,
        productId: r.productId,
        supplierId: r.supplierId,
        supplierName: hide.name(r.supplier?.name ?? null),
        minQty: r.minQty,
        buying: maskCost(r.buying?.toFixed(2) ?? null, caps),
        buyingCurrency: r.buyingCurrency,
        selling: r.selling?.toFixed(2) ?? null,
        sellingCurrency: r.sellingCurrency,
      });
      out.set(r.productId, list);
    }
    return out;
  }

  /** `supplierId` keeps his prices and the ones for any supplier. */
  prices(
    productId: number,
    supplierId: number | null,
    caps: PurchaseCaps,
  ): Promise<PurchasePriceModel[]> {
    return this.cache.read(
      'prices',
      caps,
      { productId, supplierId },
      PURCHASE_TTL.reference,
      async () =>
        (
          await this.pricesOf(
            [productId],
            caps,
            supplierId ? { OR: [{ supplierId }, { supplierId: null }] } : {},
          )
        ).get(productId) ?? [],
    );
  }

  /** Smallest quantity first. */
  offers(productId: number, caps: PurchaseCaps): Promise<PurchaseOfferModel[]> {
    return this.cache.read(
      'offers',
      caps,
      { productId },
      PURCHASE_TTL.reference,
      async () =>
        (
          await this.db.purchaseOffer.findMany({
            where: { productId },
            orderBy: { minQty: 'asc' },
            take: MAX_OFFERS,
          })
        ).map((o) => ({
          id: o.id,
          minQty: o.minQty,
          selling: o.selling.toFixed(2),
          sellingCurrency: o.sellingCurrency,
        })),
    );
  }

  /** The supplier's View pop-up: products priced for him or for anyone. */
  supplierProducts(
    supplierId: number,
    search: string | null,
    caps: PurchaseCaps,
  ): Promise<PurchaseSupplierProductModel[]> {
    const word = search?.trim() ?? '';
    return this.cache.read(
      'supplier-products',
      caps,
      { supplierId, word },
      PURCHASE_TTL.reference,
      async () => {
        const his: Prisma.PurchasePriceWhereInput = {
          OR: [{ supplierId }, { supplierId: null }],
        };
        const priced = await this.db.purchasePrice.findMany({
          where: his,
          distinct: ['productId'],
          select: { productId: true },
        });
        const products = await this.db.product.findMany({
          where: {
            AND: [
              APPROVED,
              { id: { in: priced.map((p) => p.productId) } },
              word
                ? {
                    OR: [
                      { titleEn: { contains: word } },
                      { titleAr: { contains: word } },
                    ],
                  }
                : {},
            ],
          },
          select: { id: true, titleEn: true, thumbnail: true },
          orderBy: { titleEn: 'asc' },
          take: MAX_SUPPLIER_PRODUCTS,
        });
        const prices = await this.pricesOf(
          products.map((p) => p.id),
          caps,
          his,
        );
        return products.map((p) => ({
          productId: p.id,
          title: p.titleEn,
          thumbnail: p.thumbnail,
          prices: prices.get(p.id) ?? [],
        }));
      },
    );
  }

  /** Every stock row an order may fill. Not cached: the next click writes from it. */
  async skuChoices(
    productId: number,
    caps: PurchaseCaps,
  ): Promise<PurchaseSkuChoiceModel[]> {
    const [rows, inHouse] = await Promise.all([
      this.db.productSku.findMany({
        where: { productId, deletedAt: null, ownerKey: 0, products: APPROVED },
        select: {
          id: true,
          saleType: true,
          merchantId: true,
          stock: true,
          varietyJson: true,
          skuList: { select: { code: true } },
          country: { select: { code: true } },
        },
        // dropshipping sorts before wholesale: it is the default choice.
        orderBy: [{ skuListId: 'asc' }, { saleType: 'asc' }, { id: 'asc' }],
      }),
      this.inHouse.ids(),
    ]);
    const owners = await this.owners(rows.map((r) => r.merchantId));
    return rows.map((r) => ({
      skuId: String(r.id),
      code: r.skuList.code,
      variant: variantText(r.varietyJson),
      countryCode: r.country.code,
      kind: kindOf(r.saleType, r.merchantId, inHouse),
      owner: maskOwner(
        r.merchantId === null ? null : (owners.get(r.merchantId) ?? null),
        caps,
      ),
      stock: r.stock,
    }));
  }

  /** merchant id -> `#783 username`; mask per viewer with `maskOwner`. */
  async owners(
    ids: ReadonlyArray<bigint | null>,
  ): Promise<Map<bigint, string>> {
    const unique = [...new Set(ids.filter((i): i is bigint => i !== null))];
    if (unique.length === 0) return new Map();
    const users = await this.db.users.findMany({
      where: { id: { in: unique } },
      select: { id: true, username: true },
    });
    return new Map(
      users.map((u) => [u.id, merchantRef(u.id, u.username, true)]),
    );
  }

  // ── Writes ────────────────────────────────────────────────────────────────

  /** The pricing pop-up's one Save: all of it is stored, or none of it. */
  async savePricing(
    input: SavePurchasePricingInput,
    actorId: bigint,
    caps: PurchaseCaps,
  ): Promise<void> {
    const { productId, prices, offers } = input;
    const supplierIds = [
      ...new Set(prices.flatMap((p) => (p.supplierId ? [p.supplierId] : []))),
    ];
    const currencies = [
      ...new Set([
        ...prices.flatMap((p) => [p.buyingCurrency, p.sellingCurrency]),
        ...offers.map((o) => o.sellingCurrency),
      ]),
    ];
    const [product, suppliers, rates] = await Promise.all([
      this.db.product.findFirst({
        where: { id: productId, ...APPROVED },
        select: { titleEn: true },
      }),
      this.db.purchaseSupplier.count({
        where: { id: { in: supplierIds }, archivedAt: null },
      }),
      liveRates(this.db, currencies),
    ]);
    if (!product) throw AppException.notFound('This product does not exist.');
    if (suppliers !== supplierIds.length)
      throw AppException.notFound('This supplier does not exist.');
    for (const c of currencies) {
      if (!rates.has(c))
        throw AppException.validation(`There is no exchange rate for ${c}.`);
    }

    try {
      await this.db.$transaction(
        async (tx) => {
          // One save at a time per product, for the "one normal price" check below.
          await tx.$queryRaw`SELECT id FROM products WHERE id = ${productId} FOR UPDATE`;
          const stored = new Map(
            (
              await tx.purchasePrice.findMany({
                where: {
                  productId,
                  id: { in: prices.flatMap((p) => (p.id ? [p.id] : [])) },
                },
              })
            ).map((r) => [r.id, r]),
          );
          // A price removed by someone who can't see its buying side keeps that side.
          if (!caps.costs)
            await tx.purchasePrice.updateMany({
              where: {
                productId,
                id: { in: input.removedPrices },
                buying: { not: null },
              },
              data: { selling: null, updatedBy: actorId },
            });
          // Edited offers are written again, so two may swap their quantities.
          await tx.purchasePrice.deleteMany({
            where: {
              productId,
              ...(caps.costs ? {} : { buying: null }),
              id: {
                in: [
                  ...input.removedPrices,
                  ...prices.flatMap((p) =>
                    p.id && p.minQty > 1 ? [p.id] : [],
                  ),
                ],
              },
            },
          });
          const placed = new Set<number | null>();
          for (const p of prices) {
            const before = p.id ? stored.get(p.id) : undefined;
            if (p.id && (!before || input.removedPrices.includes(p.id)))
              throw AppException.notFound('This price no longer exists.');
            // Hidden buying price: the stored one stays, and one sent is dropped.
            const buying = caps.costs
              ? (p.buying ?? null)
              : (before?.buying ?? null);
            const selling = p.selling ?? null;
            if (buying === null && selling === null)
              throw AppException.validation(
                caps.costs
                  ? 'Enter a buying or a selling price.'
                  : 'Enter a selling price.',
              );
            if (p.minQty > 1 && (!caps.costs || buying === null || selling))
              throw AppException.validation(
                'An offer needs a buying price only.',
              );
            const supplierId = p.supplierId ?? null;
            if (
              p.minQty === 1 &&
              buying !== null &&
              (!before?.buying || before.supplierId !== supplierId)
            )
              placed.add(supplierId);
            const data = {
              supplierId,
              minQty: p.minQty,
              selling,
              sellingCurrency: p.sellingCurrency,
              ...(caps.costs
                ? { buying, buyingCurrency: p.buyingCurrency }
                : {}),
              updatedBy: actorId,
            };
            if (before && p.minQty === 1)
              await tx.purchasePrice.update({ where: { id: before.id }, data });
            else
              await tx.purchasePrice.create({ data: { ...data, productId } });
          }
          // Prices saved twice before 157 stay until someone removes one.
          if (placed.size > 0) {
            const normal = await tx.purchasePrice.findMany({
              where: { productId, minQty: 1, buying: { not: null } },
              select: { supplierId: true },
            });
            for (const id of placed) {
              if (normal.filter((r) => r.supplierId === id).length > 1)
                throw AppException.validation(
                  'This supplier already has a price. Add an offer to it.',
                );
            }
          }
          // Edited offers are written again, so two may swap their quantities.
          await tx.purchaseOffer.deleteMany({
            where: {
              productId,
              id: {
                in: [
                  ...input.removedOffers,
                  ...offers.flatMap((o) => (o.id ? [o.id] : [])),
                ],
              },
            },
          });
          await tx.purchaseOffer.createMany({
            data: offers.map(({ minQty, selling, sellingCurrency }) => ({
              productId,
              minQty,
              selling,
              sellingCurrency,
              updatedBy: actorId,
            })),
          });
        },
        { timeout: 20_000 },
      );
    } catch (e) {
      // uq_poffer_qty, uq_pprice_offer
      if ((e as { code?: unknown }).code === 'P2002')
        throw AppException.validation('Two offers have the same quantity.');
      throw e;
    }
    await this.cache.bump();
    this.activity.record({
      action: 'purchase.price_changed',
      entityType: 'product',
      entityId: productId,
      entityLabel: product.titleEn,
      summary: `Pricing of ${product.titleEn} saved`,
      actorId,
    });
  }
}
