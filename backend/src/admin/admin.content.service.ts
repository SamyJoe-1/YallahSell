import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminCountService } from './admin.count.service';
import { orderBy, paginate } from './admin.util';
import type { AdminListArgs } from './admin.args';
import { AppException } from '../common/errors/app.exception';
import type {
  AdminBannerPageModel,
  AdminBannerRowModel,
  AdminCategoryPageModel,
  AdminCategoryRowModel,
  AdminCollectionPageModel,
  AdminCollectionRowModel,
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
      select: CATEGORY_SELECT,
    });

    return { rows: rows.map(toCategoryRow), pageInfo: info };
  }

  /**
   * ONE category, in the shape a table row has.
   *
   * The create/edit form moved off a modal onto its own route
   * (`/categories/[id]/edit`). A dialog opened from the table already held the
   * row; a route reached by URL — bookmark, refresh, link in a chat — has only
   * the id, and there was no way to ask for a single record.
   *
   * Same `AdminCategoryRowModel` the list returns, so the form's `seed(row)`
   * needs no second shape to keep in agreement.
   */
  async category(id: number): Promise<AdminCategoryRowModel> {
    const row = await this.db.category.findFirst({
      // Soft-deleted content is gone; editing one through a stale bookmark
      // would write fields onto a row the Archive screen owns.
      where: { id, deletedAt: null },
      select: CATEGORY_SELECT,
    });
    if (!row) throw AppException.notFound('That category does not exist.');
    return toCategoryRow(row);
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
      select: COLLECTION_SELECT,
    });

    return { rows: rows.map(toCollectionRow), pageInfo: info };
  }

  /** ONE collection. See `category` for why this exists. */
  async collection(id: number): Promise<AdminCollectionRowModel> {
    const row = await this.db.collection.findFirst({
      where: { id, deletedAt: null },
      select: COLLECTION_SELECT,
    });
    if (!row) throw AppException.notFound('That collection does not exist.');
    return toCollectionRow(row);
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
    return { rows: rows.map((b) => toBannerRow(b, now)), pageInfo: info };
  }

  /** ONE banner. See `category` for why this exists. */
  async banner(id: number): Promise<AdminBannerRowModel> {
    const row = await this.db.banner.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw AppException.notFound('That banner does not exist.');
    return toBannerRow(row, new Date());
  }
}

/* ── Row mappers ──────────────────────────────────────────────────────────
 *
 * Shared by the list and the single-record fetch rather than written twice.
 * Two copies of "database row → API row" is two places to add a column and one
 * place to forget it, and the forgotten one shows up as a field that is blank
 * on the edit form but populated in the table.
 */

const CATEGORY_SELECT = {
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
} satisfies Prisma.CategorySelect;

const COLLECTION_SELECT = {
  id: true,
  nameAr: true,
  nameEn: true,
  nameRu: true,
  slug: true,
  image: true,
  active: true,
  sortOrder: true,
  productsCount: true,
} satisfies Prisma.CollectionSelect;

function toCategoryRow(c: {
  id: number;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  slug: string;
  image: string | null;
  icon: string | null;
  active: boolean;
  sortOrder: number;
  productsCount: number;
}): AdminCategoryRowModel {
  return { ...c, id: String(c.id) };
}

function toCollectionRow(c: {
  id: number;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  slug: string;
  image: string | null;
  active: boolean;
  sortOrder: number;
  productsCount: number;
}): AdminCollectionRowModel {
  return { ...c, id: String(c.id) };
}

function toBannerRow(
  b: {
    id: number;
    altAr: string | null;
    altEn: string | null;
    altRu: string | null;
    imageAr: string | null;
    imageEn: string | null;
    imageRu: string | null;
    imageMobileAr: string | null;
    imageMobileEn: string | null;
    imageMobileRu: string | null;
    href: string | null;
    isExternal: boolean;
    active: boolean;
    sortOrder: number;
    startsAt: Date | null;
    endsAt: Date | null;
  },
  now: Date,
): AdminBannerRowModel {
  return {
    ...b,
    id: String(b.id),
    startsAt: b.startsAt?.toISOString() ?? null,
    endsAt: b.endsAt?.toISOString() ?? null,
    // `active` alone does not answer "is this slide showing right now" — a
    // banner can be active but outside its window. Computed here so every
    // reader gets the same answer rather than re-deriving it.
    live:
      b.active &&
      (!b.startsAt || b.startsAt <= now) &&
      (!b.endsAt || b.endsAt >= now),
  };
}
