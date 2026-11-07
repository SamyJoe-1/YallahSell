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
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ProductStatusService } from '../catalog/product-status.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';

/**
 * Products list — bulk actions and the duplicate-title check.
 *
 * Kept out of AdminResolver (already ~1.2k lines). Same guard pair; the REAL
 * per-product authorisation still lives in the services these call:
 *   • move   → ProductStatusService.transition (gate rules, atomic, cache bumps)
 *   • delete → SoftDeleteService.archive (cascade plan, one batch per product)
 *
 * CACHE POLICY: no read cache on `adminProductDuplicates` — a typeahead-style
 * lookup keyed by free text (unbounded keyspace) over a FULLTEXT index; writes
 * go through the services above, which bump every namespace themselves.
 */

@InputType()
export class ProductIdsInput {
  @Field(() => [Int])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  ids!: number[];
}

@InputType()
export class BulkMoveProductsInput extends ProductIdsInput {
  /** Only these two targets are offered in bulk. */
  @Field()
  @IsString()
  @IsIn(['moderator_approval', 'accepted_admin'])
  to!: string;
}

@ObjectType()
export class BulkSkippedProductModel {
  @Field(() => Int) id!: number;
  @Field() title!: string;
  @Field() reason!: string;
}

@ObjectType()
export class BulkProductsResultModel {
  @Field(() => Int) done!: number;
  @Field(() => [BulkSkippedProductModel]) skipped!: BulkSkippedProductModel[];
}

@ObjectType()
export class ProductDuplicateModel {
  @Field(() => Int) id!: number;
  @Field() title!: string;
  @Field() status!: string;
  @Field(() => String, { nullable: true }) thumbnail?: string | null;
}

@InputType()
export class ProductDuplicatesInput {
  @Field() @IsString() @MaxLength(255) title!: string;
  /** The product being edited, so it never matches itself. */
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() excludeId?: number;
}

interface DupRow {
  id: bigint | number;
  title_en: string;
  status: string;
  thumbnail: string | null;
}

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ProductBulkResolver {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly status: ProductStatusService,
    private readonly archive: SoftDeleteService,
    private readonly authz: AuthzService,
  ) {}

  /**
   * Bulk delete (archive). Products that are APPROVED (`accepted_admin` — live
   * or hidden alike) are skipped and reported, never archived: pulling a live
   * product off the marketplace is a deliberate, single-product decision.
   */
  @Mutation(() => BulkProductsResultModel)
  @Permissions('products.delete')
  async adminBulkDeleteProducts(
    @Args('input') input: ProductIdsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkProductsResultModel> {
    const ids = [...new Set(input.ids)];
    const rows = await this.db.product.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, titleEn: true, status: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const skipped: BulkSkippedProductModel[] = [];
    const eligible: number[] = [];
    for (const id of ids) {
      const r = byId.get(id);
      if (!r) {
        skipped.push({ id, title: `#${id}`, reason: 'Not found or already deleted.' });
      } else if (r.status === 'accepted_admin') {
        skipped.push({
          id,
          title: r.titleEn,
          reason: 'Approved (live or hidden) products cannot be bulk deleted.',
        });
      } else {
        eligible.push(id);
      }
    }
    if (eligible.length > 0) {
      await this.archive.archiveMany('product', eligible.map(String), me.id);
    }
    return { done: eligible.length, skipped };
  }

  /**
   * Bulk move to Moderator Approval or Accepted (Live). Each product goes
   * through the same per-transition check as the single-product Status page, so
   * the caller's gates decide — anything they may not move is skipped with the
   * service's own reason. One bad product never fails the batch.
   */
  @Mutation(() => BulkProductsResultModel)
  @Permissions('products.view')
  async adminBulkMoveProducts(
    @Args('input') input: BulkMoveProductsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BulkProductsResultModel> {
    const ids = [...new Set(input.ids)];
    const rows = await this.db.product.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, titleEn: true, status: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const skipped: BulkSkippedProductModel[] = [];
    let done = 0;
    for (const id of ids) {
      const r = byId.get(id);
      if (!r) {
        skipped.push({ id, title: `#${id}`, reason: 'Not found.' });
        continue;
      }
      if (r.status === input.to) {
        skipped.push({ id, title: r.titleEn, reason: 'Already in that status.' });
        continue;
      }
      try {
        await this.status.transition(id, input.to, me.id);
        done++;
      } catch (e) {
        skipped.push({
          id,
          title: r.titleEn,
          reason: e instanceof Error ? e.message : 'Could not be moved.',
        });
      }
    }
    return { done, skipped };
  }

  /**
   * Fuzzy "is this already in the catalog?" — FULLTEXT relevance across the
   * three title columns, plus a substring match so short/odd titles still hit.
   * Capped at 8 rows. Any signed-in user; non-staff are limited to approved products.
   */
  @Query(() => [ProductDuplicateModel])
  async adminProductDuplicates(
    @Args('input') input: ProductDuplicatesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ProductDuplicateModel[]> {
    const title = input.title.trim();
    if (title.length < 3) return [];
    if (title.length > 255) throw AppException.validation('Title is too long.');
    const like = `%${title.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const exclude = input.excludeId ?? 0;
    // Staff compare against everything; anyone else only against the public
    // catalog, so a merchant can never read another seller's pending titles.
    const staff = await this.authz.hasAll(me.id, ['products.manage']);
    const scope = staff ? '' : `AND p.status = 'accepted_admin'`;

    const rows = await this.db.$queryRawUnsafe<DupRow[]>(
      `SELECT p.id, p.title_en, p.status,
              p.thumbnail AS thumbnail,
              MATCH(p.title_ar, p.title_en, p.title_ru) AGAINST (? IN NATURAL LANGUAGE MODE) AS score
         FROM products p
        WHERE p.deleted_at IS NULL
          AND p.id <> ? ${scope}
          AND ( MATCH(p.title_ar, p.title_en, p.title_ru) AGAINST (? IN NATURAL LANGUAGE MODE)
                OR p.title_en LIKE ? OR p.title_ar LIKE ? OR p.title_ru LIKE ? )
        ORDER BY score DESC, p.id DESC
        LIMIT 8`,
      title,
      exclude,
      title,
      like,
      like,
      like,
    );
    return rows.map((r) => ({
      id: Number(r.id),
      title: r.title_en,
      status: r.status,
      thumbnail: r.thumbnail,
    }));
  }
}
