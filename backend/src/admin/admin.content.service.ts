import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminCountService } from './admin.count.service';
import { orderBy, paginate } from './admin.util';
import type { AdminListArgs } from './admin.args';
import type {
  AdminBannerPageModel,
  AdminCategoryPageModel,
  AdminCollectionPageModel,
} from './admin.models';

/**
 * Lists for the three content sections the dashboard was missing entirely:
 * Categories, Collections and Banners.
 *
 * Separate from AdminCatalogService because that file already owns the two
 * hottest lists in the product (products, countries) and their sort maps; these
 * three are small, rarely-changing tables whose queries have nothing in common
 * with those beyond the pagination helper.
 *
 * All three exclude archived rows — the Archive section is where those live.
 */
@Injectable()
export class AdminContentService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly counts: AdminCountService,
  ) {}

  /**
   * Whitelisted sort columns.
   *
   * A map rather than passing `args.sort` through: the sort key arrives from a
   * query string, and interpolating it into an orderBy is how an attacker picks
   * the column. Anything not listed falls back to the default.
   */
  // The four sortable columns exist identically on `categories` and
  // `collections`, but Prisma generates a DISTINCT OrderBy type per model, so
  // one map cannot be typed as either without being wrong for the other.
  // Typing the VALUES structurally and letting each call site accept it keeps
  // one definition without an `any`.
  private static readonly CONTENT_SORTS: Record<
    string,
    (dir: Prisma.SortOrder) => Record<string, Prisma.SortOrder>
  > = {
    name: (dir) => ({ nameEn: dir }),
    sortOrder: (dir) => ({ sortOrder: dir }),
    products: (dir) => ({ productsCount: dir }),
    active: (dir) => ({ active: dir }),
  };

  async categories(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminCategoryPageModel> {
    const where: Prisma.CategoryWhereInput = { deletedAt: null };
    if (args.search?.trim()) {
      const q = args.search.trim();
      where.OR = [
        { nameEn: { contains: q } },
        { nameAr: { contains: q } },
        { slug: { contains: q } },
      ];
    }
    if (args.active !== undefined) where.active = args.active;

    const total = await this.counts.count('categories', where, () =>
      this.db.category.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.category.findMany({
      where,
      orderBy: orderBy(
        AdminContentService.CONTENT_SORTS,
        args.sort,
        args.dir,
        'sortOrder',
      ),
      skip,
      take,
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        nameRu: true,
        slug: true,
        image: true,
        icon: true,
        active: true,
        sortOrder: true,
        productsCount: true,
      },
    });

    return {
      rows: rows.map((c) => ({
        id: String(c.id),
        nameAr: c.nameAr,
        nameEn: c.nameEn,
        nameRu: c.nameRu,
        slug: c.slug,
        image: c.image,
        icon: c.icon,
        active: c.active,
        sortOrder: c.sortOrder,
        productsCount: c.productsCount,
      })),
      pageInfo: info,
    };
  }

  async collections(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminCollectionPageModel> {
    const where: Prisma.CollectionWhereInput = { deletedAt: null };
    if (args.search?.trim()) {
      const q = args.search.trim();
      where.OR = [{ nameEn: { contains: q } }, { slug: { contains: q } }];
    }
    if (args.active !== undefined) where.active = args.active;

    const total = await this.counts.count('collections', where, () =>
      this.db.collection.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.collection.findMany({
      where,
      orderBy: orderBy(
        AdminContentService.CONTENT_SORTS,
        args.sort,
        args.dir,
        'sortOrder',
      ),
      skip,
      take,
      select: {
        id: true,
        nameAr: true,
        nameEn: true,
        nameRu: true,
        slug: true,
        image: true,
        active: true,
        sortOrder: true,
        productsCount: true,
      },
    });

    return {
      rows: rows.map((c) => ({
        id: String(c.id),
        nameAr: c.nameAr,
        nameEn: c.nameEn,
        nameRu: c.nameRu,
        slug: c.slug,
        image: c.image,
        active: c.active,
        sortOrder: c.sortOrder,
        productsCount: c.productsCount,
      })),
      pageInfo: info,
    };
  }

  async banners(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminBannerPageModel> {
    const where: Prisma.BannerWhereInput = { deletedAt: null };
    if (args.search?.trim()) {
      const q = args.search.trim();
      where.OR = [{ altEn: { contains: q } }, { href: { contains: q } }];
    }
    if (args.active !== undefined) where.active = args.active;

    const total = await this.counts.count('banners', where, () =>
      this.db.banner.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.banner.findMany({
      where,
      orderBy: [{ sortOrder: args.dir === 'asc' ? 'asc' : 'desc' }, { id: 'desc' }],
      skip,
      take,
    });

    const now = new Date();
    return {
      rows: rows.map((b) => ({
        id: String(b.id),
        altAr: b.altAr,
        altEn: b.altEn,
        altRu: b.altRu,
        imageAr: b.imageAr,
        imageEn: b.imageEn,
        imageRu: b.imageRu,
        imageMobileAr: b.imageMobileAr,
        imageMobileEn: b.imageMobileEn,
        imageMobileRu: b.imageMobileRu,
        href: b.href,
        isExternal: b.isExternal,
        active: b.active,
        sortOrder: b.sortOrder,
        startsAt: b.startsAt?.toISOString() ?? null,
        endsAt: b.endsAt?.toISOString() ?? null,
        // `active` alone does not answer "is this slide showing right now" — a
        // banner can be active but outside its window. Computed here so the
        // list can say so, rather than every reader re-deriving it.
        live:
          b.active &&
          (!b.startsAt || b.startsAt <= now) &&
          (!b.endsAt || b.endsAt >= now),
      })),
      pageInfo: info,
    };
  }
}
