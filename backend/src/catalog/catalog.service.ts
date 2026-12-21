import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { Prisma } from '../prisma/catalog/generated';
import { PUBLIC_STATUS } from './product-status';
import { CatalogSearchService } from './catalog.search.service';
import { CatalogSectionsService } from './catalog.sections.service';
import {
  FulfillmentType,
  ProductSort,
  ProductsArgs,
} from './dto/catalog.inputs';
import { decodeCursor, encodeCursor } from './catalog.cursor';
import {
  HomePageModel,
  Locale,
  ProductConnectionModel,
  ProductRailModel,
} from './catalog.models';
import {
  roundCount,
  toBanner,
  toCategoryTile,
  toCollectionTile,
  toCountryTile,
  toProductCard,
} from './catalog.mappers';

/**
 * Columns every product card needs, and nothing more.
 *
 * `details`, `images` and the description columns are LongText/Text. Selecting
 * them for a 40-card grid pulls megabytes off disk, through the connection, and
 * into a Redis value, to render a thumbnail and a title. The listing select is
 * narrow on purpose; the full row is read only on the product detail page.
 */
/**
 * WHAT "PUBLIC" MEANS, in one object, for every query in this file.
 *
 * Three facts, all required, none optional:
 *   status = accepted_admin  — the approval workflow said yes (009)
 *   availability = true      — the "Shown"/"Hidden" storefront toggle an admin
 *                              sets on the product (see StatusPage.tsx). This
 *                              REPLACES `isDropshipping` as the second half of
 *                              the gate: `isDropshipping` is now a pure
 *                              fulfillment-type filter dimension (in-house vs
 *                              services), not something that hides a product's
 *                              existence. A wholesale/Services product that is
 *                              accepted + shown is a marketplace product now,
 *                              exactly like a drop-shipping one.
 *   deletedAt = null         — archived products leave the catalog entirely (008)
 *
 * It is spread into the rails, the facets and the sitemap rather than retyped,
 * because the last two times this rule changed, a query was missed — the
 * search suggestions and the count rollups kept a stale definition of "public"
 * and leaked unapproved products for exactly that reason. One object, one
 * place to change, nothing to forget.
 *
 * `buildWhere` pushes the same three predicates for the listing; it stays a
 * push rather than a spread so the unconditional-before-caller-filters
 * ordering is visible at the point it matters.
 */
const PUBLIC_PRODUCT = {
  status: PUBLIC_STATUS,
  availability: true,
  deletedAt: null,
} satisfies Prisma.ProductWhereInput;

export const CARD_SELECT = {
  id: true,
  slug: true,
  // Not rendered on the card — selected because the keyset cursor must encode
  // the ACTUAL sort-column value of the last row. Omitting these once made the
  // cursor silently encode "0" for every page (optional params swallowed the
  // undefined), which duplicates rows across pages as soon as sort_order has
  // real values. Two ints; the payload cost is nothing.
  sortOrder: true,
  createdAt: true,
  titleAr: true,
  titleEn: true,
  titleRu: true,
  thumbnail: true,
  badge: true,
  badgeColor: true,
  price: true,
  compareAtPrice: true,
  // The 017 show-price gate. Selected here because `toProductCard` must be able
  // to WITHHOLD the price: without this column the gate applied to the product
  // page only, and every gated product still printed its price on every card in
  // the catalog — the exact leak the flag exists to prevent.
  showPrice: true,
  // Second, independent reason to withhold the price (owner-directed): a
  // Services product (`isDropshipping: false`) is never a number we quote on
  // a card, regardless of the 017 gate — see `toProductCard`.
  isDropshipping: true,
  // Since migration 005 a product has no country of its own — it has N selling
  // countries, one ProductCountryOffer each. A card still needs exactly one, to
  // pick a currency and print a flag, so it reads the PRIMARY offer:
  // "lowest sortOrder, tie-broken by lowest countryId". That definition needs no
  // is_primary column and is fully covered by idx_pco_product_active.
  //
  // `take: 1` is per-parent (Prisma windows it), so this stays ONE extra query
  // for the whole page, never one per card.
  offers: {
    // `deletedAt: null` is repeated on every nested read by necessity: a Prisma
    // client extension intercepts only TOP-LEVEL operations, so a global soft
    // delete hook would silently miss exactly these relation reads — the ones
    // that render the product card and the product page.
    where: { active: true, deletedAt: null },
    orderBy: [{ sortOrder: 'asc' as const }, { countryId: 'asc' as const }],
    take: 1,
    select: {
      country: {
        select: {
          code: true,
          nameAr: true,
          nameEn: true,
          nameRu: true,
          currencyCode: true,
          currencySymbol: true,
        },
      },
    },
  },
  category: {
    select: { slug: true, nameAr: true, nameEn: true, nameRu: true },
  },
} satisfies Prisma.ProductSelect;

@Injectable()
export class CatalogService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CatalogService.name);

  /** Namespace version — `bumpVersion('catalog')` orphans every cached key. */
  private static readonly NS = 'catalog';
  /**
   * TTL POLICY (doctrine §5.1) — TTL is NOT the freshness mechanism.
   *
   * Freshness comes from invalidation on write: every catalog mutation bumps
   * `ver:catalog` in its own flow, which orphans these keys instantly. A TTL
   * shorter than the data's real change interval therefore buys nothing — it
   * just throws away a correct document and pays MySQL to rebuild an identical
   * one. The old values (600/120/600) were sized as if the catalog drifted on
   * its own. It does not; it changes when someone clicks Save.
   *
   * What TTL is still for, and the only two reasons any number below is finite:
   *  - reclaiming keys nobody ever comes back for (the list keyspace is
   *    combinatorial — one key per filter combination — and unbounded);
   *  - bounding the damage of a MISSED invalidation, so a bug is a bad day
   *    rather than a permanent wrong price.
   */
  private static readonly HOME_TTL = 604_800; // 7d — 3 keys, republished on bump
  /** How many Top Selling products lead the Featured listing (no badge filter). */
  private static readonly TOP_PIN = 5;
  private static readonly LIST_TTL = 21_600; // 6h — unbounded keyspace, LRU-ish
  private static readonly COUNT_TTL = 21_600; // 6h — same keyspace as the lists
  private static readonly FACETS_TTL = 604_800; // 7d — 3 keys, changes monthly

  /**
   * How often the warmer CHECKS whether a rebuild is needed — not how often it
   * rebuilds. See `warmIfStale`. One Redis GET per tick; the rebuild itself
   * happens only when the catalog version has actually moved.
   */
  private static readonly WATCH_MS = 30_000;
  private static readonly LOCALES: readonly Locale[] = [
    Locale.ar,
    Locale.en,
    Locale.ru,
  ];

  private warmTimer?: NodeJS.Timeout;
  /**
   * Catalog version the currently-published homepage documents were built at.
   * `-1` means "nothing published yet by this process".
   */
  private warmedVersion = -1;
  /** Guards against two ticks overlapping if a rebuild outruns the interval. */
  private warming = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly sections: CatalogSectionsService,
    private readonly search: CatalogSearchService,
  ) {}

  // ───────────────────────────────────────────────────────────────────────────
  // Cache warming — the homepage read path never touches MySQL
  // ───────────────────────────────────────────────────────────────────────────
  //
  // The system-design shape here is precompute + republish-on-change: a
  // background pass owns the expensive assembly and writes the finished
  // document to Redis, so the request path is ONE Redis GET and no visitor
  // ever pays the rebuild.
  //
  // WHAT CHANGED AND WHY
  // This used to rebuild all three locales every 240s unconditionally — 360
  // full assemblies a day against a catalog that gains tens of products a
  // WEEK. Every one of those rebuilds re-derived a document byte-identical to
  // the one it replaced. Refresh-ahead is the right pattern when data drifts on
  // its own (a feed ranked by live signals); it is pure waste when data changes
  // only on an admin's Save, because the Save already tells us.
  //
  // So the timer no longer rebuilds. It WATCHES: one `GET ver:catalog` per
  // tick, and an assembly only when that number differs from the version the
  // published documents were built at. On an idle catalog the steady-state cost
  // is one Redis GET every 30s per instance and zero MySQL queries. On an edit,
  // the storefront is republished within one tick.
  //
  // Why a watcher rather than calling `rewarm()` from each mutation: the bump
  // happens in six services across two modules, and it also happens outside the
  // app entirely (a direct `INCR`, the flush CLI, the nightly reconciler). A
  // watcher covers every one of those, including the ones that cannot call us,
  // and it cannot be forgotten by the next mutation someone adds. `rewarm()`
  // still exists for the admin flush, which wants the rebuild awaited.
  //
  // Multiple instances all warming is deliberate — the write is idempotent and
  // last-writer-wins on identical data; a coordination lock would add a
  // failure mode to remove a few redundant SETs per cycle.

  onModuleInit(): void {
    // Fire-and-forget: boot must not block on (or crash from) a warm pass —
    // before the catalog migration runs, these tables don't exist yet, and the
    // app still has to come up for everything else.
    void this.warmIfStale('startup');
    this.warmTimer = setInterval(() => {
      void this.warmIfStale('watch');
    }, CatalogService.WATCH_MS);
    this.warmTimer.unref();
  }

  /**
   * Rebuild the homepage documents only if the catalog version has moved since
   * the last successful publish. This is the whole of the steady-state cost:
   * one Redis GET, then nothing.
   */
  private async warmIfStale(reason: string): Promise<void> {
    if (this.warming || !this.cache.isUp) return;
    const version = await this.cache.version(CatalogService.NS);
    if (version === this.warmedVersion) return;

    this.warming = true;
    try {
      // Read the version BEFORE the build and commit it only on success. If a
      // bump lands mid-assembly, the documents we just wrote are already stale
      // and `warmedVersion` stays behind — the next tick rebuilds. Recording
      // the post-build version instead would publish a stale document and mark
      // it current, which is the one outcome a warmer must never produce.
      const ok = await this.warmAll(reason);
      if (ok) this.warmedVersion = version;
    } finally {
      this.warming = false;
    }
  }

  onModuleDestroy(): void {
    if (this.warmTimer) clearInterval(this.warmTimer);
  }

  /**
   * Publish every locale's homepage document. Returns true only if ALL of them
   * succeeded — a partial pass must not be recorded as "this version is
   * published", or the failed locale would never be retried.
   */
  private async warmAll(reason: string): Promise<boolean> {
    // Redis down ⇒ nothing to warm into; requests fail fast to DB reads per
    // the cache doctrine, and the CacheService already logged the outage.
    if (!this.cache.isUp) return false;
    let allOk = true;
    for (const locale of CatalogService.LOCALES) {
      try {
        const doc = await this.buildHomePage(locale);
        await this.cache.set(
          await this.key(`home:${locale}`),
          doc,
          CatalogService.HOME_TTL,
        );
      } catch (e) {
        // Loud, per-locale, non-fatal: one broken locale must not stop the
        // others from staying warm.
        allOk = false;
        this.logger.error(
          `Homepage warm (${reason}, ${locale}) failed: ${(e as Error).message}`,
        );
      }
    }
    return allOk;
  }

  private async key(suffix: string): Promise<string> {
    const v = await this.cache.version(CatalogService.NS);
    return `catalog:v${v}:${suffix}`;
  }

  /** Invalidate the entire catalog cache namespace after a content change. */
  async invalidateAll(): Promise<void> {
    await this.cache.bumpVersion(CatalogService.NS);
  }

  /**
   * Rebuild and republish the homepage documents NOW, awaited.
   *
   * The cache-admin flush calls this between clearing Redis and revalidating
   * the storefront: without it, the first post-flush visitor (or the Next
   * regeneration we are about to trigger) pays the full rebuild against MySQL.
   * With it, the hot key is already warm before anything can ask for it, so a
   * flush costs one rebuild on the operator's request instead of one on the
   * critical path of whoever happened to browse next.
   */
  async rewarm(): Promise<void> {
    // Reset the watermark first: a flush is the one case where the operator
    // wants the rebuild NOW and awaited, even if the version has not moved
    // (flushing `catalog.home` by pattern deletes the keys without bumping
    // anything). Leaving the watermark in place would make this a no-op and
    // the flush would silently not re-warm.
    this.warmedVersion = -1;
    const version = await this.cache.version(CatalogService.NS);
    if (await this.warmAll('admin-flush')) this.warmedVersion = version;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Homepage
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * The whole homepage as ONE cached document, kept permanently warm.
   *
   * Cache policy: key `catalog:v{ver}:home:{locale}`, TTL 7d, invalidated by
   * `bumpVersion('catalog')` on any catalog write (the watcher republishes
   * under the new version within one 30s tick). The TTL never fires in normal
   * operation — it is the backstop for a version generation nobody revisits.
   *
   * Request cost: one Redis GET. The loader below is a FALLBACK, not the read
   * path — it runs only when Redis was down or flushed, and single-flight in
   * CacheService collapses a cold-key stampede into one rebuild.
   *
   * One document, not N cached slices: N slices are N round-trips per render
   * and N entries that can disagree with each other mid-invalidation — a
   * category tile claiming 400 products next to a rail built from a different
   * snapshot. One document is one GET and one consistent view.
   */
  async homePage(locale: Locale): Promise<HomePageModel> {
    const key = await this.key(`home:${locale}`);
    return this.cache.getOrLoad(key, CatalogService.HOME_TTL, () =>
      this.buildHomePage(locale),
    );
  }

  /**
   * Assemble the homepage document. Called by the warmer on its cadence, and
   * by the read path only as a cold-cache fallback. All queries run
   * CONCURRENTLY — sequential awaits would make assembly latency the sum of
   * every query instead of the slowest one.
   */
  private async buildHomePage(locale: Locale): Promise<HomePageModel> {
    const sections = await this.sections.resolved(locale);
    const now = new Date();

    const [banners, categories, countries, collections, rails] =
      await Promise.all([
        this.db.banner.findMany({
          where: {
            active: true,
            deletedAt: null,
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
            ],
          },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          take: 10,
        }),
        this.db.category.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          take: 24,
        }),
        this.db.country.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          take: 40,
        }),
        this.db.collection.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          take: 12,
        }),
        Promise.all(
          sections.map((s) =>
            this.rail(s.key, s.badge, s.title, s.limit, locale),
          ),
        ),
      ]);

    return {
      banners: banners.map((b) => toBanner(b, locale)),
      categories: categories.map((c) => toCategoryTile(c, locale)),
      countries: countries.map((c) => toCountryTile(c, locale)),
      collections: collections.map((c) => toCollectionTile(c, locale)),
      // Empty rails are dropped: a section header with no products under it
      // is worse than no section at all.
      rails: rails.filter((r) => r.items.length > 0),
    };
  }

  /**
   * One badge-driven rail. Served by idx_products_avail_badge_sort:
   * (availability, badge, sort_order) covers the WHERE and the ORDER BY in a
   * single index walk — no filesort, regardless of table size.
   */
  private async rail(
    key: string,
    badge: string,
    title: string,
    limit: number,
    locale: Locale,
  ): Promise<ProductRailModel> {
    const where: Prisma.ProductWhereInput = {
      // `status`, not `availability` — marketplace visibility is the approval
      // gate. An out-of-stock product still appears on a homepage rail.
      ...PUBLIC_PRODUCT,
      badge,
    };

    const [rows, totalCount] = await Promise.all([
      this.db.product.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        take: limit,
        select: CARD_SELECT,
      }),
      // Cheap here: the badge predicate is indexed and rail counts are small
      // enough that the index-only count never touches the table rows.
      this.db.product.count({ where }),
    ]);

    return {
      key,
      badge,
      title,
      totalCount,
      items: rows.map((r) => toProductCard(r, locale)),
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Product listing (All Products)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Cache policy: key `catalog:v{ver}:list:{hash of args}`, TTL 6h,
   * invalidated by `bumpVersion('catalog')` on any catalog write.
   *
   * Shorter TTL than the homepage, and this is the ONE tier where the TTL is
   * doing real work: the filter space is combinatorial, so this is the only
   * namespace whose keyspace grows without bound. 6h reclaims the long tail of
   * filter combinations nobody ever revisits. It is NOT a freshness control —
   * an edit is visible immediately via the version bump, exactly as on the
   * homepage. Sizing it in seconds (it was 120s) meant a browsing session's
   * second page re-queried MySQL for a catalog that had not changed.
   */
  async products(args: ProductsArgs): Promise<ProductConnectionModel> {
    const key = await this.key(`list:${this.argsFingerprint(args)}`);
    return this.cache.getOrLoad(key, CatalogService.LIST_TTL, () =>
      this.loadProducts(args),
    );
  }

  private async loadProducts(
    args: ProductsArgs,
  ): Promise<ProductConnectionModel> {
    // Free-text runs against the FULLTEXT index first, yielding candidate ids
    // that compose with the sidebar filters as an indexed `id IN (...)`. Never
    // a LIKE %term% — a leading-wildcard LIKE reads every row the other
    // filters let through, and that is a full scan wearing a WHERE clause.
    const searchIds = args.q ? await this.search.matchIds(args.q) : undefined;

    const where = this.buildWhere(args, searchIds);
    const orderBy = this.buildOrderBy(args.sort);

    // `page` wins over `after` when both are sent — see the field doc on
    // `ProductsArgs.page` for why a numbered jump needs OFFSET at all.
    const skip = args.page ? (args.page - 1) * args.limit : undefined;
    const firstPage = !skip && !args.after;

    // FEATURED RULE: with the default sort and NO badge filter, the first
    // TOP_PIN results are Top Selling (chosen among whatever the other filters
    // let through). With a badge filter the caller asked for one specific badge,
    // so the pin is off and the order is just the shuffled `sort_order`.
    // The virtual list is [pinned…] + [everything else, minus pinned]; pinned
    // ids are re-derived (cached) on every page so page 2+ can exclude them.
    const pinned =
      args.sort === ProductSort.DEFAULT &&
      !args.badges?.length &&
      args.limit >= CatalogService.TOP_PIN
        ? await this.pinnedIds(where)
        : [];

    const restBase: Prisma.ProductWhereInput = pinned.length
      ? { AND: [where, { id: { notIn: pinned } }] }
      : where;
    const cursorWhere =
      !skip && args.after ? this.buildCursorWhere(args.sort, args.after) : undefined;
    const restWhere: Prisma.ProductWhereInput = cursorWhere
      ? { AND: [restBase, cursorWhere] }
      : restBase;

    // Page 1 spends `pinned.length` of its slots on the pinned rows; later
    // numbered pages are shifted by the same amount.
    const restSize = firstPage ? args.limit - pinned.length : args.limit;
    const restSkip = skip ? Math.max(0, skip - pinned.length) : undefined;

    const [pinnedRows, restRows, totalCount] = await Promise.all([
      firstPage && pinned.length
        ? this.db.product.findMany({
            where: { id: { in: pinned } },
            orderBy,
            select: CARD_SELECT,
          })
        : Promise.resolve([]),
      this.db.product.findMany({
        where: restWhere,
        orderBy,
        // One extra row tells us hasNextPage without a second query.
        take: restSize + 1,
        ...(restSkip ? { skip: restSkip } : {}),
        select: CARD_SELECT,
      }),
      this.countFor(where),
    ]);

    const hasNextPage = restRows.length > restSize;
    const rowsPage = [
      ...pinnedRows,
      ...(hasNextPage ? restRows.slice(0, restSize) : restRows),
    ];
    const last = rowsPage[rowsPage.length - 1];

    return {
      items: rowsPage.map((r) => toProductCard(r, args.locale)),
      pageInfo: {
        hasNextPage,
        endCursor: last
          ? encodeCursor({ v: this.cursorValue(args.sort, last), id: last.id })
          : undefined,
      },
      totalCount,
      // The public page prints the rounded figure with a "+" whenever it
      // differs from the exact one; the exact count exists for "Showing 40 of
      // 40" when results are small. Rounding is a LOOK, not a cost-saver — the
      // count itself is cheap here (indexed predicates over ~25k rows) and
      // cached anyway.
      totalCountRounded: roundCount(totalCount),
    };
  }

  /**
   * The Top Selling products that lead the Featured listing for this filter
   * set: first TOP_PIN by the (shuffled) `sort_order`. Cache policy: key
   * `catalog:v{ver}:pin:…`, TTL 6h (same combinatorial keyspace as the lists),
   * invalidated by `bumpVersion('catalog')` — which a shuffle does.
   */
  private async pinnedIds(where: Prisma.ProductWhereInput): Promise<number[]> {
    const badge =
      (await this.sections.list()).find((s) => s.key === 'top_selling')
        ?.badge ?? 'top_selling';
    const key = await this.key(`pin:${badge}:${this.whereFingerprint(where)}`);
    return this.cache.getOrLoad(key, CatalogService.LIST_TTL, async () => {
      const rows = await this.db.product.findMany({
        where: { AND: [where, { badge }] },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        take: CatalogService.TOP_PIN,
        select: { id: true },
      });
      return rows.map((r) => r.id);
    });
  }

  /**
   * Exact COUNT for a filter set, cached 600s — longer than the list itself,
   * because a total changes far more slowly than the page being viewed. At the
   * current 25k-product scale an indexed COUNT is single-digit ms; the cache
   * exists so pagination through a result set costs ZERO counts after the
   * first page, not because the count is expensive.
   */
  private async countFor(where: Prisma.ProductWhereInput): Promise<number> {
    const key = await this.key(`count:${this.whereFingerprint(where)}`);
    return this.cache.getOrLoad(key, CatalogService.COUNT_TTL, () =>
      this.db.product.count({ where }),
    );
  }

  private buildWhere(
    args: ProductsArgs,
    searchIds?: number[],
  ): Prisma.ProductWhereInput {
    const and: Prisma.ProductWhereInput[] = [];

    // Archived products leave the public catalog entirely — unconditionally,
    // before any caller-supplied filter, so no argument combination can surface
    // one. This is the single choke point for every listing, search and facet
    // query on the storefront.
    and.push({ deletedAt: null });

    // The marketplace gate. Unconditional and before any caller-supplied
    // filter, so no argument combination can surface an unapproved product.
    and.push({ status: PUBLIC_STATUS });

    // THE SECOND HALF OF THE GATE. `availability` IS the "Shown"/"Hidden"
    // storefront toggle (owner-confirmed) — it is unconditional and before any
    // caller-supplied filter, exactly like `status`, so no argument
    // combination can surface a hidden product. `args.availableOnly` used to
    // gate this (defaulting to true, `false` skipped the check); that is now
    // removed on purpose — once `availability` is a real visibility gate,
    // honouring `availableOnly: false` would let any caller bypass it over the
    // public API. The field stays in the DTO (deprecated, no-op) for API
    // back-compat; see `ProductsArgs.availableOnly`.
    and.push({ availability: true });

    // `isDropshipping`/`isWholesale` are INDEPENDENT booleans (012) — a product
    // can legitimately carry both `true` (sold in-house AND offered as a
    // service). Filtering "Services" as `isDropshipping: false` was wrong: it
    // treated the pair as a single either/or, so a both-true product matched
    // neither "Services" nor anything but "In House", and any DB with no
    // `isDropshipping: false` row at all returned zero results for "Services"
    // no matter what. Each checkbox now filters its own flag directly, so a
    // both-true product matches BOTH when both are selected — that's the
    // correct "both" behaviour, not a bug.
    if (args.fulfillmentTypes?.length) {
      const or: Prisma.ProductWhereInput[] = [];
      if (args.fulfillmentTypes.includes(FulfillmentType.IN_HOUSE)) {
        or.push({ isDropshipping: true });
      }
      if (args.fulfillmentTypes.includes(FulfillmentType.SERVICES)) {
        or.push({ isWholesale: true });
      }
      if (or.length) and.push({ OR: or });
    }

    if (args.categories?.length) {
      and.push({ category: { slug: { in: args.categories } } });
    }
    if (args.countries?.length) {
      // Codes are normalized: ISO alpha-2 is case-insensitive in URLs, and
      // `?country=MA` must not silently return nothing.
      // Re-pointed at the offers table by 005. `some` compiles to an EXISTS
      // over idx_pco_country_active — an index range scan on (country_id,
      // active, ..., product_id), not a join back through products.
      and.push({
        offers: {
          some: {
            active: true,
            country: { code: { in: args.countries.map((c) => c.toLowerCase()) } },
          },
        },
      });
    }
    if (args.collections?.length) {
      and.push({
        collections: {
          some: { collection: { slug: { in: args.collections } } },
        },
      });
    }
    if (args.badges?.length) {
      and.push({ badge: { in: args.badges } });
    }
    if (args.minPrice != null || args.maxPrice != null) {
      and.push({
        price: {
          ...(args.minPrice != null
            ? { gte: new Prisma.Decimal(args.minPrice) }
            : {}),
          ...(args.maxPrice != null
            ? { lte: new Prisma.Decimal(args.maxPrice) }
            : {}),
        },
      });
    }
    // Free-text: candidate ids from the FULLTEXT index (see loadProducts).
    // `in: []` when nothing matched is correct — the truthful answer to a
    // search with no hits is an empty page, not an unfiltered one.
    if (searchIds !== undefined) {
      and.push({ id: { in: searchIds } });
    }

    return and.length === 1 ? and[0] : { AND: and };
  }

  /**
   * Every sort ends with `id` as a unique tiebreaker. Without it, rows sharing
   * a sort value have no defined order between pages, and keyset pagination
   * would skip or repeat them. `sort_order` defaults to 0, so ties are the norm
   * here, not an edge case.
   */
  private buildOrderBy(
    sort: ProductSort,
  ): Prisma.ProductOrderByWithRelationInput[] {
    switch (sort) {
      case ProductSort.NEWEST:
        return [{ createdAt: 'desc' }, { id: 'desc' }];
      case ProductSort.PRICE_ASC:
        return [{ price: 'asc' }, { id: 'asc' }];
      case ProductSort.PRICE_DESC:
        return [{ price: 'desc' }, { id: 'desc' }];
      default:
        return [{ sortOrder: 'asc' }, { id: 'asc' }];
    }
  }

  /**
   * Fields are REQUIRED on purpose: optional params here once swallowed a
   * missing select and broke pagination silently. If the select stops providing
   * a sort column, this must fail to compile, not encode garbage.
   */
  private cursorValue(
    sort: ProductSort,
    row: {
      sortOrder: number;
      createdAt: Date;
      price: Prisma.Decimal | null;
      id: number;
    },
  ): string {
    switch (sort) {
      case ProductSort.NEWEST:
        return row.createdAt.toISOString();
      case ProductSort.PRICE_ASC:
      case ProductSort.PRICE_DESC:
        return row.price ? row.price.toFixed(2) : '';
      default:
        return String(row.sortOrder);
    }
  }

  /**
   * The keyset seek predicate: "strictly past the last row in sort order".
   *
   * Expressed as (sortCol > v) OR (sortCol = v AND id > lastId) — the compound
   * form is what makes the tiebreaker actually work. A naive `sortCol > v`
   * would drop every row that ties with the last row of the previous page.
   */
  private buildCursorWhere(
    sort: ProductSort,
    after: string,
  ): Prisma.ProductWhereInput {
    const { v, id } = decodeCursor(after);

    const seek = (
      field: 'sortOrder' | 'createdAt' | 'price',
      value: number | Date | Prisma.Decimal,
      dir: 'asc' | 'desc',
    ): Prisma.ProductWhereInput => {
      const cmp = dir === 'asc' ? 'gt' : 'lt';
      const idCmp = dir === 'asc' ? 'gt' : 'lt';
      return {
        OR: [
          { [field]: { [cmp]: value } },
          { AND: [{ [field]: value }, { id: { [idCmp]: id } }] },
        ],
      };
    };

    switch (sort) {
      case ProductSort.NEWEST:
        return seek('createdAt', new Date(v), 'desc');
      case ProductSort.PRICE_ASC:
        return seek('price', new Prisma.Decimal(v || '0'), 'asc');
      case ProductSort.PRICE_DESC:
        return seek('price', new Prisma.Decimal(v || '0'), 'desc');
      default:
        return seek('sortOrder', Number(v) || 0, 'asc');
    }
  }

  /**
   * Stable cache-key fingerprint. Order-independent so ?a=1&b=2 and ?b=2&a=1
   * share one entry instead of doubling the cache footprint.
   *
   * Hashed, not truncated: an earlier version base64-encoded the JSON and
   * `.slice(0, 120)`'d it for a short Redis key. Every `ProductsArgs` shares
   * the same ~130-char JSON prefix (locale, then the always-present filter
   * scaffolding) before a single differentiating field appears, so that slice
   * discarded the ONLY bytes that vary and every filter combination collapsed
   * onto one cache entry. A fixed-length hash of the FULL string is short
   * (same reason for a bounded key) but actually depends on all of it.
   */
  private argsFingerprint(args: ProductsArgs): string {
    const norm = {
      l: args.locale,
      cat: [...(args.categories ?? [])].sort(),
      cty: [...(args.countries ?? [])].map((c) => c.toLowerCase()).sort(),
      col: [...(args.collections ?? [])].sort(),
      bdg: [...(args.badges ?? [])].sort(),
      min: args.minPrice ?? null,
      max: args.maxPrice ?? null,
      ft: [...(args.fulfillmentTypes ?? [])].sort(),
      q: args.q?.trim().toLowerCase() ?? '',
      s: args.sort,
      a: args.after ?? '',
      p: args.page ?? 0,
      n: args.limit,
    };
    return createHash('sha1').update(JSON.stringify(norm)).digest('base64url');
  }

  /** See `argsFingerprint` — same hash-not-truncate reasoning applies here. */
  private whereFingerprint(where: Prisma.ProductWhereInput): string {
    return createHash('sha1').update(JSON.stringify(where)).digest('base64url');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Facet data for the All Products sidebar
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Cache policy: key `catalog:v{ver}:facets:{locale}`, TTL 7d, invalidated by
   * `bumpVersion('catalog')`.
   *
   * (This docblock used to claim 300s while the code passed `HOME_TTL` — 600s.
   * Three keys total, built from categories and countries, which change on the
   * order of months. There is no argument for a short number here.)
   * Small, near-static tables — this should effectively never hit MySQL.
   */
  async facets(locale: Locale) {
    const key = await this.key(`facets:${locale}`);
    return this.cache.getOrLoad(key, CatalogService.FACETS_TTL, async () => {
      const [
        categories,
        countries,
        collections,
        sections,
        badgeGroups,
        priceRange,
      ] = await Promise.all([
        this.db.category.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        }),
        this.db.country.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        }),
        this.db.collection.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        }),
        this.sections.resolved(locale),
        // Every badge that actually EXISTS in the catalog, not just the ones
        // with a homepage rail. Served by idx_products_avail_badge_sort as a
        // loose index scan over a handful of distinct values.
        this.db.product.groupBy({
          by: ['badge'],
          where: { ...PUBLIC_PRODUCT, badge: { not: null } },
          _count: { _all: true },
        }),
        this.db.product.aggregate({
          where: { ...PUBLIC_PRODUCT, price: { not: null } },
          _min: { price: true },
          _max: { price: true },
        }),
      ]);

      /*
       * A homepage RAIL and a filter FACET are different things, and conflating
       * them silently removed filters. Facets were previously derived from the
       * rail config, so the moment a rail was retired its badge vanished from
       * the sidebar too — 280 products became unfilterable because of a
       * merchandising decision on a different page.
       *
       * Facets now come from the data. A rail's configured title is used when
       * one exists (so "top_selling" reads "Top Selling" in the visitor's
       * language); everything else falls back to the raw value, which the
       * frontend humanizes through the same badge registry the cards use.
       */
      const titleByBadge = new Map(sections.map((s) => [s.badge, s.title]));
      const badges = badgeGroups
        .filter((g): g is typeof g & { badge: string } => Boolean(g.badge))
        .sort((a, b) => b._count._all - a._count._all)
        .map((g) => ({
          badge: g.badge,
          title: titleByBadge.get(g.badge) ?? g.badge,
        }));

      return {
        categories: categories.map((c) => toCategoryTile(c, locale)),
        countries: countries.map((c) => toCountryTile(c, locale)),
        collections: collections.map((c) => toCollectionTile(c, locale)),
        badges,
        minPrice: priceRange._min.price
          ? Math.floor(priceRange._min.price.toNumber())
          : 0,
        maxPrice: priceRange._max.price
          ? Math.ceil(priceRange._max.price.toNumber())
          : 0,
      };
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Sitemap support
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Streams product slugs for sitemap generation.
   *
   * Deliberately uncached and keyset-paged: this is a COLD path (§5 — cold
   * paths may be slow) hit by a build step or a cron, and caching a full slug
   * dump would evict hot entries to serve a consumer that runs hourly at most.
   */
  async slugsForSitemap(afterId = 0, take = 1000) {
    return this.db.product.findMany({
      // The sitemap is the one place a leak is permanent: search engines index
      // the URL and keep requesting it long after the row is archived.
      where: { ...PUBLIC_PRODUCT, id: { gt: afterId } },
      orderBy: { id: 'asc' },
      take,
      select: { id: true, slug: true, updatedAt: true },
    });
  }
}
