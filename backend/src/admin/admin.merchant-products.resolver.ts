import { UseGuards } from '@nestjs/common';
import {
  Args,
  Field,
  InputType,
  Int,
  Mutation,
  ObjectType,
  Query,
  Resolver,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { AppException } from '../common/errors/app.exception';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { assertMember } from '../scope/merchant-scope';
import { IsNumberString } from 'class-validator';
import { Prisma } from '../prisma/catalog/generated';
import { CARD_SELECT, CatalogService } from '../catalog/catalog.service';
import { CatalogSearchService } from '../catalog/catalog.search.service';
import { toProductCard } from '../catalog/catalog.mappers';
import { Locale, ProductCardModel } from '../catalog/catalog.models';
import { PUBLIC_STATUS } from '../catalog/product-status';

/**
 * Merchant "My Products" — a closed container.
 *
 * Everything here reads/writes ONLY `merchant_saved_products` (the merchant's
 * picks) or the merchant's OWN service products. Nothing in the marketplace,
 * search, order picker or integrations reads that table, so a pick cannot
 * change them. Gated by `products.request` (the merchant grant); every query is
 * pinned to the caller's id server-side.
 *
 * CACHE POLICY: the picker is NOT cached (per-merchant `saved` flags + free-text
 * search = unbounded keyspace, tiny indexed query). Writes bump `admincount`,
 * which invalidates the cached My Products list.
 */

@ObjectType()
export class MarketplacePickRowModel {
  /** The EXACT card the public catalog renders (same mapper, same price rules). */
  @Field(() => ProductCardModel) card!: ProductCardModel;
  /** Already in this merchant's My Products. */
  @Field() saved!: boolean;
}

@ObjectType()
export class MarketplacePickPageModel {
  @Field(() => [MarketplacePickRowModel]) rows!: MarketplacePickRowModel[];
  @Field(() => Int) total!: number;
}

@InputType()
export class MarketplacePickArgs {
  /** Agency only: act as this merchant (must be in its scope). */
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
  /** Product name, SKU code or product ID. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) search?: string;
  /** Category slug — same key the catalog's category filter uses. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) category?: string;
  /** Country ISO code — same key the catalog's country filter uses. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(8) country?: string;
  @Field(() => Locale, { defaultValue: Locale.en }) @IsEnum(Locale) locale: Locale = Locale.en;
  @Field(() => Int) @IsInt() @Min(1) page!: number;
  @Field(() => Int) @IsInt() @Min(1) @Max(60) perPage!: number;
}

@ObjectType()
export class PickerCategoryModel {
  @Field() slug!: string;
  @Field() name!: string;
}

@ObjectType()
export class PickerCountryModel {
  @Field() code!: string;
  @Field() name!: string;
  @Field({ nullable: true }) flagSvg?: string;
}

@ObjectType()
export class MarketplacePickFiltersModel {
  @Field(() => [PickerCategoryModel]) categories!: PickerCategoryModel[];
  @Field(() => [PickerCountryModel]) countries!: PickerCountryModel[];
}

@InputType()
export class SaveMyProductsInput {
  /** Agency only: act as this merchant (must be in its scope). */
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
  @Field(() => [Int])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  ids!: number[];
}

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class MerchantProductsResolver {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly archive: SoftDeleteService,
    private readonly catalog: CatalogService,
    private readonly search: CatalogSearchService,
    private readonly scope: MerchantScopeService,
  ) {}

  /**
   * Whose My Products a call acts on: the caller, or - for an ACTIVE agency - one
   * of its merchants. Anything outside the scope is not-found, never trusted.
   */
  private async target(me: AuthContextUser, merchantId?: string | null): Promise<bigint> {
    if (!merchantId || merchantId === me.id.toString()) return me.id;
    const sc = await this.scope.resolve(me.id, {
      all: 'products.viewAll',
      agency: 'products.viewAgency',
      self: 'products.view',
    });
    if (sc.kind !== 'agency') throw AppException.forbidden();
    const t = BigInt(merchantId);
    assertMember(sc, t, 'Merchant');
    return t;
  }

  /** Drop-shipping products a merchant may pick: live, shown, not deleted. */
  private static pickable(): Prisma.ProductWhereInput {
    return {
      deletedAt: null,
      status: PUBLIC_STATUS,
      availability: true,
      isDropshipping: true,
    };
  }

  /**
   * Category / country options for the picker's two selects — the catalog's own
   * facet document (cached 7d, invalidated with the catalog namespace).
   */
  @Query(() => MarketplacePickFiltersModel)
  @Permissions('products.request')
  async merchantPickerFilters(
    @Args('locale', { type: () => Locale, defaultValue: Locale.en }) locale: Locale,
  ): Promise<MarketplacePickFiltersModel> {
    const f = await this.catalog.facets(locale);
    return {
      categories: f.categories.map((c) => ({ slug: c.slug, name: c.name })),
      countries: f.countries.map((c) => ({
        code: c.code,
        name: c.name,
        flagSvg: c.flagSvg ?? undefined,
      })),
    };
  }

  /**
   * The picker list: the SAME products, filters, order and card data as the
   * public catalog's drop-shipping listing (`CatalogService.buildWhere` gate:
   * not deleted, `accepted_admin`, shown) — just also flagged `saved`.
   * Search = name (FULLTEXT) + SKU prefix via the catalog's own matcher, plus an
   * exact product ID.
   */
  @Query(() => MarketplacePickPageModel)
  @Permissions('products.request')
  async merchantMarketplaceProducts(
    @Args('input') input: MarketplacePickArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<MarketplacePickPageModel> {
    const and: Prisma.ProductWhereInput[] = [
      { deletedAt: null },
      { status: PUBLIC_STATUS },
      { availability: true },
      { isDropshipping: true },
    ];
    if (input.category) and.push({ category: { slug: input.category } });
    if (input.country) {
      and.push({
        offers: {
          some: { active: true, country: { code: input.country.toLowerCase() } },
        },
      });
    }
    const q = input.search?.trim();
    if (q) {
      const ids = new Set(await this.search.matchIds(q));
      if (/^\d{1,10}$/.test(q)) ids.add(Number(q));
      and.push({ id: { in: [...ids] } });
    }
    const where: Prisma.ProductWhereInput = { AND: and };

    const [total, rows] = await Promise.all([
      this.db.product.count({ where }),
      this.db.product.findMany({
        where,
        // Same default order as the catalog listing.
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.perPage,
        take: input.perPage,
        select: CARD_SELECT,
      }),
    ]);
    const saved = rows.length
      ? await this.db.$queryRawUnsafe<Array<{ product_id: number }>>(
          `SELECT product_id FROM merchant_saved_products WHERE merchant_id = ? AND product_id IN (${rows
            .map(() => '?')
            .join(',')})`,
          await this.target(me, input.merchantId),
          ...rows.map((r) => r.id),
        )
      : [];
    const savedSet = new Set(saved.map((s) => Number(s.product_id)));
    return {
      total,
      rows: rows.map((r) => ({
        card: toProductCard(r, input.locale),
        saved: savedSet.has(r.id),
      })),
    };
  }

  /** Add picked Dropshipping products to My Products. Idempotent. */
  @Mutation(() => Int)
  @Permissions('products.request')
  async merchantSaveProducts(
    @Args('input') input: SaveMyProductsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    const owner = await this.target(me, input.merchantId);
    const ids = [...new Set(input.ids)];
    // Re-validated server-side: never trust that the client only sent pickable ids.
    const ok = await this.db.product.findMany({
      where: { id: { in: ids }, ...MerchantProductsResolver.pickable() },
      select: { id: true },
    });
    if (ok.length === 0) {
      throw AppException.validation('None of those products can be added.');
    }
    const placeholders = ok.map(() => '(?, ?)').join(',');
    await this.db.$executeRawUnsafe(
      `INSERT IGNORE INTO merchant_saved_products (merchant_id, product_id) VALUES ${placeholders}`,
      ...ok.flatMap((r) => [owner, r.id]),
    );
    await this.cache.bumpVersion('admincount');
    return ok.length;
  }

  /**
   * Delete from My Products. A picked Dropshipping product is only REMOVED from
   * the list (the product itself is untouched); a service product he created
   * is archived like any other delete (restorable by staff).
   */
  @Mutation(() => Boolean)
  @Permissions('products.request')
  async merchantDeleteMyProduct(
    @Args('productId', { type: () => Int }) productId: number,
    @Args('merchantId', { type: () => String, nullable: true }) merchantId: string | undefined,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    const owner = await this.target(me, merchantId);
    const removed = await this.db.$executeRawUnsafe(
      'DELETE FROM merchant_saved_products WHERE merchant_id = ? AND product_id = ?',
      owner,
      productId,
    );
    if (removed > 0) {
      await this.cache.bumpVersion('admincount');
      return true;
    }
    // A product is "his" by the SAME rule the My Products list uses: he has an
    // active wholesale SKU on it, or he created it. (Checking only `createdBy`
    // refused products staff created for him, or that he lists via his SKUs.)
    const [mySkus, created] = await Promise.all([
      this.db.productSku.findMany({
        where: { productId, merchantId: owner, deletedAt: null },
        select: { id: true },
      }),
      this.db.product.findFirst({
        where: { id: productId, deletedAt: null, createdBy: owner },
        select: { id: true },
      }),
    ]);
    if (mySkus.length === 0 && !created) {
      throw AppException.forbidden('This product is not in your My Products list.');
    }

    // Other sellers' / drop-shipping SKUs on the same product: archiving the
    // whole product would cascade onto them, so it is only allowed when the
    // product carries nothing but his own stock.
    const [others] = await this.db.$queryRawUnsafe<Array<{ n: bigint | number }>>(
      `SELECT COUNT(*) AS n FROM product_skus
        WHERE product_id = ? AND deleted_at IS NULL
          AND (merchant_id IS NULL OR merchant_id <> ?)`,
      productId,
      owner,
    );
    if (created && Number(others?.n ?? 0) === 0) {
      await this.archive.archive('product', String(productId), me.id);
    } else if (mySkus.length > 0) {
      // Shared product: retire only HIS SKUs; the product stays for the others.
      await this.archive.archiveMany('sku', mySkus.map((s) => String(s.id)), me.id);
    } else {
      throw AppException.forbidden(
        'This product is shared with other sellers, so it cannot be deleted.',
      );
    }
    await this.cache.bumpVersion('admincount');
    return true;
  }
}
