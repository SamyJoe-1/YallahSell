import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import sanitizeHtml from 'sanitize-html';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { SellRulesService } from '../pricing/sell-rules.service';
import { AppException } from '../common/errors/app.exception';
import { merchantRef } from '../common/merchant-ref';
import { absoluteMediaUrl, PUBLIC_CATALOG_URL } from '../common/public-urls';
import { Locale } from '../catalog/catalog.models';
import {
  parseImages,
  parseSpecs,
  parseVarieties,
  parseVarietyKey,
} from '../catalog/catalog.product.service';
import { assertSlug, SlugError, slugify } from './landing.slug';
import { assertPixels, PixelError, readPixels } from './landing.pixels';
import {
  DEFAULT_THEME,
  defaultDetails,
  defaultFlags,
  defaultPayments,
  defaultTrust,
  isLandingIcon,
  markFrom,
  type LandingLocaleValue,
  type LandingTemplateValue,
} from './landing.content';
import { imageSize } from './image-size';
import {
  assertOffers,
  normaliseWhatsapp,
  OfferError,
  readOffers,
  type LandingOffer,
} from './landing.offers';
import {
  LandingCountryOptionModel,
  LandingDetailModel,
  LandingEditorSkuModel,
  LandingImageModel,
  LandingListArgs,
  LandingMarket,
  LandingPageListModel,
  LandingProductCardModel,
  LandingProductSearchArgs,
  LandingRowModel,
  LandingSeedArgs,
  LandingSeedModel,
  LandingStatusGql,
  LandingTemplateGql,
  ReviewLandingPageInput,
  SaveLandingPageInput,
} from './landing.models';

/**
 * Stores → Landing Pages (041).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (doctrine §5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 *   key   `cat:lp:v{N}:user:{merchantId}` — one seller's whole list.
 *   TTL   24h, IDENTITY tier: it is HIS configuration, read on every visit to
 *         the Stores section and written a handful of times a month.
 *   flush `bumpVersion('lp')` on every write below, plus a storefront publish
 *         of the `landing:page` tag — BOTH tiers, always. Bumping Redis and
 *         stopping there leaves `products-frontend` serving the pre-edit page
 *         until its own six-hour window elapses, on a URL the seller is paying
 *         for traffic to.
 *
 * ONE KEY PER OWNER, not per row: a seller has single-digit-to-low-double-digit
 * pages and the screen wants all of them, so per-row keys would be N round
 * trips to assemble one page. Versioned namespace and not a targeted `del`,
 * because a staff write can move a row between owners and a targeted delete
 * would leave the previous owner's list stale.
 *
 * THE STAFF LIST IS NOT CACHED, deliberately. It spans every merchant, so its
 * keyspace is the filter combinations — unbounded — while its readership is a
 * handful of reviewers. It pages in SQL. Same split, same reasoning, as
 * `IntegrationsService`.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT THIS SERVICE REFUSES TO DO
 * ═════════════════════════════════════════════════════════════════════════════
 *  1. TRUST A PRICE. Every price the seller sends is checked against the SKU's
 *     configured floor (035) before it is stored, and the PUBLIC order path
 *     re-reads it from the database rather than accepting one from the form.
 *  2. TRUST AN IMAGE'S SIZE. Dimensions are measured off the file
 *     (`image-size.ts`). Nothing here writes a number it did not read.
 *  3. LET A SELLER PUBLISH HIMSELF. `publish` is refused without
 *     `landing-pages.publish`; a merchant's FIRST save always lands in
 *     `pending`. An edit to a page that is already `approved` does NOT take it
 *     offline — it lands in `draft_json` on that same row (see the "pending
 *     edit" columns on `LandingPage`) and the page keeps serving its last
 *     approved content until a reviewer approves the draft. Review still means
 *     something after the first save; it no longer costs the seller his live
 *     URL to ask for it.
 */
/**
 * The page's locale, in the catalogue's vocabulary.
 *
 * A landing page speaks two languages; the catalogue's content columns carry
 * three. The mapping is total in the direction that matters and stated once
 * here, rather than as a ternary at each of the four call sites — where the day
 * a third landing locale is added, three of them would be updated.
 */
/** 083 — the seller's 60s funnel overlay. Deleted by the order and lead paths. */
export function landingStatsKey(owner: bigint): string {
  return `cat:lpstats:u${owner}`;
}

function catalogLocale(l: string): Locale {
  return l === 'ar' ? Locale.ar : Locale.en;
}

/**
 * What a pending edit to an already-live page actually carries — everything
 * `save()` would otherwise write straight to the row. JSON-plain on purpose
 * (strings, not `Decimal`/`BigInt`): it sits in a `JSON` column and is applied
 * to the live row verbatim on approval, in `LandingService.applyDraft`.
 */
interface LandingDraftContent {
  slug: string;
  title: string;
  badge: string | null;
  merchantName: string;
  merchantMark: string;
  theme: unknown;
  images: unknown;
  trust: unknown;
  payments: unknown;
  details: unknown;
  reviews: unknown | null;
  editorial: unknown | null;
  flags: unknown;
  copyOverrides: unknown | null;
  footerHtml: string;
  offerEndsAt: string | null;
  freeShipping: boolean;
  pixels: unknown;
  feeProfileId: number | null;
  /** 083 — absent on drafts written before the marketer kit. */
  offers?: LandingOffer[];
  whatsapp?: string | null;
  thankYouMessage?: string | null;
}

/** The priced SKU rows a draft would replace `landing_page_skus` with. */
interface LandingDraftSku {
  skuId: string;
  merchantKey: string;
  countryId: number;
  price: string;
  compareAtPrice: string | null;
  imageIndex: number | null;
  sortOrder: number;
}

@Injectable()
export class LandingService {
  private static readonly logger = new Logger(LandingService.name);
  private static readonly NS = 'lp';
  private static readonly TTL_OWNER = 86_400;
  /** Reference tier — fees and lanes change twice a year. */
  private static readonly TTL_REF = 30 * 24 * 60 * 60;
  /** Drop-shipping starting price = (cost + operation fees) × 2, i.e. +100%. */
  private static readonly DS_SUGGEST_MULT = 2;
  /** Collision retries for the 7-digit id. Same scheme as `integrations`. */
  private static readonly ID_ATTEMPTS = 12;

  /**
   * Step 2 shows cards, not a paged table, and the owner's ruling was no
   * pagination and no result count. So the wall is here: 60 cards is roughly
   * three phone-scrolls, it is what a person will actually look through before
   * refining the search, and it bounds the query no matter what is typed.
   */
  private static readonly PICKER_LIMIT = 60;
  /** Products per picker page when the caller paginates. */
  private static readonly PICKER_PAGE = 12;

  /**
   * A product the admin set to Hidden (`availability = false`) exists only for
   * its owner. Drop-shipping only: wholesale is already limited to the
   * merchant's own SKU rows.
   */
  private static visibleTo(
    owner: bigint,
    market: LandingMarket,
  ): Prisma.ProductWhereInput {
    return market === LandingMarket.dropshipping
      ? { AND: [{ OR: [{ availability: true }, { ownerSellerId: owner }] }] }
      : {};
  }

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly auth: PrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly authz: AuthzService,
    private readonly storefront: StorefrontPublisherService,
    private readonly sellRules: SellRulesService,
    private readonly scope: MerchantScopeService,
  ) {}

  /** 127 — an ACTIVE agency's merchant set (members + itself), else null (staff use viewAll). */
  private async agencyIds(actorId: bigint): Promise<bigint[] | null> {
    const held = await this.authz.getEffectivePermissions(actorId);
    if (held.has('landing-pages.viewAll') || !held.has('landing-pages.viewAgency')) return null;
    const sc = await this.scope.resolve(
      actorId,
      { all: 'landing-pages.viewAll', agency: 'landing-pages.viewAgency', self: 'landing-pages.view' },
      held,
    );
    return sc.kind === 'agency' ? sc.ids : null;
  }

  /* ══════════════════════════════════════════════════════════════════════
   * IDENTITY & SCOPE
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Whose rows may this caller see or touch?
   *
   * Returns null for staff holding `landing-pages.viewAll` (everyone), or the
   * caller's own id for everybody else. THE ONLY PLACE this decision is made —
   * every query below takes its owner filter from here, so there is no path
   * where a forgotten `where` silently widens scope.
   */
  private async scopeFor(
    actorId: bigint,
    requestedUserId?: string | null,
  ): Promise<bigint | null> {
    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    if (!isStaff) {
      if (requestedUserId && /^\d+$/.test(requestedUserId)) {
        const ag = await this.agencyIds(actorId);
        if (ag) {
          const want = BigInt(requestedUserId);
          if (!ag.some((i) => i === want)) {
            throw AppException.notFound('That merchant no longer exists.');
          }
          return want;
        }
      }
      return actorId;
    }
    if (requestedUserId) {
      try {
        return BigInt(requestedUserId);
      } catch {
        throw AppException.validation('That merchant id is not valid.');
      }
    }
    return null;
  }

  /**
   * Which merchant a WRITE is for.
   *
   * A merchant is always himself — `merchantId` on the input is ignored rather
   * than rejected, so the field cannot be used to probe whether another account
   * exists. Staff must name one: a page with no owner has no wallet to pay and
   * no seller to call when it is rejected.
   */
  async ownerFor(
    actorId: bigint,
    requested?: string | null,
  ): Promise<bigint> {
    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    if (!isStaff) {
      // 127 — an agency may create for one of ITS merchants; otherwise "mine".
      if (requested && /^\d+$/.test(requested)) {
        const ag = await this.agencyIds(actorId);
        if (ag) {
          const want = BigInt(requested);
          if (!ag.some((i) => i === want)) {
            throw AppException.notFound('That merchant no longer exists.');
          }
          return want;
        }
      }
      return actorId;
    }
    if (!requested) {
      throw AppException.validation('Choose the merchant this page belongs to.');
    }
    let id: bigint;
    try {
      id = BigInt(requested);
    } catch {
      throw AppException.validation('That merchant id is not valid.');
    }
    const exists = await this.auth.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exists) throw AppException.validation('That merchant does not exist.');
    return id;
  }

  /* ══════════════════════════════════════════════════════════════════════
   * READ — the list
   * ══════════════════════════════════════════════════════════════════════ */

  async list(
    args: LandingListArgs,
    actorId: bigint,
  ): Promise<LandingPageListModel> {
    const owner = await this.scopeFor(actorId, args.userId);

    // 127 — an agency with no merchant picked: every row of its set, in SQL.
    if (owner === actorId && !args.userId) {
      const ag = await this.agencyIds(actorId);
      if (ag) {
        const list = await this.listFromDb(
          args,
          ag,
          await this.authz.hasAll(actorId, ['users.viewPii']),
        );
        list.rows = await this.withStats(list.rows, list.rows.map((r) => r.id), null);
        return list;
      }
    }

    // A seller's own list is small, cached whole and filtered in memory — one
    // Redis GET serves a page change. The cross-merchant list is unbounded and
    // pages in SQL. Same screen, two access patterns, stated rather than
    // blurred.
    if (owner !== null && !args.userId) {
      const all = await this.byOwner(owner);
      const paged = this.paginate(this.filterInMemory(all, args), args);
      paged.rows = await this.withStats(
        paged.rows,
        all.map((r) => r.id),
        landingStatsKey(owner),
      );
      return paged;
    }
    const list = await this.listFromDb(
      args,
      owner,
      await this.authz.hasAll(actorId, ['users.viewPii']),
    );
    list.rows = await this.withStats(
      list.rows,
      list.rows.map((r) => r.id),
      null,
    );
    return list;
  }

  /**
   * 083 — overlay the 30-day funnel onto list rows.
   *
   * NOT part of the cached owner document: that document lives 24h and is
   * invalidated by edits, while these numbers move with every visit. Two
   * indexed reads (`landing_page_stats` PK range, `idx_lead_page`) for the
   * rows actually on screen.
   *
   * CACHE: the seller's own list caches the overlay for ALL his pages for 60s
   * under `landingStatsKey(owner)` — the data genuinely changes every second,
   * so the TTL IS the freshness bound here, and 60s keeps a seller refreshing
   * his list during an ad burst at one Redis GET. The order and lead paths
   * delete the key, so a sale shows at once. Staff lists (unbounded, paged in
   * SQL) read direct, for the rows on screen only.
   */
  private async withStats(
    rows: LandingRowModel[],
    ids: string[],
    cacheKey: string | null,
  ): Promise<LandingRowModel[]> {
    if (!rows.length || !ids.length) return rows;
    const load = async () => {
      const since = new Date(Date.now() - 30 * 86_400_000);
      since.setUTCHours(0, 0, 0, 0);
      const [stats, leads] = await Promise.all([
        this.db.landingPageStat.groupBy({
          by: ['landingPageId'],
          where: { landingPageId: { in: ids }, day: { gte: since } },
          _sum: { views: true, leads: true, orders: true, revenue: true },
        }),
        this.db.landingLead.groupBy({
          by: ['landingPageId'],
          where: { landingPageId: { in: ids }, status: 'open' },
          _count: { _all: true },
        }),
      ]);
      const out: Record<string, [number, number, number, string, number]> = {};
      for (const id of ids) out[id] = [0, 0, 0, '0.00', 0];
      for (const s of stats) {
        out[s.landingPageId] = [
          s._sum.views ?? 0,
          s._sum.leads ?? 0,
          s._sum.orders ?? 0,
          (s._sum.revenue ?? new Prisma.Decimal(0)).toFixed(2),
          0,
        ];
      }
      for (const l of leads) out[l.landingPageId][4] = l._count._all;
      return out;
    };
    const map = cacheKey
      ? await this.cache.getOrLoad(cacheKey, 60, load)
      : await load();
    return rows.map((r) => {
      const s = map[r.id] ?? [0, 0, 0, '0.00', 0];
      return {
        ...r,
        views30d: s[0],
        leads30d: s[1],
        orders30d: s[2],
        revenue30d: s[3],
        openLeads: s[4],
      };
    });
  }

  private async byOwner(merchantId: bigint): Promise<LandingRowModel[]> {
    const v = await this.cache.version(LandingService.NS);
    return this.cache.getOrLoad(
      `cat:lp:v${v}:user:${merchantId}`,
      LandingService.TTL_OWNER,
      async () => {
        const rows = await this.db.landingPage.findMany({
          where: { merchantId, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          include: this.rowInclude(),
        });
        return this.mapRows(rows, /* withMerchant */ false);
      },
    );
  }

  private filterInMemory(
    rows: LandingRowModel[],
    args: LandingListArgs,
  ): LandingRowModel[] {
    const needle = args.search?.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!args.status || r.status === args.status) &&
        (!args.market || r.market === args.market) &&
        (!args.template || r.template === args.template) &&
        (!args.countryId || r.countryId === args.countryId) &&
        (!needle ||
          r.title.toLowerCase().includes(needle) ||
          r.slug.includes(needle) ||
          r.productTitle.toLowerCase().includes(needle)),
    );
  }

  private paginate(
    rows: LandingRowModel[],
    args: LandingListArgs,
  ): LandingPageListModel {
    const perPage = args.perPage;
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    // Clamp rather than serve an empty page: archiving the last row on page 3
    // must land on page 2 with rows on it, not on a blank table that reads as a
    // broken list.
    const page = Math.min(Math.max(1, args.page), totalPages);
    const slice = rows.slice((page - 1) * perPage, page * perPage);
    const from = total === 0 ? 0 : (page - 1) * perPage + 1;
    return {
      rows: slice,
      pageInfo: {
        page,
        perPage,
        total,
        totalPages,
        from,
        to: total === 0 ? 0 : from + slice.length - 1,
        clamped: page !== args.page,
      },
    };
  }

  private async listFromDb(
    args: LandingListArgs,
    owner: bigint | bigint[] | null,
    canViewPii: boolean,
  ): Promise<LandingPageListModel> {
    const needle = args.search?.trim();
    const where: Prisma.LandingPageWhereInput = {
      deletedAt: null,
      ...(owner !== null
        ? { merchantId: Array.isArray(owner) ? { in: owner } : owner }
        : {}),
      ...(args.status ? { status: args.status as never } : {}),
      ...(args.market ? { market: args.market as never } : {}),
      ...(args.template ? { template: args.template as never } : {}),
      ...(args.countryId ? { countryId: args.countryId } : {}),
      ...(needle
        ? {
            OR: [
              { title: { contains: needle } },
              { slug: { contains: needle } },
              { product: { titleEn: { contains: needle } } },
              { product: { titleAr: { contains: needle } } },
            ],
          }
        : {}),
    };

    const total = await this.db.landingPage.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / args.perPage));
    const page = Math.min(Math.max(1, args.page), totalPages);

    const rows = await this.db.landingPage.findMany({
      where,
      // Every read of this table is "newest first" behind an equality filter,
      // which is exactly the shape of `idx_lp_owner` and `idx_lp_status`.
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * args.perPage,
      take: args.perPage,
      include: this.rowInclude(),
    });

    const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
    return {
      rows: await this.mapRows(rows, /* withMerchant */ true, canViewPii),
      pageInfo: {
        page,
        perPage: args.perPage,
        total,
        totalPages,
        from,
        to: total === 0 ? 0 : from + rows.length - 1,
        clamped: page !== args.page,
      },
    };
  }

  private rowInclude() {
    return {
      product: { select: { titleEn: true, titleAr: true, thumbnail: true } },
      country: {
        select: {
          nameEn: true,
          code: true,
          flagSvg: true,
          currencyCode: true,
          currencySymbol: true,
        },
      },
      // The whole offer is three or four rows; taking `price` for all of them
      // and folding to a minimum in memory is one index range, where a
      // per-page aggregate would be one extra query per row.
      skus: { select: { price: true } },
    } satisfies Prisma.LandingPageInclude;
  }

  /**
   * Rows → API models, with the owner names resolved in ONE query.
   *
   * `merchantId` is a soft reference into the auth database, so it cannot be a
   * Prisma `include`. Batched here rather than per row: the alternative is the
   * N+1 that turns a 25-row page into 26 queries.
   *
   * `withMerchant` is false on a seller's own list — every row would carry his
   * own name, which is a column of noise, and it keeps his cached document from
   * holding a label that a rename would strand.
   */
  private async mapRows(
    rows: Array<Record<string, any>>,
    withMerchant: boolean,
    canViewPii = false,
  ): Promise<LandingRowModel[]> {
    let nameById = new Map<string, string | null>();
    if (withMerchant) {
      const ids = [...new Set(rows.map((r) => r.merchantId as bigint))];
      const users = ids.length
        ? await this.auth.user.findMany({
            where: { id: { in: ids } },
            select: { id: true, username: true },
          })
        : [];
      nameById = new Map(users.map((u) => [u.id.toString(), u.username]));
    }
    return rows.map((r) =>
      this.mapRow(r, withMerchant ? nameById : null, canViewPii),
    );
  }

  private mapRow(
    r: Record<string, any>,
    nameById: Map<string, string | null> | null,
    canViewPii = false,
  ): LandingRowModel {
    const prices: Prisma.Decimal[] = (r.skus ?? []).map(
      (s: { price: Prisma.Decimal }) => s.price,
    );
    const min = prices.length
      ? prices.reduce((a, b) => (a.lessThan(b) ? a : b))
      : null;

    return {
      id: r.id as string,
      slug: r.slug as string,
      title: r.title as string,
      status: r.status as LandingStatusGql,
      template: r.template as LandingTemplateGql,
      locale: r.locale,
      market: r.market as LandingMarket,
      productId: r.productId as number,
      // English for the dashboard label, Arabic only when there is no English
      // title — the dashboard's own chrome is picked by the viewer, but a
      // product's identity here is the one the operator recognises.
      productTitle: (r.product?.titleEn || r.product?.titleAr) ?? '',
      productThumbnail: absoluteMediaUrl(r.product?.thumbnail) ?? null,
      countryId: r.countryId as number,
      countryName: r.country?.nameEn ?? '',
      countryCode: (r.country?.code ?? '').toUpperCase(),
      flagSvg: r.country?.flagSvg ?? null,
      merchantId: nameById ? String(r.merchantId) : null,
      merchantName: nameById
        ? merchantRef(
            r.merchantId as bigint,
            nameById.get(String(r.merchantId)),
            canViewPii,
          )
        : null,
      priceFrom: min
        ? {
            amount: min.toFixed(2),
            currencyCode: r.country?.currencyCode ?? '',
            currencySymbol: r.country?.currencySymbol ?? undefined,
          }
        : null,
      ordersCount: r.ordersCount as number,
      lastOrderAt: r.lastOrderAt ? (r.lastOrderAt as Date).toISOString() : null,
      publishedAt: r.publishedAt ? (r.publishedAt as Date).toISOString() : null,
      rejectionReason: (r.rejectionReason as string | null) ?? null,
      // Only an APPROVED page has a URL that resolves. Handing a seller a link
      // to his pending page would be handing him a 404 to paste into an ad.
      publicUrl:
        r.status === 'approved' && PUBLIC_CATALOG_URL
          ? `${PUBLIC_CATALOG_URL}/lp/${r.slug as string}`
          : null,
      hasDraftPending: r.draftJson != null,
      draftRejectionReason: (r.draftRejectionReason as string | null) ?? null,
      createdAt: (r.createdAt as Date).toISOString(),
      updatedAt: (r.updatedAt as Date).toISOString(),
      // Filled by `withStats` on the list path; a single re-read row (after a
      // save) carries zeros, and the list refetch that follows corrects them.
      views30d: 0,
      leads30d: 0,
      orders30d: 0,
      revenue30d: '0.00',
      openLeads: 0,
      storeVisible: (r.storeVisible as boolean | undefined) ?? true,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * READ — one page, for the editor
   * ══════════════════════════════════════════════════════════════════════ */

  async detail(id: string, actorId: bigint): Promise<LandingDetailModel> {
    const row = await this.db.landingPage.findFirst({
      where: { id, deletedAt: null },
      include: {
        ...this.rowInclude(),
        skus: true,
        product: {
          select: {
            titleEn: true,
            titleAr: true,
            thumbnail: true,
            varieties: true,
          },
        },
      },
    });
    if (!row) throw AppException.notFound('That landing page no longer exists.');
    await this.assertOwner(row.merchantId, actorId);

    // The editor needs the OWNER back, unlike a list row (`mapRow`'s `null`
    // there is deliberate — a merchant's own list showing his own name on
    // every row is noise). Here it's the opposite: re-submitting this exact
    // edit sends `merchantId` back to `save()`, and `ownerFor` REQUIRES it from
    // staff — a null here is exactly the "merchantId must be a number string"
    // failure this comment is replacing.
    const owner = await this.auth.user.findUnique({
      where: { id: row.merchantId },
      select: { username: true },
    });

    // A pending draft is what the seller LAST TYPED and must resume from — not
    // what's live, which is what a stranger sees right now. The two only ever
    // diverge on an approved page with an edit awaiting review (see `save`).
    const draft = row.draftJson as LandingDraftContent | null;
    const draftSkus = row.draftSkusJson as LandingDraftSku[] | null;

    const priceMap = draft
      ? new Map(
          (draftSkus ?? []).map((s) => [
            s.skuId,
            {
              price: new Prisma.Decimal(s.price),
              compareAtPrice: s.compareAtPrice
                ? new Prisma.Decimal(s.compareAtPrice)
                : null,
              imageIndex: s.imageIndex,
            },
          ]),
        )
      : new Map(
          row.skus.map((s) => [
            s.skuId.toString(),
            {
              price: s.price,
              compareAtPrice: s.compareAtPrice,
              imageIndex: s.imageIndex,
            },
          ]),
        );

    const [skus, varieties] = await Promise.all([
      this.editorSkus(
        row.productId,
        row.countryId,
        row.merchantKey,
        row.locale as LandingLocaleValue,
        priceMap,
      ),
      Promise.resolve(
        parseVarieties(
          (row.product as { varieties: string | null }).varieties,
          catalogLocale(row.locale),
          LandingService.logger,
        ),
      ),
    ]);

    return {
      row: this.mapRow(
        row as unknown as Record<string, any>,
        new Map([[row.merchantId.toString(), owner?.username ?? null]]),
        await this.authz.hasAll(actorId, ['users.viewPii']),
      ),
      draftSlug: draft && draft.slug !== row.slug ? draft.slug : null,
      theme: (draft?.theme ?? row.theme) as never,
      badge: draft ? draft.badge : row.badge,
      merchantName: draft?.merchantName ?? row.merchantName,
      merchantMark: draft?.merchantMark ?? row.merchantMark,
      images: (draft?.images ?? row.images) as never,
      trust: (draft?.trust ?? row.trust) as never,
      payments: (draft?.payments ?? row.payments) as never,
      details: (draft?.details ?? row.details) as never,
      reviews: ((draft ? draft.reviews : row.reviews) as never) ?? null,
      editorial: ((draft ? draft.editorial : row.editorial) as never) ?? null,
      flags: (draft?.flags ?? row.flags) as never,
      copy: ((draft ? draft.copyOverrides : row.copyOverrides) as never) ?? null,
      footerHtml: draft?.footerHtml ?? row.footerHtml,
      offerEndsAt: draft
        ? draft.offerEndsAt
        : row.offerEndsAt
          ? row.offerEndsAt.toISOString()
          : null,
      freeShipping: draft?.freeShipping ?? row.freeShipping,
      pixels: readPixels((draft?.pixels ?? row.pixels) as never) as never,
      feeProfileId: draft ? draft.feeProfileId : row.feeProfileId,
      currencyCode: (row as never as { country: { currencyCode: string } })
        .country.currencyCode,
      currencySymbol:
        (row as never as { country: { currencySymbol: string | null } }).country
          .currencySymbol ?? null,
      skus,
      varieties,
      offers: draft ? (draft.offers ?? []) : readOffers(row.offers),
      whatsapp: draft ? (draft.whatsapp ?? null) : row.whatsapp,
      thankYouMessage: draft ? (draft.thankYouMessage ?? null) : row.thankYouMessage,
    };
  }

  /**
   * NOT FOUND, never FORBIDDEN. "Forbidden" confirms the row exists, which
   * turns the id space into an oracle for enumerating other sellers' pages —
   * and their slugs are ad destinations worth money. The caller learns exactly
   * what a non-existent id would tell them.
   */
  private async assertOwner(rowOwner: bigint, actorId: bigint): Promise<void> {
    if (rowOwner === actorId) return;
    if (await this.authz.hasAny(actorId, ['landing-pages.viewAll'])) return;
    const ag = await this.agencyIds(actorId);
    if (ag?.some((i) => i === rowOwner)) return;
    throw AppException.notFound('That landing page no longer exists.');
  }

  /* ══════════════════════════════════════════════════════════════════════
   * STEP 2 — the product picker
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * The cards the seller chooses from.
   *
   * SERVER-FILTERED, not a client filter over "all products": the legal set is
   * the intersection of market, country, ownership and approval status, and
   * only the server can be trusted to compute it. Bounded by `PICKER_LIMIT`
   * because it feeds a card wall, not an export.
   *
   * Optional pagination by PRODUCT (one product may yield several country
   * cards). One extra row tells `hasMore`, so there is still no `COUNT(*)`.
   */
  async productSearch(
    args: LandingProductSearchArgs,
    actorId: bigint,
  ): Promise<LandingProductCardModel[]> {
    const owner = await this.ownerFor(actorId, args.merchantId);
    const merchantKey =
      args.market === LandingMarket.dropshipping ? 0n : owner;
    const needle = args.search?.trim();

    // The SKU is the unit that carries market and ownership (012), so the
    // product filter is expressed as "has at least one SKU I may sell". A
    // product-level predicate could not tell "our drop-shipping stock of X"
    // from "his wholesale stock of X".
    const skuWhere: Prisma.ProductSkuWhereInput = {
      deletedAt: null,
      active: true,
      merchantKey,
      saleType:
        args.market === LandingMarket.dropshipping
          ? 'dropshipping'
          : 'wholesale',
      ...(args.countryId ? { countryId: args.countryId } : {}),
    };

    const size = args.page
      ? LandingService.PICKER_PAGE
      : LandingService.PICKER_LIMIT;
    const rows = await this.db.product.findMany({
      where: {
        ...LandingService.visibleTo(owner, args.market),
        deletedAt: null,
        // The approval gate. A page may only be built on a product that is
        // itself cleared for sale — otherwise approving the page would publish
        // a product the catalogue has not approved.
        status: 'accepted_admin',
        ...(args.categoryId ? { categoryId: args.categoryId } : {}),
        ...(args.market === LandingMarket.dropshipping
          ? { isDropshipping: true }
          : { isWholesale: true }),
        ...(needle
          ? {
              OR: [
                { titleEn: { contains: needle } },
                { titleAr: { contains: needle } },
                { descriptionEn: { contains: needle } },
                { descriptionAr: { contains: needle } },
                { product_skus: { some: { ...skuWhere, skuList: { code: { contains: needle } } } } },
              ],
            }
          : {}),
        product_skus: { some: skuWhere },
      },
      // Newest first, which is what the owner asked for when nothing is typed —
      // and staying on one ordering means the search result and the idle list
      // are the same query with one predicate more.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: ((args.page ?? 1) - 1) * size,
      take: size + 1,
      select: {
        id: true,
        slug: true,
        titleEn: true,
        titleAr: true,
        thumbnail: true,
        badge: true,
        showPrice: true,
        product_skus: {
          where: skuWhere,
          select: {
            countryId: true,
            traderPrice: true,
            virtualStock: true,
            onRequest: true,
            showPrice: true,
          },
        },
      },
    });

    const hasMore = rows.length > size;
    const products = rows.slice(0, size);

    const [fees, rules, countries] = await Promise.all([
      this.countryFees(),
      this.sellRules.all(),
      this.countryIndex(),
    ]);

    const cards: LandingProductCardModel[] = [];
    for (const p of products) {
      // A product may be offered into several countries. The card is per
      // (product, country) so the price on it is a real price and not an
      // average of three currencies — which is why "All countries" returns MORE
      // cards rather than vaguer ones.
      const byCountry = new Map<number, typeof p.product_skus>();
      for (const s of p.product_skus) {
        const list = byCountry.get(s.countryId) ?? [];
        list.push(s);
        byCountry.set(s.countryId, list);
      }

      for (const [countryId, skus] of byCountry) {
        const country = countries.get(countryId);
        if (!country) continue;

        const cheapest = skus.reduce<Prisma.Decimal | null>(
          (min, s) =>
            s.traderPrice && (!min || s.traderPrice.lessThan(min))
              ? s.traderPrice
              : min,
          null,
        );
        const inStock = skus.some((s) => !s.onRequest && s.virtualStock > 0);

        // 017: the SKU's own flag overrides the product's. `false` anywhere
        // means "contact our Account Managers" and no number is published.
        const hidden =
          skus.some((s) => s.showPrice === false) || p.showPrice === false;

        const money = (d: Prisma.Decimal) => ({
          amount: d.toFixed(2),
          currencyCode: country.currencyCode,
          currencySymbol: country.currencySymbol ?? undefined,
        });

        let traderPrice = null as ReturnType<typeof money> | null;
        let suggested = null as ReturnType<typeof money> | null;
        let commission = null as ReturnType<typeof money> | null;

        if (cheapest && !hidden) {
          traderPrice = money(cheapest);
          const fee = fees.get(countryId);
          // Cost to door — what the seller is actually out per unit before he
          // has sold anything. Delivery + call-center, exactly as the product
          // page computes it.
          const landed = fee ? cheapest.add(fee.total) : cheapest;
          const auto = SellRulesService.derive(rules[countryId], cheapest)
            .autoFill;
          // The 035 auto-fill is the platform's stated suggested price where a
          // margin profile exists; the markup band is the older per-country
          // fallback. Both are configured numbers — neither is invented here.
          const band = fee
            ? landed.times(fee.minBp).dividedBy(10000).toDecimalPlaces(2)
            : null;
          // Drop-shipping: cost + operation fees, +100% (same rule as the editor).
          const suggestedDec =
            args.market === LandingMarket.dropshipping && fee
              ? landed.times(LandingService.DS_SUGGEST_MULT)
              : (auto ?? band);
          if (suggestedDec) {
            suggested = money(suggestedDec);
            if (args.market === LandingMarket.dropshipping) {
              const keep = suggestedDec.minus(landed);
              // A negative "commission" is a mispriced country, not a number to
              // show a seller as an earning. Omitted, and loud in the log.
              if (keep.greaterThan(0)) {
                commission = money(keep);
              } else {
                LandingService.logger.warn(
                  `Suggested price is at or below cost to door for product ${p.id} in country ${countryId}`,
                );
              }
            }
          }
        }

        cards.push({
          id: p.id,
          slug: p.slug,
          title: p.titleEn || p.titleAr,
          thumbnail: absoluteMediaUrl(p.thumbnail) ?? null,
          badge: p.badge ?? null,
          countryId,
          countryCode: country.code.toUpperCase(),
          countryName: country.nameEn,
          flagSvg: country.flagSvg,
          skuCount: skus.length,
          inStock,
          traderPrice,
          suggestedPrice: suggested,
          commission,
          priceOnRequest: hidden,
          hasMore,
        });
      }
    }

    return args.page ? cards : cards.slice(0, LandingService.PICKER_LIMIT);
  }

  /* ══════════════════════════════════════════════════════════════════════
   * STEP 4 — the seed
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * A whole page, pre-filled from the product, ready for the seller to edit.
   *
   * A QUERY and not a client-side assembly, and that is a boundary decision:
   * the seed reads trader prices, floors and fee profiles. Shipping the raw
   * catalogue rows to a browser so it could derive the same defaults would put
   * every seller's cost basis in a network tab.
   */
  async seed(args: LandingSeedArgs, actorId: bigint): Promise<LandingSeedModel> {
    const owner = await this.ownerFor(actorId, args.merchantId);
    const merchantKey =
      args.market === LandingMarket.dropshipping ? 0n : owner;
    const locale = args.locale as LandingLocaleValue;

    const product = await this.db.product.findFirst({
      where: {
        id: args.productId,
        deletedAt: null,
        status: 'accepted_admin',
        ...LandingService.visibleTo(owner, args.market),
      },
      select: {
        id: true,
        slug: true,
        titleAr: true,
        titleEn: true,
        descriptionAr: true,
        descriptionEn: true,
        details: true,
        varieties: true,
        thumbnail: true,
        images: true,
        badge: true,
      },
    });
    if (!product) {
      throw AppException.validation('That product is not available to sell.');
    }

    const countries = await this.offeredCountries(
      args.productId,
      merchantKey,
      args.market,
    );
    if (!countries.length) {
      throw AppException.validation(
        'This product has no sellable stock in any country you can sell into.',
      );
    }
    const country =
      countries.find((c) => c.id === args.countryId) ?? countries[0];

    const [profile, lane, skus] = await Promise.all([
      this.auth.user.findUnique({
        where: { id: owner },
        select: { username: true },
      }),
      this.laneFor(args.productId, country.id),
      this.editorSkus(args.productId, country.id, merchantKey, locale, null),
    ]);

    const merchantName = (profile?.username ?? '').trim() || 'Store';
    const freeShipping = true;
    const title = locale === 'ar' ? product.titleAr : product.titleEn;
    const description =
      locale === 'ar' ? product.descriptionAr : product.descriptionEn;

    // The image list is the product's gallery, MEASURED. An image whose size
    // cannot be read is dropped from the seed rather than seeded with a guess —
    // the seller sees a shorter gallery and can re-upload, which is a visible
    // problem instead of a silent layout shift on his ad traffic.
    const images = await this.measureImages(
      parseImages(product.images, product.thumbnail).map((url) => ({
        url,
        alt: title,
      })),
      /* strict */ false,
    );

    return {
      // The product's own slug is the starting suggestion. `slugify(title)`
      // collapses to '' on an Arabic title, and the catalogue already
      // guarantees a URL-safe slug per product — so this falls back to the one
      // that is known to work rather than to an empty box.
      slug: slugify(title) || product.slug,
      title,
      badge: product.badge ?? null,
      merchantName,
      merchantMark: markFrom(merchantName),
      theme: DEFAULT_THEME,
      images,
      trust: defaultTrust(locale, lane, freeShipping) as never,
      payments: defaultPayments(locale) as never,
      details: defaultDetails(
        locale,
        description,
        parseSpecs(product.details, catalogLocale(locale), LandingService.logger),
      ) as never,
      // Seeded null for `card` and `flyer` — they never read it — and null for
      // `editorial` too, because its content (a note pyramid, a movement) is
      // exactly the structured claim nobody can invent for a seller.
      editorial: null,
      flags: defaultFlags(args.template as LandingTemplateValue),
      footerHtml: '',
      freeShipping,
      currencyCode: country.currencyCode,
      currencySymbol: country.currencySymbol,
      feeProfileId: null,
      skus,
      varieties: parseVarieties(
        product.varieties,
        catalogLocale(locale),
        LandingService.logger,
      ),
      countries: countries.map((c) => ({
        id: c.id,
        name: c.nameEn,
        code: c.code.toUpperCase(),
        flagSvg: c.flagSvg,
        currencyCode: c.currencyCode,
      })) satisfies LandingCountryOptionModel[],
    };
  }

  /**
   * The priceable rows for one (product, country, pool), with the platform's
   * floor and suggestion beside each.
   *
   * `existing` carries what the seller has already saved, so an EDIT shows his
   * numbers and a CREATE shows the auto-fill. One method for both, because two
   * would drift the moment a floor rule changed.
   */
  private async editorSkus(
    productId: number,
    countryId: number,
    merchantKey: bigint,
    locale: LandingLocaleValue,
    existing: Map<
      string,
      {
        price: Prisma.Decimal;
        compareAtPrice: Prisma.Decimal | null;
        imageIndex: number | null;
      }
    > | null,
  ): Promise<LandingEditorSkuModel[]> {
    const rows = await this.db.productSku.findMany({
      where: {
        productId,
        countryId,
        merchantKey,
        active: true,
        deletedAt: null,
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        skuList: { select: { code: true } },
        varietyKey: true,
        traderPrice: true,
        virtualStock: true,
        onRequest: true,
      },
    });

    const [fees, rules] = await Promise.all([
      this.countryFees(),
      this.sellRules.all(),
    ]);
    const fee = fees.get(countryId);
    const isDropshipPool = merchantKey === 0n;

    return rows.map((s) => {
      const saved = existing?.get(s.id.toString());
      const trader = s.traderPrice;
      // Drop-shipping (pool 0): the floor is cost + operation fees (delivery +
      // call centre) and the starting price is that floor +100%. Wholesale keeps
      // the 035 margin-profile rules — the goods are already the seller's.
      const dsFloor =
        isDropshipPool && trader && fee ? trader.add(fee.total) : null;
      const bounds = dsFloor
        ? {
            floor: dsFloor,
            autoFill: dsFloor.times(LandingService.DS_SUGGEST_MULT),
          }
        : trader
          ? SellRulesService.derive(rules[countryId], trader)
          : { floor: null, autoFill: null };

      const landed = trader && fee ? trader.add(fee.total) : trader;
      const bandMin =
        landed && fee
          ? landed.times(fee.minBp).dividedBy(10000).toDecimalPlaces(2)
          : null;
      const bandMax =
        landed && fee
          ? landed.times(fee.maxBp).dividedBy(10000).toDecimalPlaces(2)
          : null;

      // The starting number, in order of how much we actually know:
      //   1. what he already saved for this page
      //   2. the country's configured auto-fill (035)
      //   3. the bottom of the published markup band
      //   4. nothing — an EMPTY box he has to fill, which is the honest state
      //      for a services product the platform publishes no price for. The
      //      wizard requires it before the step completes.
      const start = saved?.price ?? bounds.autoFill ?? bandMin ?? null;

      return {
        skuId: s.id.toString(),
        code: s.skuList.code,
        varietyKey: s.varietyKey,
        varietyLabel: parseVarietyKey(s.varietyKey)
          .map((sel) => sel.value)
          .join(' · '),
        price: start ? start.toFixed(2) : '',
        compareAtPrice: saved?.compareAtPrice
          ? saved.compareAtPrice.toFixed(2)
          : null,
        imageIndex: saved?.imageIndex ?? null,
        stock: s.onRequest ? 0 : s.virtualStock,
        inStock: !s.onRequest && s.virtualStock > 0,
        suggestedMin: bounds.autoFill
          ? bounds.autoFill.toFixed(2)
          : (bandMin?.toFixed(2) ?? null),
        suggestedMax: bandMax ? bandMax.toFixed(2) : null,
        floor: bounds.floor ? bounds.floor.toFixed(2) : null,
      };
    });
  }

  /* ══════════════════════════════════════════════════════════════════════
   * REFERENCE READS (cached, reference tier — §5.1)
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Country / category options for the product picker's two selects.
   * Merchant-safe: names + ids of ACTIVE rows only (the admin list queries need
   * `countries.view` / `categories.view`, which sellers do not hold — that was
   * why the dropdowns came up empty for them).
   * CACHE: key `cat:lp:picker-filters`, reference tier TTL, flushed with the
   * `lp` namespace bump; reference data changes rarely.
   */
  async pickerFilters(): Promise<{
    countries: Array<{ id: number; name: string }>;
    categories: Array<{ id: number; name: string }>;
  }> {
    return this.cache.getOrLoad('cat:lp:picker-filters', LandingService.TTL_REF, async () => {
      const [countries, categories] = await Promise.all([
        this.db.country.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: { id: true, nameEn: true, nameAr: true },
        }),
        this.db.category.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          select: { id: true, nameEn: true, nameAr: true },
        }),
      ]);
      const pick = (r: { id: number; nameEn: string; nameAr: string }) => ({
        id: r.id,
        name: r.nameEn || r.nameAr,
      });
      return { countries: countries.map(pick), categories: categories.map(pick) };
    });
  }

  private async countryFees(): Promise<
    Map<number, { total: Prisma.Decimal; minBp: number; maxBp: number }>
  > {
    const raw = await this.cache.getOrLoad(
      'cat:lp:fees',
      LandingService.TTL_REF,
      async () => {
        const rows = await this.db.countryFee.findMany({
          where: { deletedAt: null },
          select: {
            countryId: true,
            deliveryFee: true,
            callcenterFee: true,
            markupMinBp: true,
            markupMaxBp: true,
          },
        });
        // Strings, not Decimal: `JSON.stringify` turns a decimal.js instance
        // into `{"s":1,"e":2,"d":[130]}` and what comes back out of Redis is
        // not what went in. Same rule, same reason, as SellRulesService.
        return rows.map((r) => ({
          countryId: r.countryId,
          total: r.deliveryFee.add(r.callcenterFee).toFixed(2),
          minBp: r.markupMinBp,
          maxBp: r.markupMaxBp,
        }));
      },
    );
    return new Map(
      raw.map((r) => [
        r.countryId,
        {
          total: new Prisma.Decimal(r.total),
          minBp: r.minBp,
          maxBp: r.maxBp,
        },
      ]),
    );
  }

  private async countryIndex(): Promise<
    Map<
      number,
      {
        id: number;
        code: string;
        nameEn: string;
        flagSvg: string | null;
        currencyCode: string;
        currencySymbol: string | null;
      }
    >
  > {
    const rows = await this.cache.getOrLoad(
      'cat:lp:countries',
      LandingService.TTL_REF,
      () =>
        this.db.country.findMany({
          where: { deletedAt: null },
          select: {
            id: true,
            code: true,
            nameEn: true,
            flagSvg: true,
            currencyCode: true,
            currencySymbol: true,
          },
        }),
    );
    return new Map(rows.map((c) => [c.id, c]));
  }

  /**
   * The dispatch / delivery window for the route this product actually travels.
   *
   * Returns empty strings when no lane row covers it, and the trust strip then
   * omits the line entirely — see `defaultTrust`. A page must not promise a
   * delivery window nobody configured.
   */
  private async laneFor(
    productId: number,
    countryId: number,
  ): Promise<{ dispatchDays: string | null; deliveryDays: string | null }> {
    const offer = await this.db.productCountryOffer.findFirst({
      where: { productId, countryId, deletedAt: null },
      select: { shipsFromCountryId: true },
    });
    if (!offer) return { dispatchDays: null, deliveryDays: null };

    const lane = await this.db.shippingLane.findFirst({
      where: {
        fromCountryId: offer.shipsFromCountryId,
        toCountryId: countryId,
        active: true,
        deletedAt: null,
      },
      select: {
        dispatchMinDays: true,
        dispatchMaxDays: true,
        deliveryMinDays: true,
        deliveryMaxDays: true,
      },
    });
    if (!lane) return { dispatchDays: null, deliveryDays: null };

    const range = (min: number, max: number) =>
      min === max ? String(max) : `${min}–${max}`;
    return {
      dispatchDays: range(lane.dispatchMinDays, lane.dispatchMaxDays),
      deliveryDays: range(lane.deliveryMinDays, lane.deliveryMaxDays),
    };
  }

  /** Which countries this product can actually be sold into, in this pool. */
  private async offeredCountries(
    productId: number,
    merchantKey: bigint,
    market: LandingMarket,
  ) {
    const rows = await this.db.productSku.findMany({
      where: {
        productId,
        merchantKey,
        active: true,
        deletedAt: null,
        saleType:
          market === LandingMarket.dropshipping ? 'dropshipping' : 'wholesale',
      },
      select: { countryId: true },
      distinct: ['countryId'],
    });
    const index = await this.countryIndex();
    return rows
      .map((r) => index.get(r.countryId))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  }

  /* ══════════════════════════════════════════════════════════════════════
   * WRITE
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Create or update, in ONE transaction.
   *
   * The page and its priced SKUs land together or not at all. A page whose row
   * committed and whose prices did not is a live URL with nothing buyable on
   * it, and a client making two calls produces exactly that the first time the
   * second one times out.
   */
  async save(
    input: SaveLandingPageInput,
    actorId: bigint,
  ): Promise<LandingRowModel> {
    const owner = await this.ownerFor(actorId, input.merchantId);
    const merchantKey =
      input.market === LandingMarket.dropshipping ? 0n : owner;

    const existing = input.id
      ? await this.db.landingPage.findFirst({
          where: { id: input.id, deletedAt: null },
          select: {
            id: true,
            merchantId: true,
            status: true,
            slug: true,
            publishedAt: true,
            title: true,
          },
        })
      : null;
    if (input.id && !existing) {
      throw AppException.notFound('That landing page no longer exists.');
    }
    if (existing) await this.assertOwner(existing.merchantId, actorId);

    // ── The URL ──────────────────────────────────────────────────────────
    let slug: string;
    try {
      slug = assertSlug(input.slug);
    } catch (e) {
      if (e instanceof SlugError) throw AppException.validation(e.message);
      throw e;
    }
    // A NEW page whose slug is taken (by ANY seller — the URL space is global)
    // gets the next free `-2`, `-3`… instead of an error the seller can do
    // nothing useful about. Editing an existing page keeps the strict check: its
    // URL may already carry traffic and must never change behind his back.
    if (existing) {
      await this.assertSlugFree(slug, existing.id);
    } else {
      slug = await this.firstFreeSlug(slug);
    }

    // ── The product, the country, the pool ───────────────────────────────
    const product = await this.db.product.findFirst({
      where: {
        id: input.productId,
        deletedAt: null,
        status: 'accepted_admin',
        ...LandingService.visibleTo(owner, input.market),
      },
      select: { id: true, titleEn: true, titleAr: true },
    });
    if (!product) {
      throw AppException.validation('That product is not available to sell.');
    }

    const allowed = await this.db.productSku.findMany({
      where: {
        productId: input.productId,
        countryId: input.countryId,
        merchantKey,
        active: true,
        deletedAt: null,
        saleType:
          input.market === LandingMarket.dropshipping
            ? 'dropshipping'
            : 'wholesale',
      },
      select: { id: true, traderPrice: true },
    });
    if (!allowed.length) {
      throw AppException.validation(
        'This product has no sellable stock in that country.',
      );
    }

    const feeProfileId = await this.resolveFeeProfile(
      input.market,
      input.feeProfileId ?? null,
      input.countryId,
    );

    // ── Content ──────────────────────────────────────────────────────────
    const images = await this.measureImages(input.images, /* strict */ true);
    if (!images.length) {
      throw AppException.validation('A landing page needs at least one photo.');
    }

    const { rows: priced, maxFloor } = await this.buildSkuRows(
      input,
      allowed,
      images.length,
      merchantKey,
      input.countryId,
    );

    // 083 — the quantity ladder and the contact line, validated against the
    // prices just accepted (same floors, same rounding as the order path).
    let offers: LandingOffer[];
    let whatsapp: string | null;
    try {
      offers = assertOffers(
        input.offers,
        priced.map((p) => p.price),
        maxFloor,
      );
      whatsapp = normaliseWhatsapp(input.whatsapp);
    } catch (e) {
      if (e instanceof OfferError) throw AppException.validation(e.message);
      throw e;
    }
    const thankYouMessage = input.thankYouMessage?.trim() || null;

    let pixels;
    try {
      pixels = assertPixels(input.pixels);
    } catch (e) {
      if (e instanceof PixelError) throw AppException.validation(e.message);
      throw e;
    }

    const trust = input.trust.map((t) => {
      if (!isLandingIcon(t.icon)) {
        throw AppException.validation(`Unknown icon: ${t.icon}`);
      }
      return { icon: t.icon, title: t.title, sub: t.sub };
    });
    const details = input.details.map((d) => {
      if (!isLandingIcon(d.icon)) {
        throw AppException.validation(`Unknown icon: ${d.icon}`);
      }
      return { icon: d.icon, title: d.title, html: this.clean(d.html) };
    });

    // ── The review gate ──────────────────────────────────────────────────
    // 114 — a store marked "full access" publishes its own merchant's saves
    // without review. Read fresh on every save (one PK-unique lookup), so a
    // revoke applies to the very next save.
    const store = await this.db.merchantStore.findFirst({
      where: { merchantId: owner, OR: [{ countryId: input.countryId }, { countryId: null }] },
      select: { trusted: true, active: true },
    });
    const mayPublish =
      (await this.authz.hasAny(actorId, ['landing-pages.publish'])) ||
      Boolean(store?.trusted && store.active);
    if (input.publish && !mayPublish) {
      // Refused, never silently downgraded: a seller who believes he published
      // and did not is a seller pointing an ad budget at a 404.
      throw AppException.forbidden(
        'You can send a landing page for review, but not publish it yourself.',
      );
    }
    const now = new Date();

    // ── An edit to an ALREADY-LIVE page ───────────────────────────────────
    //
    // Everything above this line is validation shared by every save. Below it,
    // an edit to a page that is already `approved` — and that a caller may not
    // (or chose not to) publish straight through — takes a DIFFERENT path: it
    // never touches the live columns or `landing_page_skus` at all. It lands in
    // `draft_json` / `draft_skus_json`, and the page keeps serving exactly what
    // is public right now until a reviewer approves the draft (`review()`).
    //
    // A fresh page, an edit to a page still `pending`/`rejected` (nothing LIVE
    // to protect yet), and a direct publish by someone holding
    // `landing-pages.publish` all skip this and fall through to the normal
    // commit below.
    if (existing && existing.status === 'approved' && !(input.publish && mayPublish)) {
      const draft: LandingDraftContent = {
        slug,
        title: input.title.trim(),
        badge: input.badge?.trim() || null,
        merchantName: input.merchantName.trim(),
        merchantMark: input.merchantMark.trim() || markFrom(input.merchantName),
        theme: input.theme,
        images,
        trust,
        payments: input.payments,
        details,
        reviews: input.reviews ?? null,
        editorial:
          input.template === LandingTemplateGql.editorial
            ? (input.editorial ?? null)
            : null,
        flags: input.flags,
        copyOverrides: input.copy ?? null,
        footerHtml: this.clean(input.footerHtml ?? ''),
        offerEndsAt: input.offerEndsAt ?? null,
        freeShipping: input.freeShipping,
        pixels,
        feeProfileId,
        offers,
        whatsapp,
        thankYouMessage,
      };
      if (draft.offerEndsAt && new Date(draft.offerEndsAt).getTime() <= now.getTime()) {
        throw AppException.validation(
          'The offer countdown has to end in the future.',
        );
      }
      const draftSkus: LandingDraftSku[] = priced.map((p) => ({
        skuId: p.skuId.toString(),
        merchantKey: p.merchantKey.toString(),
        countryId: p.countryId,
        price: p.price.toFixed(2),
        compareAtPrice: p.compareAtPrice ? p.compareAtPrice.toFixed(2) : null,
        imageIndex: p.imageIndex,
        sortOrder: p.sortOrder,
      }));

      await this.db.landingPage.update({
        where: { id: existing.id },
        data: {
          draftJson: draft as never,
          draftSkusJson: draftSkus as never,
          draftSubmittedAt: now,
          draftRejectionReason: null,
        },
      });

      // The live page did not change — only the seller's own list needs to
      // know a draft now exists. No storefront publish: nothing a visitor sees
      // is different, and forcing a revalidation of a URL that has not changed
      // would be pure waste on a page under paid traffic.
      await this.cache.bumpVersion(LandingService.NS);

      this.activity.record({
        action: 'landing_page.draft_submitted',
        entityType: 'landingPage',
        entityId: existing.id,
        entityLabel: draft.title,
        summary: `Submitted an edit to /lp/${existing.slug} for review — the page stays live`,
        actorId,
      });

      return this.freshRow(existing.id);
    }

    const status = input.publish ? 'approved' : 'pending';

    const data = {
      merchantId: owner,
      merchantKey,
      createdBy: actorId,
      market: input.market as never,
      productId: input.productId,
      countryId: input.countryId,
      feeProfileId,
      slug,
      template: input.template as never,
      locale: input.locale as never,
      status: status as never,
      title: input.title.trim(),
      badge: input.badge?.trim() || null,
      merchantName: input.merchantName.trim(),
      merchantMark: input.merchantMark.trim() || markFrom(input.merchantName),
      theme: input.theme as never,
      images: images as never,
      trust: trust as never,
      payments: input.payments as never,
      details: details as never,
      reviews: (input.reviews ?? null) as never,
      editorial:
        input.template === LandingTemplateGql.editorial
          ? ((input.editorial ?? null) as never)
          : // Refused for the other two templates rather than stored and
            // ignored: a column that holds content nothing renders is a column
            // somebody will later "fix" by rendering it.
            (null as never),
      flags: input.flags as never,
      copyOverrides: (input.copy ?? null) as never,
      footerHtml: this.clean(input.footerHtml ?? ''),
      offerEndsAt: input.offerEndsAt ? new Date(input.offerEndsAt) : null,
      freeShipping: input.freeShipping,
      pixels: pixels as never,
      offers: (offers.length ? offers : null) as never,
      whatsapp,
      thankYouMessage,
      submittedAt: now,
      // Cleared on every save. A rejection reason left standing beside a page
      // the seller has since fixed reads as a fresh rejection.
      rejectionReason: null,
      // This IS the authoritative content now — a draft sitting underneath it
      // (a staff member publishing straight through while one was pending, or
      // any other path that reaches here on a page that had one) would be
      // stale the instant this write commits.
      draftJson: null as never,
      draftSkusJson: null as never,
      draftSubmittedAt: null,
      draftRejectionReason: null,
      ...(status === 'approved'
        ? {
            reviewedBy: actorId,
            reviewedAt: now,
            // FIRST publication, kept across later send-backs — it is what says
            // whether this URL has already been indexed and already spent
            // money.
            publishedAt: existing?.publishedAt ?? now,
          }
        : { reviewedBy: null, reviewedAt: null }),
    };

    if (data.offerEndsAt && data.offerEndsAt.getTime() <= now.getTime()) {
      throw AppException.validation(
        'The offer countdown has to end in the future.',
      );
    }

    const id = existing?.id ?? (await this.newId());

    await this.db.$transaction(async (tx) => {
      if (existing) {
        await tx.landingPage.update({ where: { id }, data });
        // REPLACE, not merge: the wizard sends the whole SKU set, and a merge
        // would leave a variety the seller removed still buyable at its old
        // price. Inside the transaction, so there is no instant where the page
        // exists with no prices.
        await tx.landingPageSku.deleteMany({ where: { landingPageId: id } });
      } else {
        await tx.landingPage.create({ data: { id, ...data } });
      }
      await tx.landingPageSku.createMany({
        data: priced.map((p) => ({ ...p, landingPageId: id })),
      });
    });

    await this.afterWrite();

    this.activity.record({
      action: existing ? 'landing_page.updated' : 'landing_page.created',
      entityType: 'landingPage',
      entityId: id,
      entityLabel: data.title,
      summary: existing
        ? status === 'approved'
          ? `Published landing page /lp/${slug}`
          : `Edited landing page /lp/${slug} — back to review`
        : `Created landing page /lp/${slug}`,
      actorId,
    });

    return this.freshRow(id);
  }

  /**
   * 083 — clone a page, to A/B test a second angle on the same offer.
   *
   * The copy is a NEW page in every sense that matters: its own id, a fresh
   * slug, zero orders, never published — and `pending`, because a copy is new
   * content on a new URL and goes through the same review as any other page.
   * It copies the LIVE content (what was approved), never a pending draft,
   * which has not been reviewed by anyone.
   */
  async duplicate(id: string, actorId: bigint): Promise<LandingRowModel> {
    const src = await this.db.landingPage.findFirst({
      where: { id, deletedAt: null },
      include: { skus: true },
    });
    if (!src) throw AppException.notFound('That landing page no longer exists.');
    await this.assertOwner(src.merchantId, actorId);

    const base = `${src.slug.slice(0, 140)}-copy`;
    let slug = base;
    for (let n = 2; ; n++) {
      const clash = await this.db.landingPage.findFirst({
        where: { slug, deletedAt: null },
        select: { id: true },
      });
      if (!clash) break;
      if (n > 50) throw AppException.conflict('Could not find a free address for the copy.');
      slug = `${base}-${n}`;
    }

    const newId = await this.newId();
    const now = new Date();
    const {
      id: _id,
      skus,
      slug: _slug,
      status: _status,
      createdAt: _c,
      updatedAt: _u,
      deletedKey: _dk,
      ...rest
    } = src;
    await this.db.$transaction(async (tx) => {
      await tx.landingPage.create({
        data: {
          ...(rest as never as Prisma.LandingPageUncheckedCreateInput),
          id: newId,
          slug,
          title: `${src.title.slice(0, 190)} (2)`,
          status: 'pending',
          createdBy: actorId,
          submittedAt: now,
          reviewedBy: null,
          reviewedAt: null,
          rejectionReason: null,
          publishedAt: null,
          ordersCount: 0,
          lastOrderAt: null,
          draftJson: Prisma.DbNull,
          draftSkusJson: Prisma.DbNull,
          draftSubmittedAt: null,
          draftRejectionReason: null,
          deletedAt: null,
          deletedBy: null,
          deletedBatch: null,
          // Prisma hands JSON columns back as values; NULL ones must go back in
          // as the DbNull sentinel, not as `null`.
          reviews: src.reviews ?? Prisma.DbNull,
          editorial: src.editorial ?? Prisma.DbNull,
          copyOverrides: src.copyOverrides ?? Prisma.DbNull,
          offers: src.offers ?? Prisma.DbNull,
        } as Prisma.LandingPageUncheckedCreateInput,
      });
      await tx.landingPageSku.createMany({
        data: skus.map(({ createdAt: _sc, ...s }) => ({ ...s, landingPageId: newId })),
      });
    });

    await this.afterWrite();
    this.activity.record({
      action: 'landing_page.created',
      entityType: 'landingPage',
      entityId: newId,
      entityLabel: src.title,
      summary: `Duplicated /lp/${src.slug} as /lp/${slug}`,
      actorId,
    });
    return this.freshRow(newId);
  }

  /** Re-reads one row for the response shape every write here returns. */
  private async freshRow(id: string): Promise<LandingRowModel> {
    const row = await this.db.landingPage.findUniqueOrThrow({
      where: { id },
      include: this.rowInclude(),
    });
    return this.mapRow(row as unknown as Record<string, any>, null);
  }

  /**
   * Approve or reject.
   *
   * The two are one mutation because they are one decision with two outcomes,
   * and because the invariants (`ck_lp_rejected`, the publish stamp) have to be
   * applied together or not at all.
   */
  async review(
    input: ReviewLandingPageInput,
    actorId: bigint,
  ): Promise<LandingRowModel> {
    if (input.status === LandingStatusGql.pending) {
      throw AppException.validation(
        'Use “Send back to review” to move a page to pending.',
      );
    }
    const reason = input.reason?.trim() || null;
    if (input.status === LandingStatusGql.rejected && !reason) {
      // The database refuses this too (`ck_lp_rejected`). Caught here so the
      // seller gets a sentence instead of a constraint name.
      throw AppException.validation('Tell the seller why it was rejected.');
    }

    const row = await this.db.landingPage.findFirst({
      where: { id: input.id, deletedAt: null },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        publishedAt: true,
        draftJson: true,
        draftSkusJson: true,
      },
    });
    if (!row) throw AppException.notFound('That landing page no longer exists.');

    // An ALREADY-LIVE page has nothing left for this mutation to do to the row
    // itself — that door only opens once, at first approval. What it CAN carry
    // is a pending edit, and reviewing that is a different act entirely: reject
    // it and the page keeps running exactly as it is; approve it and the draft
    // replaces what's live, atomically, with the page never once going dark.
    if (row.status === 'approved') {
      return this.reviewDraft(row, input.status, reason, actorId);
    }

    const now = new Date();
    await this.db.landingPage.update({
      where: { id: row.id },
      data: {
        status: input.status as never,
        rejectionReason: input.status === LandingStatusGql.rejected ? reason : null,
        reviewedBy: actorId,
        reviewedAt: now,
        ...(input.status === LandingStatusGql.approved
          ? { publishedAt: row.publishedAt ?? now }
          : {}),
      },
    });

    await this.afterWrite();
    this.activity.record({
      action:
        input.status === LandingStatusGql.approved
          ? 'landing_page.approved'
          : 'landing_page.rejected',
      entityType: 'landingPage',
      entityId: row.id,
      entityLabel: row.title,
      summary:
        input.status === LandingStatusGql.approved
          ? `Approved /lp/${row.slug}`
          : `Rejected /lp/${row.slug} — ${reason ?? ''}`,
      actorId,
    });

    return this.freshRow(row.id);
  }

  /**
   * Approve or reject a PENDING EDIT to a page that is already live.
   *
   * Approving is the only place a draft is ever applied — atomically, in one
   * transaction, so the live row and its priced SKUs change together or not at
   * all. Rejecting never touches the live columns: the draft's own JSON stays
   * exactly as the seller left it (he can revise and resubmit) and the page he
   * is already running keeps running.
   */
  private async reviewDraft(
    row: {
      id: string;
      title: string;
      slug: string;
      draftJson: unknown;
      draftSkusJson: unknown;
    },
    status: LandingStatusGql,
    reason: string | null,
    actorId: bigint,
  ): Promise<LandingRowModel> {
    const draft = row.draftJson as LandingDraftContent | null;
    if (!draft) {
      throw AppException.validation(
        'This page has no pending changes to review.',
      );
    }
    const now = new Date();

    if (status === LandingStatusGql.rejected) {
      await this.db.landingPage.update({
        where: { id: row.id },
        data: { draftRejectionReason: reason, reviewedBy: actorId, reviewedAt: now },
      });
      this.activity.record({
        action: 'landing_page.draft_rejected',
        entityType: 'landingPage',
        entityId: row.id,
        entityLabel: row.title,
        summary: `Rejected pending changes to /lp/${row.slug} — the page keeps running as it was`,
        actorId,
      });
      return this.freshRow(row.id);
    }

    // Approving. Re-check slug uniqueness NOW: the draft may have sat in review
    // long enough for another page to have taken it since it was submitted.
    if (draft.slug !== row.slug) {
      await this.assertSlugFree(draft.slug, row.id);
    }
    const draftSkus = (row.draftSkusJson as LandingDraftSku[] | null) ?? [];

    await this.db.$transaction(async (tx) => {
      await tx.landingPage.update({
        where: { id: row.id },
        data: {
          slug: draft.slug,
          title: draft.title,
          badge: draft.badge,
          merchantName: draft.merchantName,
          merchantMark: draft.merchantMark,
          theme: draft.theme as never,
          images: draft.images as never,
          trust: draft.trust as never,
          payments: draft.payments as never,
          details: draft.details as never,
          reviews: draft.reviews as never,
          editorial: draft.editorial as never,
          flags: draft.flags as never,
          copyOverrides: draft.copyOverrides as never,
          footerHtml: draft.footerHtml,
          offerEndsAt: draft.offerEndsAt ? new Date(draft.offerEndsAt) : null,
          freeShipping: draft.freeShipping,
          pixels: draft.pixels as never,
          feeProfileId: draft.feeProfileId,
          offers: (draft.offers?.length ? draft.offers : null) as never,
          whatsapp: draft.whatsapp ?? null,
          thankYouMessage: draft.thankYouMessage ?? null,
          reviewedBy: actorId,
          reviewedAt: now,
          draftJson: null as never,
          draftSkusJson: null as never,
          draftSubmittedAt: null,
          draftRejectionReason: null,
        },
      });
      // REPLACE, same reasoning as `save()`: the draft carries the whole SKU
      // set, and merging would leave a variety the seller removed still
      // buyable at its old price.
      await tx.landingPageSku.deleteMany({ where: { landingPageId: row.id } });
      await tx.landingPageSku.createMany({
        data: draftSkus.map((s) => ({
          landingPageId: row.id,
          skuId: BigInt(s.skuId),
          merchantKey: BigInt(s.merchantKey),
          countryId: s.countryId,
          price: new Prisma.Decimal(s.price),
          compareAtPrice: s.compareAtPrice
            ? new Prisma.Decimal(s.compareAtPrice)
            : null,
          imageIndex: s.imageIndex,
          sortOrder: s.sortOrder,
        })),
      });
    });

    await this.afterWrite();
    this.activity.record({
      action: 'landing_page.draft_approved',
      entityType: 'landingPage',
      entityId: row.id,
      entityLabel: draft.title,
      summary: `Approved pending changes to /lp/${draft.slug}`,
      actorId,
    });

    return this.freshRow(row.id);
  }

  /**
   * Send an approved page back to the queue.
   *
   * ▲ THIS TAKES A LIVE URL OFF THE WEB IMMEDIATELY. The page stops resolving
   *   the moment the storefront revalidates, while the seller's ads keep
   *   spending — so it is its own verb in the activity trail and its own act in
   *   the UI, not a quiet status edit.
   */
  async reopen(id: string, actorId: bigint): Promise<LandingRowModel> {
    const row = await this.db.landingPage.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        status: true,
        title: true,
        slug: true,
        draftJson: true,
        draftSkusJson: true,
      },
    });
    if (!row) throw AppException.notFound('That landing page no longer exists.');
    if (row.status !== 'approved') {
      throw AppException.validation('That page is already in review.');
    }

    // A pending edit is about to go under FULL review anyway — fold it into
    // the row being sent back rather than discard it, so the seller's most
    // recent input is what a reviewer actually sees, not a stale one.
    const draft = row.draftJson as LandingDraftContent | null;
    if (draft && draft.slug !== row.slug) {
      await this.assertSlugFree(draft.slug, row.id);
    }
    const draftSkus = draft
      ? ((row.draftSkusJson as LandingDraftSku[] | null) ?? [])
      : null;
    const now = new Date();

    await this.db.$transaction(async (tx) => {
      await tx.landingPage.update({
        where: { id: row.id },
        data: {
          status: 'pending' as never,
          rejectionReason: null,
          reviewedBy: actorId,
          reviewedAt: now,
          // `publishedAt` is NOT cleared. It records that this URL was once
          // live, which is what decides whether re-approving it is a fresh
          // publication or a restoration.
          slug: draft?.slug,
          title: draft?.title,
          badge: draft?.badge,
          merchantName: draft?.merchantName,
          merchantMark: draft?.merchantMark,
          theme: draft?.theme as never,
          images: draft?.images as never,
          trust: draft?.trust as never,
          payments: draft?.payments as never,
          details: draft?.details as never,
          reviews: draft?.reviews as never,
          editorial: draft?.editorial as never,
          flags: draft?.flags as never,
          copyOverrides: draft?.copyOverrides as never,
          footerHtml: draft?.footerHtml,
          offerEndsAt: draft
            ? draft.offerEndsAt
              ? new Date(draft.offerEndsAt)
              : null
            : undefined,
          freeShipping: draft?.freeShipping,
          pixels: draft?.pixels as never,
          feeProfileId: draft?.feeProfileId,
          ...(draft
            ? {
                draftJson: null as never,
                draftSkusJson: null as never,
                draftSubmittedAt: null,
                draftRejectionReason: null,
              }
            : {}),
        },
      });
      if (draftSkus) {
        await tx.landingPageSku.deleteMany({ where: { landingPageId: row.id } });
        await tx.landingPageSku.createMany({
          data: draftSkus.map((s) => ({
            landingPageId: row.id,
            skuId: BigInt(s.skuId),
            merchantKey: BigInt(s.merchantKey),
            countryId: s.countryId,
            price: new Prisma.Decimal(s.price),
            compareAtPrice: s.compareAtPrice
              ? new Prisma.Decimal(s.compareAtPrice)
              : null,
            imageIndex: s.imageIndex,
            sortOrder: s.sortOrder,
          })),
        });
      }
    });

    await this.afterWrite();
    this.activity.record({
      action: 'landing_page.reopened',
      entityType: 'landingPage',
      entityId: row.id,
      entityLabel: row.title,
      summary: `Sent /lp/${row.slug} back to review — it is no longer public`,
      actorId,
    });

    return this.freshRow(row.id);
  }

  /* ══════════════════════════════════════════════════════════════════════
   * HELPERS
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Both cache tiers, always (§5.1).
   *
   * Redis is not the only cache between MySQL and a visitor: `products-frontend`
   * caches this API's response under the `landing:page` tag for six hours. A
   * write that bumps the namespace and stops there leaves the storefront serving
   * the pre-edit page — on a URL somebody is paying for traffic to.
   */
  private async afterWrite(): Promise<void> {
    await this.cache.bumpVersion(LandingService.NS);
    this.storefront.publish(['landing:page']);
  }

  private clean(html: string): string {
    return sanitizeHtml(html, {
      allowedTags: [
        'b', 'i', 'u', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'p', 'a',
        'h2', 'h3', 'h4', 'span',
      ],
      allowedAttributes: { a: ['href'] },
      // No `style` at all, unlike the product description's sanitiser: this
      // markup is rendered inside the seller's own themed page, and an inline
      // colour there is how a block ends up invisible against a dark background
      // the seller changed afterwards.
      allowedSchemes: ['http', 'https'],
      allowProtocolRelative: false,
    });
  }

  /**
   * The slug's uniqueness rule, checked before the INSERT so the seller gets a
   * sentence instead of a duplicate-key error.
   *
   * `uq_lp_slug` is still the authority — two sellers submitting the same slug
   * in the same millisecond both pass this check and one of them loses at the
   * database, which is the correct outcome and is why the constraint exists.
   */
  /**
   * `slug`, or `slug-2`…`slug-30` — the first one no live page holds. One
   * indexed `IN` query (uq_lp_slug), not a loop of round-trips. The unique key
   * stays the authority for the race between this read and the INSERT.
   */
  private async firstFreeSlug(slug: string): Promise<string> {
    const candidates = [slug];
    for (let n = 2; n <= 30; n++) {
      const suffix = `-${n}`;
      candidates.push(`${slug.slice(0, 160 - suffix.length)}${suffix}`);
    }
    const taken = await this.db.landingPage.findMany({
      where: { slug: { in: candidates }, deletedAt: null },
      select: { slug: true },
    });
    const used = new Set(taken.map((t) => t.slug));
    const free = candidates.find((c) => !used.has(c));
    if (!free) {
      throw AppException.conflict(
        'That link is already taken. Try adding your brand or the country to it.',
      );
    }
    return free;
  }

  private async assertSlugFree(
    slug: string,
    selfId: string | null,
  ): Promise<void> {
    const clash = await this.db.landingPage.findFirst({
      where: { slug, deletedAt: null, ...(selfId ? { NOT: { id: selfId } } : {}) },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict(
        'That link is already taken. Try adding your brand or the country to it.',
      );
    }
  }

  /**
   * `wholesale` needs a fee profile; `dropshipping` refuses one.
   *
   * The same rule `orderShape()` applies when the page's order is created —
   * applied HERE, at build time, so the failure is a form message to a seller
   * rather than a rejected order from a customer who has already filled the
   * form.
   */
  private async resolveFeeProfile(
    market: LandingMarket,
    id: number | null,
    countryId: number,
  ): Promise<number | null> {
    if (market === LandingMarket.dropshipping) {
      if (id) {
        throw AppException.validation(
          'A Marketplace page is billed by us and cannot carry a price list.',
        );
      }
      return null;
    }
    if (!id) {
      throw AppException.validation(
        'Choose the price list this page’s orders are billed on.',
      );
    }
    const row = await this.db.profileFee.findFirst({
      where: { id, countryId, agencyId: null }, // 128: agency profiles are never selectable
      select: { id: true, operation: true },
    });
    if (!row) {
      // The FK only proves the row exists. This is the business rule it cannot
      // express: a profile priced for another country prices the wrong lane and
      // the wrong currency.
      throw AppException.validation(
        'That price list is not configured for this country.',
      );
    }
    // `profile_operation` is 1:1 with the three non-drop-shipping ORDER TYPES,
    // and `LandingPublicService.orderTypeFor` reads this column to decide which
    // one a submitted order becomes. `dropshipping` is the fourth member and is
    // NOT an order type — it prices a Marketplace connection. Storing one here
    // would mean the first customer to submit the form produces an order whose
    // type does not exist. Refused at build time instead.
    if (row.operation === 'dropshipping') {
      throw AppException.validation(
        'That is a drop-shipping price list. Pick one priced for call centre, logistics or full operation.',
      );
    }
    return row.id;
  }

  /**
   * Every image, with its real dimensions.
   *
   * `strict` is the difference between a SAVE and a SEED. On a save, an image
   * we cannot measure is REFUSED — the seller is told which one, and nothing is
   * stored with an invented size. On a seed, it is silently dropped: the seller
   * is looking at a suggestion, and a legacy V1 product whose remote host is
   * slow should not block him from building a page at all.
   */
  private async measureImages(
    images: Array<{ url: string; alt: string }>,
    strict: boolean,
  ): Promise<LandingImageModel[]> {
    const out: LandingImageModel[] = [];
    // Sequential, not `Promise.all`: this runs on a human-paced save, and
    // twenty parallel fetches at a legacy host is the shape of a request that
    // gets us rate-limited for no gain in a path nobody is waiting a second on.
    for (const img of images) {
      const size = await imageSize(img.url);
      if (!size || size.width <= 0 || size.height <= 0) {
        if (strict) {
          throw AppException.validation(
            `We could not read the size of one of your photos (${img.url.split('/').pop()}). Re-upload it and try again.`,
          );
        }
        LandingService.logger.warn(`Unmeasurable image dropped: ${img.url}`);
        continue;
      }
      out.push({
        url: img.url,
        alt: img.alt.trim() || 'Product photo',
        width: size.width,
        height: size.height,
        blurDataURL: null,
      });
    }
    return out;
  }

  /**
   * The priced SKU rows, vetted.
   *
   * THREE rules, and the first is the one that matters: a price BELOW the
   * platform's configured floor (035) is refused. The floor is
   * `trader + merchantProfit + systemFee` — under it, the seller is selling at a
   * loss he has not noticed and we are settling money that does not exist.
   */
  private async buildSkuRows(
    input: SaveLandingPageInput,
    allowed: Array<{ id: bigint; traderPrice: Prisma.Decimal | null }>,
    imageCount: number,
    merchantKey: bigint,
    countryId: number,
  ) {
    if (!input.skus.length) {
      throw AppException.validation('Set a selling price before you continue.');
    }
    const allowedById = new Map(allowed.map((a) => [a.id.toString(), a]));
    const [rules, fees] = await Promise.all([
      this.sellRules.all(),
      this.countryFees(),
    ]);
    const seen = new Set<string>();
    let maxFloor: Prisma.Decimal | null = null;

    const rows = input.skus.map((s, i) => {
      const sku = allowedById.get(s.skuId);
      if (!sku) {
        // Not "you may not sell this" — the id simply is not in the set this
        // page may draw from, and saying more would confirm that some other
        // seller's SKU exists.
        throw AppException.validation('One of the selected varieties is not available.');
      }
      if (seen.has(s.skuId)) {
        throw AppException.validation('The same variety was priced twice.');
      }
      seen.add(s.skuId);

      const price = this.decimal(s.price, 'selling price');
      if (price.lessThanOrEqualTo(0)) {
        throw AppException.validation('A selling price has to be above zero.');
      }

      if (sku.traderPrice) {
        const fee = fees.get(countryId);
        const { floor } =
          merchantKey === 0n && fee
            ? { floor: sku.traderPrice.add(fee.total) }
            : SellRulesService.derive(rules[countryId], sku.traderPrice);
        if (floor && price.lessThan(floor)) {
          throw AppException.validation(
            `The selling price cannot be below ${floor.toFixed(2)}.`,
          );
        }
        if (floor && (!maxFloor || floor.greaterThan(maxFloor))) maxFloor = floor;
      }

      let compareAt: Prisma.Decimal | null = null;
      if (s.compareAtPrice) {
        compareAt = this.decimal(s.compareAtPrice, 'compare-at price');
        if (compareAt.lessThanOrEqualTo(price)) {
          // `ck_lpsku_compare` refuses this too. Caught here because a
          // compare-at below the price renders a discount in the wrong
          // direction, which is a page that publishes a lie.
          throw AppException.validation(
            'The “was” price has to be higher than the selling price.',
          );
        }
      }

      if (s.imageIndex !== undefined && s.imageIndex !== null) {
        if (s.imageIndex >= imageCount) {
          throw AppException.validation(
            'A variety points at a photo that is not on the page.',
          );
        }
      }

      return {
        skuId: BigInt(s.skuId),
        merchantKey,
        countryId,
        price,
        compareAtPrice: compareAt,
        imageIndex: s.imageIndex ?? null,
        sortOrder: i,
      };
    });
    return { rows, maxFloor: maxFloor as Prisma.Decimal | null };
  }

  private decimal(raw: string, what: string): Prisma.Decimal {
    try {
      const d = new Prisma.Decimal(raw);
      if (!d.isFinite()) throw new Error('not finite');
      return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    } catch {
      throw AppException.validation(`That ${what} is not a number.`);
    }
  }

  /**
   * A 7-digit id nobody is using yet.
   *
   * Retry-on-collision rather than a sequence, for the same reason as
   * `IntegrationsService.newId`: the id rides in a public payload and a
   * sequential one publishes the table's size. The throw exists so a table that
   * HAS outgrown the scheme announces it instead of spinning.
   */
  private async newId(): Promise<string> {
    for (let i = 0; i < LandingService.ID_ATTEMPTS; i++) {
      const id = String(randomInt(1_000_000, 10_000_000));
      const clash = await this.db.landingPage.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!clash) return id;
    }
    throw AppException.conflict(
      'Could not allocate a landing page id. This table has outgrown its 7-digit id scheme.',
    );
  }
}
