import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
import { orderBy, paginate } from './admin.util';
import { intId, searchWhere } from '../common/search-query';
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
    private readonly reads: AdminReadCacheService,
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

  /**
   * Cache policy — `admin:v{admincount}:read:categories.list:{hash}`, TTL 24h,
   * invalidated by the `admincount` bump every admin write performs. These
   * three tables are the most static in the product; they were also, until
   * this pass, re-queried on every single page view.
   */
  async categories(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminCategoryPageModel> {
    return this.reads.read('categories.list', args, [], () =>
      this.loadCategories(args),
    );
  }

  private async loadCategories(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminCategoryPageModel> {
    const where: Prisma.CategoryWhereInput = { deletedAt: null };
    Object.assign(
      where,
      searchWhere<Prisma.CategoryWhereInput>(
        args.search,
        (q) => [{ nameEn: { contains: q } }, { nameAr: { contains: q } }, { slug: { contains: q } }],
        (id) => {
          const n = intId(id);
          return n === null ? null : { id: n };
        },
      ),
    );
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
    // The not-found throw stays INSIDE the loader: `getOrLoad` caches resolved
    // values only, so a 404 is never stored and a row created right after a
    // mistyped id is found immediately.
    return this.reads.read('categories.one', { id }, [], async () => {
      const row = await this.db.category.findFirst({
        // Soft-deleted content is gone; editing one through a stale bookmark
        // would write fields onto a row the Archive screen owns.
        where: { id, deletedAt: null },
        select: CATEGORY_SELECT,
      });
      if (!row) throw AppException.notFound('That category does not exist.');
      return toCategoryRow(row);
    });
  }

  /** Cache policy — as `categories`. TTL 24h, `admincount` namespace. */
  async collections(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminCollectionPageModel> {
    return this.reads.read('collections.list', args, [], () =>
      this.loadCollections(args),
    );
  }

  private async loadCollections(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminCollectionPageModel> {
    const where: Prisma.CollectionWhereInput = { deletedAt: null };
    Object.assign(
      where,
      searchWhere<Prisma.CollectionWhereInput>(
        args.search,
        (q) => [{ nameEn: { contains: q } }, { slug: { contains: q } }],
        (id) => {
          const n = intId(id);
          return n === null ? null : { id: n };
        },
      ),
    );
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
    return this.reads.read('collections.one', { id }, [], async () => {
      const row = await this.db.collection.findFirst({
        where: { id, deletedAt: null },
        select: COLLECTION_SELECT,
      });
      if (!row) throw AppException.notFound('That collection does not exist.');
      return toCollectionRow(row);
    });
  }

  /**
   * Cache policy — TTL 24h, `admincount` namespace, WITH ONE TWIST.
   *
   * A banner row carries `live`, which is not a column: it is
   * `active && startsAt <= now && endsAt >= now`, evaluated against the clock.
   * Caching that alongside the row would freeze it — a banner scheduled to
   * start at noon would keep reporting "scheduled" for up to a day after it
   * had actually gone live, and an expired one would keep reporting "live".
   * The cache would be serving a value that was true when it was written and
   * is false when it is read, which is the one thing a cache must never do.
   *
   * So the CLOCK-DEPENDENT FIELD IS RECOMPUTED OUTSIDE THE CACHE. What is
   * cached is the durable part of the row (including the raw `startsAt` /
   * `endsAt` timestamps); `live` is derived per request from those, against a
   * fresh `now`. Cheap — a comparison per row — and it makes the cached
   * document time-invariant, which is what made it safe to cache for a day.
   */
  async banners(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminBannerPageModel> {
    const page = await this.reads.read('banners.list', args, [], () =>
      this.loadBanners(args),
    );
    const now = new Date();
    return {
      ...page,
      rows: page.rows.map((b) => ({ ...b, live: isLive(b, now) })),
    };
  }

  private async loadBanners(
    args: AdminListArgs & { active?: boolean },
  ): Promise<AdminBannerPageModel> {
    const where: Prisma.BannerWhereInput = { deletedAt: null };
    Object.assign(
      where,
      searchWhere<Prisma.BannerWhereInput>(
        args.search,
        (q) => [{ altEn: { contains: q } }, { href: { contains: q } }],
        (id) => {
          const n = intId(id);
          return n === null ? null : { id: n };
        },
      ),
    );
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

  /**
   * ONE banner. See `category` for why this exists, and `banners` for why
   * `live` is recomputed after the cache read rather than inside it.
   */
  async banner(id: number): Promise<AdminBannerRowModel> {
    const row = await this.reads.read('banners.one', { id }, [], async () => {
      const found = await this.db.banner.findFirst({
        where: { id, deletedAt: null },
      });
      if (!found) throw AppException.notFound('That banner does not exist.');
      return toBannerRow(found, new Date());
    });
    return { ...row, live: isLive(row, new Date()) };
  }
}

/**
 * Is this banner showing RIGHT NOW?
 *
 * Operates on the serialised row (ISO strings), not the database row, because
 * it runs on the way OUT of the cache — see `banners` above. `Date.parse` on
 * an ISO-8601 string is unambiguous and UTC-anchored, so this agrees with the
 * database comparison it replaces.
 */
function isLive(
  b: {
    active: boolean;
    // Nullable AND optional: the GraphQL model marks these `?`, and a value
    // that round-tripped through JSON has already lost any `undefined` key.
    startsAt?: string | null;
    endsAt?: string | null;
  },
  now: Date,
): boolean {
  const t = now.getTime();
  return (
    b.active &&
    (!b.startsAt || Date.parse(b.startsAt) <= t) &&
    (!b.endsAt || Date.parse(b.endsAt) >= t)
  );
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
