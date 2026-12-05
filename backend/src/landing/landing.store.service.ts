import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { AppException } from '../common/errors/app.exception';
import { absoluteMediaUrl, PUBLIC_CATALOG_URL } from '../common/public-urls';
import { LandingService } from './landing.service';
import { PrismaService } from '../prisma/prisma.service';
import { merchantRef } from '../common/merchant-ref';
import { normaliseWhatsapp, OfferError, readOffers } from './landing.offers';
import { markFrom } from './landing.content';
import { assertPixels, PixelError, readPixels } from './landing.pixels';
import { readTheme } from './landing.store.themes';
import { storeHomeUrl, subdomainUrl } from './store-domain.host';
import { LandingStatusGql, type LandingLocaleGql } from './landing.models';
import type {
  SaveStoreInput,
  StoreCategoriesInput,
  StoreListArgs,
  StoreListModel,
  StorePagesInput,
  StoreCategoryModel,
  StoreProductModel,
  StorePublicModel,
  StoreSettingsModel,
  StorefrontAccessModel,
  StoreProtectionInput,
  StoreSitemapEntryModel,
} from './landing.store.models';
import {
  assertLayout,
  DEFAULT_BUTTON,
  LayoutError,
  readLayout,
} from './landing.store.layout';

/** Words a store slug may not take: they are, or will be, our own paths. */
const RESERVED = new Set([
  'admin', 'api', 'app', 'blog', 'dashboard', 'help', 'login', 'lp', 'shop',
  'store', 'stores', 'support', 'www', 'yallahsell', 'clickshare',
  // 088 — `/s/preview` is the dashboard editor's live-preview route.
  'preview',
  // 090 — store slugs are also `<slug>.<root>` subdomains: our own hostnames.
  'connect', 'origin', 'mail', 'smtp', 'cdn', 'static', 'assets', 'media', 'ns1', 'ns2',
]);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/;

/**
 * 083 — the merchant STORE.
 *
 * A seller moving off Shopify/Salla has a SHOP, not a set of loose landing
 * pages: a home URL he puts in his Instagram bio, his brand, every product on
 * one screen. Here each product IS one of his live landing pages — the card
 * opens `/lp/<slug>`, which already carries its own price, quantity offers,
 * pixels and COD form. There is no second cart or checkout to drift out of
 * step with the first.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * CACHE POLICY (§5.1)
 * ═════════════════════════════════════════════════════════════════════════════
 *   key   `cat:lp:v{N}:store:{slug}` — the whole composed storefront.
 *   TTL   6h, same tier as the landing pages it lists.
 *   inval THE `lp` NAMESPACE. Every landing-page write already bumps `lp` and
 *         publishes `landing:page`; a store is a function of exactly those
 *         rows, so it rides the same invalidation instead of growing a second
 *         one that someone forgets. Store writes bump the same namespace.
 */
/** 135 — a Hidden drop-shipping product is on its owner's storefront only. */
export function visibleInStore(merchantId: bigint): Prisma.LandingPageWhereInput {
  return {
    OR: [
      { market: 'wholesale' },
      { product: { availability: true } },
      { product: { ownerSellerId: merchantId } },
    ],
  };
}

@Injectable()
export class LandingStoreService {
  private static readonly logger = new Logger(LandingStoreService.name);
  private static readonly NS = 'lp';
  private static readonly TTL = 6 * 60 * 60;
  /** A store is a shop window, not a catalogue export. */
  private static readonly MAX_PRODUCTS = 200;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly activity: ActivityService,
    private readonly storefront: StorefrontPublisherService,
    private readonly landing: LandingService,
    private readonly auth: PrismaService,
  ) {}

  /* ══════════════════════════════════════════════════════════════════════
   * PUBLIC
   * ══════════════════════════════════════════════════════════════════════ */

  /** One live store, or null — unknown and switched-off are the same answer. */
  async publicStore(slug: string): Promise<StorePublicModel | null> {
    const key = slug.trim().toLowerCase();
    if (!SLUG_RE.test(key)) return null;
    const v = await this.cache.version(LandingStoreService.NS);
    return this.cache.getOrLoad(
      `cat:lp:v${v}:store:${key}`,
      LandingStoreService.TTL,
      () => this.compose(key),
    );
  }

  private async compose(slug: string): Promise<StorePublicModel | null> {
    const store = await this.db.merchantStore.findFirst({
      where: { slug, active: true },
      include: { domain: { select: { hostname: true, status: true } } },
    });
    if (!store) return null;
    // 090 — canonical home rides the same `lp` namespace: domain writes bump it.
    return { ...(await this.composeFrom(store)), homeUrl: storeHomeUrl(store.slug, store.domain) };
  }

  /**
   * 088 — the dashboard editor's LIVE PREVIEW document: exactly what the
   * public `store(slug)` serves (same `composeFrom`, so the preview can never
   * drift from the real storefront), but for the caller's own store — or, for
   * staff, the merchant's — WHETHER OR NOT it is live yet. A store still in
   * review, or not created yet, has to be previewable: that is when its owner
   * is designing it. A store with no row yet previews on defaults.
   *
   * NOT CACHED, deliberately: owner-scoped, read once when the editor opens
   * (edits after that are merged into the document client-side and never come
   * back here), and it must reflect the newest saved layout immediately — a
   * cache keyed per owner would buy nothing but a staleness bug.
   */
  async preview(actorId: bigint, merchantId?: string, storeId?: string): Promise<StorePublicModel> {
    const owner = await this.scopeFor(actorId, merchantId);
    const row = await this.storeOf(owner, storeId);
    return this.composeFrom(
      row ?? {
        merchantId: owner,
        countryId: null,
        slug: 'store',
        name: '',
        mark: '',
        tagline: null,
        about: null,
        logoUrl: null,
        bannerUrl: null,
        brandColor: DEFAULT_BUTTON,
        theme: 'classic',
        locale: 'ar' as never,
        whatsapp: null,
        layout: null,
        pixels: null,
        categoryPrefs: null,
      },
    );
  }

  private async composeFrom(store: {
    merchantId: bigint;
    countryId: number | null;
    slug: string;
    name: string;
    mark: string;
    tagline: string | null;
    about: string | null;
    logoUrl: string | null;
    bannerUrl: string | null;
    brandColor: string;
    theme: string;
    locale: unknown;
    whatsapp: string | null;
    layout: Prisma.JsonValue | null;
    pixels: Prisma.JsonValue | null;
    categoryPrefs: Prisma.JsonValue | null;
    landingMode?: boolean;
  }): Promise<StorePublicModel> {
    const locale = (store.locale === 'en' ? 'en' : 'ar') as 'ar' | 'en';
    const catalog = await this.catalogFor(store.merchantId, store.countryId, locale, store.categoryPrefs);
    const products = catalog.products;
    // 085 — a hidden category leaves the nav, the circles and the home rows;
    // its products stay buyable (under "all products" and by link).
    const categories = catalog.categories.filter((c) => c.visible);

    return {
      landingMode: store.landingMode ?? false,
      slug: store.slug,
      name: store.name,
      mark: store.mark,
      tagline: store.tagline,
      about: store.about,
      logoUrl: store.logoUrl,
      bannerUrl: store.bannerUrl,
      brandColor: store.brandColor,
      theme: readTheme(store.theme),
      locale: store.locale as unknown as LandingLocaleGql,
      whatsapp: store.whatsapp,
      products,
      categories,
      pixels: readPixels(store.pixels as never) as never,
      layout: readLayout(store.layout, {
        slug: store.slug,
        name: store.name,
        tagline: store.tagline,
        bannerUrl: store.bannerUrl,
        locale,
        brandColor: store.brandColor,
        categories,
        productCount: products.length,
        productImages: products.flatMap((p) => (p.image ? [p.image.url] : [])),
      }),
    };
  }

  /**
   * A seller's live, listed products and the catalogue categories they fall
   * in — the store's whole catalogue, in THREE queries regardless of size
   * (pages, their SKUs' liveness + codes, the categories). Shared by the public
   * compose and the dashboard's builder so the two can never disagree about
   * which categories exist.
   */
  private async catalogFor(
    merchantId: bigint,
    countryId: number | null,
    locale: 'ar' | 'en',
    prefsRaw: unknown = null,
  ): Promise<{ products: StoreProductModel[]; categories: StoreCategoryModel[] }> {
    // `idx_lp_store`: owner + live predicate + listed, already in store order.
    const pages = await this.db.landingPage.findMany({
      where: {
        merchantId,
        ...(countryId ? { countryId } : {}),
        ...visibleInStore(merchantId),
        status: 'approved',
        deletedAt: null,
        storeVisible: true,
      },
      orderBy: [{ storeSort: 'asc' }, { createdAt: 'desc' }],
      take: LandingStoreService.MAX_PRODUCTS,
      select: {
        id: true,
        slug: true,
        title: true,
        badge: true,
        images: true,
        offers: true,
        freeShipping: true,
        ordersCount: true,
        createdAt: true,
        product: { select: { categoryId: true } },
        skus: { select: { skuId: true, price: true, compareAtPrice: true } },
        country: { select: { code: true, currencyCode: true, currencySymbol: true } },
      },
    });

    // Which SKUs are still sellable, in ONE query for the whole grid — the
    // same rule the landing page applies (an inactive SKU is dropped, a page
    // with none left is not a product).
    const skuIds = pages.flatMap((p) => p.skus.map((s) => s.skuId));
    const live = skuIds.length
      ? await this.db.productSku.findMany({
          where: { id: { in: skuIds }, active: true, deletedAt: null },
          select: {
            id: true,
            virtualStock: true,
            onRequest: true,
            skuList: { select: { code: true } },
          },
        })
      : [];
    const liveById = new Map(live.map((s) => [s.id.toString(), s]));

    const image = (img: Record<string, unknown> | undefined, title: string) =>
      img
        ? {
            url: String(img.url ?? ''),
            alt: String(img.alt ?? title),
            width: Number(img.width) || 800,
            height: Number(img.height) || 800,
            blurDataURL: (img.blurDataURL as string | null) ?? null,
          }
        : null;

    const products: StoreProductModel[] = pages.flatMap((p) => {
      const sellable = p.skus.filter((s) => liveById.has(s.skuId.toString()));
      if (!sellable.length) return [];
      const cheapest = sellable.reduce((a, b) => (b.price.lessThan(a.price) ? b : a));
      const money = (d: Prisma.Decimal) => ({
        amount: d.toFixed(2),
        currencyCode: p.country.currencyCode,
        currencySymbol: p.country.currencySymbol ?? undefined,
      });
      const offers = readOffers(p.offers);
      const best = offers[offers.length - 1] ?? null;
      const images = Array.isArray(p.images) ? (p.images as Array<Record<string, unknown>>) : [];
      return [
        {
          pageId: p.id,
          slug: p.slug,
          title: p.title,
          badge: p.badge,
          image: image(images[0], p.title),
          hoverImage: image(images[1], p.title),
          price: money(cheapest.price),
          compareAtPrice: cheapest.compareAtPrice ? money(cheapest.compareAtPrice) : null,
          inStock: sellable.some((s) => {
            const l = liveById.get(s.skuId.toString())!;
            return l.onRequest || l.virtualStock > 0;
          }),
          countryCode: (p.country.code ?? '').toUpperCase(),
          offerQty: best?.qty ?? null,
          offerTotal: best ? money(new Prisma.Decimal(best.total)) : null,
          offers,
          freeShipping: p.freeShipping,
          categoryId: p.product.categoryId ?? null,
          skuCount: sellable.length,
          defaultSkuCode:
            sellable.length === 1 ? liveById.get(sellable[0].skuId.toString())!.skuList.code : null,
          ordersCount: p.ordersCount,
          createdAt: p.createdAt.toISOString(),
        },
      ];
    });

    const counts = new Map<number, number>();
    for (const p of products) {
      if (p.categoryId) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
    }
    const cats = counts.size
      ? await this.db.category.findMany({
          where: { id: { in: [...counts.keys()] }, active: true, deletedAt: null },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, slug: true, nameAr: true, nameEn: true, image: true },
        })
      : [];
    const categories: StoreCategoryModel[] = cats.map((c) => {
      const original = (locale === 'ar' ? c.nameAr : c.nameEn) || c.nameEn || c.nameAr;
      return {
        id: c.id,
        slug: c.slug,
        name: original,
        originalName: original,
        customName: null,
        image: absoluteMediaUrl(c.image) ?? null,
        count: counts.get(c.id) ?? 0,
        visible: true,
      };
    });

    // 085 — the seller's order and visibility over them. Categories he never
    // ordered (a new product brought a new one) go last, visible.
    // 105 — plus HIS OWN display name per category. Stored only in this
    // store's `category_prefs`; the catalogue `categories` row (and every other
    // store) keeps the original. Cleared name = back to the original.
    const prefs = Array.isArray(prefsRaw)
      ? (prefsRaw as Array<{ id?: unknown; visible?: unknown; name?: unknown }>).filter(
          (p) => typeof p?.id === 'number',
        )
      : [];
    if (prefs.length) {
      const rank = new Map(prefs.map((p, i) => [p.id as number, i]));
      const hidden = new Set(prefs.filter((p) => p.visible === false).map((p) => p.id as number));
      const custom = new Map(
        prefs
          .filter((p) => typeof p.name === 'string' && p.name.trim())
          .map((p) => [p.id as number, (p.name as string).trim()]),
      );
      categories.sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6));
      for (const c of categories) {
        c.visible = !hidden.has(c.id);
        const own = custom.get(c.id);
        if (own) {
          c.customName = own;
          c.name = own;
        }
      }
    }

    return { products, categories };
  }

  /**
   * Public URLs for the storefront's sitemap: every live store, and the live,
   * listed landing pages OF SELLERS WHO OPENED ONE.
   *
   * Opt-in by having a store, on purpose: a seller who only runs paid traffic
   * at a landing page has not asked for it to be indexed, and a store is the
   * act of asking to be found. Cached whole in the `lp` namespace (6h), so the
   * sitemap's hourly regeneration is one Redis GET. Capped: the sitemap itself
   * truncates at the protocol limit.
   */
  async sitemap(): Promise<StoreSitemapEntryModel[]> {
    const v = await this.cache.version(LandingStoreService.NS);
    return this.cache.getOrLoad(`cat:lp:v${v}:sitemap`, LandingStoreService.TTL, async () => {
      const stores = await this.db.merchantStore.findMany({
        where: { active: true },
        select: { slug: true, merchantId: true, countryId: true, updatedAt: true },
        take: 5_000,
      });
      if (!stores.length) return [];
      const pages = await this.db.landingPage.findMany({
        where: {
          merchantId: { in: stores.map((s) => s.merchantId) },
          status: 'approved',
          deletedAt: null,
          storeVisible: true,
        },
        select: {
          slug: true,
          merchantId: true,
          countryId: true,
          market: true,
          updatedAt: true,
          product: { select: { availability: true, ownerSellerId: true, category: { select: { slug: true, active: true, deletedAt: true } } } },
        },
        take: 20_000,
      });
      // 084 — the store's OWN product and category pages (the URLs a shopper
      // browses and the ones that should rank), not the `/lp/` ad funnels.
      const slugs = new Map(stores.map((s) => [`${s.merchantId}:${s.countryId ?? ''}`, s.slug]));
      const slugFor = (p: { merchantId: bigint; countryId: number }) =>
        slugs.get(`${p.merchantId}:${p.countryId}`) ?? slugs.get(`${p.merchantId}:`);
      const listed = pages.filter(
        (p) =>
          slugFor(p) &&
          (p.market === 'wholesale' || p.product.availability || p.product.ownerSellerId === p.merchantId),
      );
      const catPaths = new Map<string, string>();
      for (const p of listed) {
        const cat = p.product.category;
        const store = slugFor(p);
        if (store && cat && cat.active && !cat.deletedAt) {
          catPaths.set(`/s/${store}/c/${cat.slug}`, p.updatedAt.toISOString());
        }
      }
      return [
        ...stores.flatMap((s) => [
          { path: `/s/${s.slug}`, updatedAt: s.updatedAt.toISOString() },
          { path: `/s/${s.slug}/c/all`, updatedAt: s.updatedAt.toISOString() },
        ]),
        ...[...catPaths].map(([path, updatedAt]) => ({ path, updatedAt })),
        ...listed.map((p) => ({
          path: `/s/${slugFor(p)}/p/${p.slug}`,
          updatedAt: p.updatedAt.toISOString(),
        })),
      ];
    });
  }

  /* ══════════════════════════════════════════════════════════════════════
   * DASHBOARD
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * The editor's document. Not cached: it is opened rarely, by one person, and
   * it must show his last save exactly — a stale "visible" toggle here is a
   * product he thinks he hid.
   */
  async settings(actorId: bigint, merchantId?: string, storeId?: string): Promise<StoreSettingsModel> {
    const owner = await this.scopeFor(actorId, merchantId);
    const [store, all, countries] = await Promise.all([
      this.storeOf(owner, storeId),
      this.db.merchantStore.findMany({
        where: { merchantId: owner },
        orderBy: { id: 'asc' },
        select: { id: true, name: true, slug: true, countryId: true },
      }),
      this.db.country.findMany({
        where: { active: true, deletedAt: null },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, nameEn: true, code: true },
      }),
    ]);
    const countryId = store?.countryId ?? null;
    const countryName = new Map(countries.map((c) => [c.id, c.nameEn]));
    const taken = new Set(all.map((x) => x.countryId));
    const [pages, catalog] = await Promise.all([
      this.db.landingPage.findMany({
        where: { merchantId: owner, deletedAt: null, ...(countryId ? { countryId } : {}) },
        orderBy: [{ storeSort: 'asc' }, { createdAt: 'desc' }],
        take: 500,
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          images: true,
          storeVisible: true,
          storeSort: true,
          skus: { select: { price: true } },
          country: { select: { code: true, currencyCode: true, currencySymbol: true } },
        },
      }),
      this.catalogFor(owner, countryId, store?.locale === 'en' ? 'en' : 'ar', store?.categoryPrefs ?? null),
    ]);
    const stats = await this.stats(owner, pages.map((p) => p.id));
    const locale = (store?.locale === 'en' ? 'en' : 'ar') as 'ar' | 'en';

    return {
      id: store ? String(store.id) : null,
      countryId,
      stores: all.map((x) => ({
        id: String(x.id),
        name: x.name,
        slug: x.slug,
        countryName: x.countryId ? (countryName.get(x.countryId) ?? null) : null,
      })),
      freeCountries: countries.filter((c) => !taken.has(c.id)).map((c) => ({ id: c.id, name: c.nameEn, code: c.code.toUpperCase() })),
      slug: store?.slug ?? null,
      name: store?.name ?? null,
      mark: store?.mark ?? null,
      tagline: store?.tagline ?? null,
      about: store?.about ?? null,
      logoUrl: store?.logoUrl ?? null,
      bannerUrl: store?.bannerUrl ?? null,
      brandColor: store?.brandColor ?? DEFAULT_BUTTON,
      theme: readTheme(store?.theme),
      categories: catalog.categories,
      pixels: readPixels((store?.pixels ?? []) as never) as never,
      stats,
      layout: readLayout(store?.layout ?? null, {
        slug: store?.slug ?? 'store',
        name: store?.name ?? '',
        tagline: store?.tagline ?? null,
        bannerUrl: store?.bannerUrl ?? null,
        locale,
        brandColor: store?.brandColor ?? DEFAULT_BUTTON,
        categories: catalog.categories.filter((c) => c.visible),
        productCount: catalog.products.length,
        productImages: catalog.products.flatMap((p) => (p.image ? [p.image.url] : [])),
      }),
      locale: (store?.locale ?? 'ar') as unknown as LandingLocaleGql,
      whatsapp: store?.whatsapp ?? null,
      active: store?.active ?? true,
      trusted: store?.trusted ?? false,
      // A store that does not exist yet starts in landing-page mode.
      landingMode: store?.landingMode ?? true,
      allowedCountries: readCountries(store?.allowedCountries),
      exists: Boolean(store),
      publicUrl:
        store && store.active && PUBLIC_CATALOG_URL
          ? storeHomeUrl(store.slug, store.domain)
          : null,
      pages: pages.map((p) => {
        const min = p.skus.length
          ? p.skus.reduce((a, b) => (b.price.lessThan(a.price) ? b : a)).price
          : null;
        const img = Array.isArray(p.images)
          ? (p.images as Array<{ url?: string }>)[0]?.url
          : undefined;
        return {
          id: p.id,
          slug: p.slug,
          title: p.title,
          status: p.status as unknown as LandingStatusGql,
          thumbnail: absoluteMediaUrl(img) ?? null,
          priceFrom: min
            ? {
                amount: min.toFixed(2),
                currencyCode: p.country.currencyCode,
                currencySymbol: p.country.currencySymbol ?? undefined,
              }
            : null,
          countryCode: (p.country.code ?? '').toUpperCase(),
          storeVisible: p.storeVisible,
          storeSort: p.storeSort,
        };
      }),
    };
  }

  async save(input: SaveStoreInput, actorId: bigint): Promise<StoreSettingsModel> {
    const owner = await this.landing.ownerFor(actorId, input.merchantId);

    const slug = input.slug.trim().toLowerCase();
    if (!SLUG_RE.test(slug) || slug.includes('--')) {
      throw AppException.validation(
        'The store address can use lowercase letters, numbers and single dashes (3–60 characters).',
      );
    }
    if (RESERVED.has(slug)) {
      throw AppException.validation('That store address is reserved. Pick another.');
    }
    const current = await this.storeOf(owner, input.storeId);
    // The country is chosen once: at creation, or on a legacy store without one.
    const countryId = current?.countryId ?? input.countryId;
    if (!countryId && !current) throw AppException.validation('Choose the country this store sells in.');
    if (countryId && !current?.countryId) {
      const [country, other] = await Promise.all([
        this.db.country.findFirst({ where: { id: countryId, active: true, deletedAt: null }, select: { id: true } }),
        this.db.merchantStore.findFirst({ where: { merchantId: owner, countryId }, select: { id: true } }),
      ]);
      if (!country) throw AppException.validation('That country is not available.');
      if (other) throw AppException.conflict('You already have a store for that country.');
    }
    const clash = await this.db.merchantStore.findFirst({
      where: { slug, ...(current ? { NOT: { id: current.id } } : {}) },
      select: { id: true },
    });
    if (clash) throw AppException.conflict('That store address is already taken.');

    let whatsapp: string | null;
    try {
      whatsapp = normaliseWhatsapp(input.whatsapp);
    } catch (e) {
      if (e instanceof OfferError) throw AppException.validation(e.message);
      throw e;
    }
    const media = (v: string | undefined, what: string): string | null => {
      const s = (v ?? '').trim();
      if (!s) return null;
      // Our own uploads, or an https URL. Rendered as an <img src> on a public
      // page: never `javascript:`, never `data:`, never plain http.
      if (!s.startsWith('/uploads/') && !/^https:\/\/[^\s"'<>]+$/.test(s)) {
        throw AppException.validation(`The ${what} must be an uploaded image.`);
      }
      return s;
    };
    const name = input.name.trim();
    // 084 — the home-page builder. Validated against the categories this
    // seller's LIVE products are in, so a row can never point at nothing.
    let layout: Record<string, unknown> | null | undefined;
    if (input.resetLayout) {
      layout = null;
    } else if (input.layout) {
      const { categories } = await this.catalogFor(owner, countryId ?? null, input.locale === 'en' ? 'en' : 'ar');
      try {
        layout = assertLayout(input.layout, slug, new Set(categories.map((c) => c.id)));
      } catch (e) {
        if (e instanceof LayoutError) throw AppException.validation(e.message);
        throw e;
      }
    }

    let pixels: ReturnType<typeof assertPixels> | undefined;
    if (input.pixels) {
      try {
        pixels = assertPixels(input.pixels);
      } catch (e) {
        if (e instanceof PixelError) throw AppException.validation(e.message);
        throw e;
      }
    }

    const data = {
      slug,
      name,
      mark: input.mark?.trim() || markFrom(name),
      tagline: input.tagline?.trim() || null,
      about: input.about?.trim() || null,
      logoUrl: media(input.logoUrl, 'logo'),
      bannerUrl: media(input.bannerUrl, 'banner'),
      brandColor: input.brandColor.toLowerCase(),
      ...(input.theme ? { theme: readTheme(input.theme) } : {}),
      locale: input.locale as never,
      whatsapp,
      ...(pixels === undefined ? {} : { pixels: pixels as unknown as Prisma.InputJsonValue }),
      ...(input.landingMode === undefined ? {} : { landingMode: input.landingMode }),
      ...(layout === undefined
        ? {}
        : { layout: (layout ?? Prisma.DbNull) as Prisma.InputJsonValue }),
    };

    // Only this seller's own pages are touched, whatever ids were sent: the
    // `merchantId` in every `where` is the scope, the input is just an order.
    const seen = new Set<string>();
    const order = input.pages.filter((p) => !seen.has(p.id) && seen.add(p.id));

    const mayPublish = await this.authz.hasAny(actorId, ['landing-pages.publish']);
    let savedId = current?.id;
    try {
      await this.db.$transaction(async (tx) => {
        // 086 — REVIEW GATE, same as a landing page: a new store starts
        // "in review" (active = 0, not public) unless whoever creates it may
        // publish. Approving = switching it on (`setActive`).
        // `uq_store_merchant_country` is the authority on one per country.
        const row = current
          ? await tx.merchantStore.update({ where: { id: current.id }, data: { ...data, countryId } })
          : await tx.merchantStore.create({
              data: { merchantId: owner, countryId, ...data, active: mayPublish },
            });
        savedId = row.id;
        for (let i = 0; i < order.length; i++) {
          await tx.landingPage.updateMany({
            where: { id: order[i].id, merchantId: owner, ...(countryId ? { countryId } : {}), deletedAt: null },
            data: { storeVisible: order[i].visible, storeSort: i },
          });
        }
      });
    } catch (e) {
      // `uq_store_slug` is the authority: two sellers claiming one address in
      // the same instant both pass the check above, and one loses here.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw AppException.conflict(
          String(JSON.stringify(e.meta)).includes('country')
            ? 'You already have a store for that country.'
            : 'That store address is already taken.',
        );
      }
      throw e;
    }

    await this.afterWrite();
    this.activity.record({
      action: 'store.updated',
      entityType: 'store',
      entityId: owner.toString(),
      entityLabel: name,
      summary: `Saved store /s/${slug}`,
      actorId,
    });
    return this.settings(actorId, owner.toString(), String(savedId));
  }

  /**
   * 104 — PUBLIC: which visitor countries may see a store, or the store a
   * landing page belongs to. Read by the storefront's request gate on a 60s
   * in-process memo, so this is at most one Redis GET per slug per minute per
   * storefront process. Cached whole (6h, `lp` — every store save bumps it).
   * Empty list = open to everyone; unknown slug = empty (the page itself 404s).
   */
  async access(store?: string | null, landing?: string | null): Promise<StorefrontAccessModel> {
    const s = (store ?? '').trim().toLowerCase().replace(/^~/, '');
    const l = (landing ?? '').trim().toLowerCase();
    if (!s && !l) return { countries: [] };
    const v = await this.cache.version(LandingStoreService.NS);
    return this.cache.getOrLoad(`cat:lp:v${v}:access:${s ? 's:' + s : 'l:' + l}`, LandingStoreService.TTL, async () => {
      let merchantId: bigint | null = null;
      if (s) {
        const row = await this.db.merchantStore.findFirst({
          where: { slug: s },
          select: { allowedCountries: true },
        });
        return { countries: readCountries(row?.allowedCountries) };
      }
      const page = await this.db.landingPage.findFirst({
        where: { slug: l, deletedAt: null },
        select: { merchantId: true, countryId: true },
      });
      merchantId = page?.merchantId ?? null;
      if (!page || !merchantId) return { countries: [] };
      const row = await this.db.merchantStore.findFirst({
        where: { merchantId, OR: [{ countryId: page.countryId }, { countryId: null }] },
        select: { allowedCountries: true },
      });
      return { countries: readCountries(row?.allowedCountries) };
    });
  }

  /**
   * 104 — landing-page mode + country lock. Merchant for his own store, staff
   * for anyone's (`ownerFor`). Bumps `lp` + publishes the storefront tag:
   * both the store payload (landingMode) and the access answers change.
   */
  async setProtection(input: StoreProtectionInput, actorId: bigint): Promise<StoreSettingsModel> {
    const owner = await this.landing.ownerFor(actorId, input.merchantId);
    const countries = [...new Set(input.allowedCountries.map((c) => c.toUpperCase()))].sort();
    const store = await this.storeOf(owner, input.storeId);
    const res = await this.db.merchantStore.updateMany({
      where: { id: store?.id ?? 0n, merchantId: owner },
      data: {
        landingMode: input.landingMode,
        allowedCountries: countries.length ? countries : Prisma.DbNull,
      },
    });
    if (!res.count) throw AppException.validation('Set up your store first.');
    await this.afterWrite();
    this.activity.record({
      action: 'store.updated',
      entityType: 'store',
      entityId: owner.toString(),
      entityLabel: owner.toString(),
      summary: `Store protection: landing mode ${input.landingMode ? 'on' : 'off'}, countries ${countries.join(',') || 'all'}`,
      actorId,
    });
    return this.settings(actorId, owner.toString(), String(store!.id));
  }

  /**
   * 086 — staff's Stores table: every merchant's store, paged in SQL (the
   * table is one row per merchant, so it stays small, but it is still never
   * returned unbounded). NOT cached: an operator list read a few times a day,
   * which must show a store the moment a merchant creates it. Two batched
   * reads beside the page (page counts, merchant names) — never per row.
   */
  async list(args: StoreListArgs, actorId: bigint): Promise<StoreListModel> {
    const needle = args.search?.trim();
    const where: Prisma.MerchantStoreWhereInput = {
      ...(args.active === undefined ? {} : { active: args.active }),
      ...(needle ? { OR: [{ name: { contains: needle } }, { slug: { contains: needle } }] } : {}),
    };
    const total = await this.db.merchantStore.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / args.perPage));
    const page = Math.min(Math.max(1, args.page), totalPages);
    const stores = await this.db.merchantStore.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * args.perPage,
      take: args.perPage,
    });
    const ids = stores.map((s) => s.merchantId);
    const countries = new Map(
      (await this.db.country.findMany({ select: { id: true, nameEn: true } })).map((c) => [c.id, c.nameEn]),
    );
    const [counts, users, canViewPii] = await Promise.all([
      this.db.landingPage.groupBy({
        by: ['merchantId', 'countryId', 'status'],
        where: { merchantId: { in: ids }, deletedAt: null },
        _count: { _all: true },
      }),
      ids.length
        ? this.auth.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } })
        : [],
      this.authz.hasAll(actorId, ['users.viewPii']),
    ]);
    const name = new Map(users.map((u) => [u.id.toString(), u.username]));
    const n = (m: bigint, country: number | null, st: string) =>
      counts
        .filter((c) => c.merchantId === m && c.status === st && (!country || c.countryId === country))
        .reduce((sum, c) => sum + c._count._all, 0);
    const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
    return {
      rows: stores.map((s) => ({
        id: String(s.id),
        countryName: s.countryId ? (countries.get(s.countryId) ?? null) : null,
        merchantId: s.merchantId.toString(),
        merchantName: merchantRef(s.merchantId, name.get(s.merchantId.toString()), canViewPii),
        slug: s.slug,
        name: s.name,
        logoUrl: s.logoUrl,
        brandColor: s.brandColor,
        active: s.active,
        trusted: s.trusted,
        publicUrl: s.active ? subdomainUrl(s.slug) ?? (PUBLIC_CATALOG_URL ? `${PUBLIC_CATALOG_URL}/s/${s.slug}` : null) : null,
        livePages: n(s.merchantId, s.countryId, 'approved'),
        pendingPages: n(s.merchantId, s.countryId, 'pending'),
        createdAt: s.createdAt.toISOString(),
      })),
      pageInfo: {
        page,
        perPage: args.perPage,
        total,
        totalPages,
        from,
        to: total === 0 ? 0 : from + stores.length - 1,
        clamped: page !== args.page,
      },
    };
  }

  /** Staff kill switch. A switched-off store 404s; its slug stays reserved. */
  async setActive(merchantId: string, active: boolean, actorId: bigint, storeId?: string): Promise<boolean> {
    let id: bigint;
    try {
      id = BigInt(merchantId);
    } catch {
      throw AppException.validation('That merchant id is not valid.');
    }
    const res = await this.db.merchantStore.updateMany({
      where: { id: (await this.storeOf(id, storeId))?.id ?? 0n },
      data: { active },
    });
    if (!res.count) throw AppException.notFound('That merchant has no store.');
    await this.afterWrite();
    this.activity.record({
      action: active ? 'store.enabled' : 'store.disabled',
      entityType: 'store',
      entityId: merchantId,
      entityLabel: merchantId,
      summary: `${active ? 'Enabled' : 'Disabled'} the store of merchant ${merchantId}`,
      actorId,
    });
    return true;
  }

  /**
   * Delete a store. Owner (or staff acting on a merchant) only — `ownerFor`
   * enforces who may touch whose. One atomic DELETE: the FKs cascade the
   * domain row and abuse reports. Landing pages, leads, orders, wallet and fee
   * history are NOT touched (they stand on their own); the pages simply stop
   * being listed because the store is gone. The caller removes the Cloudflare
   * hostname FIRST (LandingStoreDomainService.remove) so none is orphaned.
   * Cache: `afterWrite` bumps the store namespace + republishes the storefront.
   */
  async deleteStore(actorId: bigint, merchantId?: string, storeId?: string): Promise<boolean> {
    const owner = await this.landing.ownerFor(actorId, merchantId);
    const store = await this.storeOf(owner, storeId);
    if (!store) throw AppException.notFound('That merchant has no store.');
    await this.db.merchantStore.deleteMany({ where: { id: store.id } });
    await this.afterWrite();
    this.activity.record({
      action: 'store.deleted',
      entityType: 'store',
      entityId: String(owner),
      entityLabel: store.slug,
      summary: `Deleted store ${store.slug} of merchant ${owner}`,
      actorId,
    });
    return true;
  }

  /**
   * 114 — staff: give a store "full access" (its merchant's saves publish
   * without review) or take it back. Permission-gated at the resolver; the
   * landing service re-reads the flag on every save, so a revoke bites at once.
   */
  async setTrusted(merchantId: string, trusted: boolean, actorId: bigint, storeId?: string): Promise<boolean> {
    let id: bigint;
    try {
      id = BigInt(merchantId);
    } catch {
      throw AppException.validation('That merchant id is not valid.');
    }
    const target = await this.storeOf(id, storeId);
    const res = await this.db.merchantStore.updateMany({
      where: { id: target?.id ?? 0n },
      data: { trusted },
    });
    if (!res.count) throw AppException.notFound('That merchant has no store.');
    // Granting full access also clears what is ALREADY waiting: new pages in
    // review and pending edits to live pages. Without this a trusted store
    // keeps old "In review" products until someone approves them by hand.
    if (trusted) {
      const waiting = await this.db.landingPage.findMany({
        where: {
          merchantId: id,
          ...(target?.countryId ? { countryId: target.countryId } : {}),
          deletedAt: null,
          OR: [{ status: 'pending' }, { status: 'approved', draftJson: { not: Prisma.DbNull } }],
        },
        select: { id: true },
        take: 500,
      });
      for (const w of waiting) {
        try {
          await this.landing.review({ id: w.id, status: LandingStatusGql.approved }, actorId);
        } catch (e) {
          // One bad page (e.g. a draft that no longer validates) must not stop the rest.
          LandingStoreService.logger.warn(`auto-approve ${w.id} failed: ${String(e)}`);
        }
      }
    }
    await this.afterWrite();
    this.activity.record({
      action: trusted ? 'store.trusted' : 'store.untrusted',
      entityType: 'store',
      entityId: merchantId,
      entityLabel: merchantId,
      summary: `${trusted ? 'Granted full access to' : 'Required review for'} the store of merchant ${merchantId}`,
      actorId,
    });
    return true;
  }

  /**
   * One of THIS merchant's stores: the asked one, else the oldest. `new` = none.
   * `merchantId` is always in the filter, so a foreign id finds nothing.
   */
  private async storeOf(merchantId: bigint, storeId?: string) {
    if (storeId === 'new') return null;
    const store = await this.db.merchantStore.findFirst({
      where: { merchantId, ...(storeId ? { id: BigInt(storeId) } : {}) },
      orderBy: { id: 'asc' },
      include: { domain: { select: { hostname: true, status: true } } },
    });
    if (!store && storeId) throw AppException.notFound('That store does not exist.');
    return store;
  }

  /**
   * 085 — the hub's overview: 30-day funnel across ALL his pages, open
   * abandoned checkouts, live/pending counts. Not cached, like the rest of the
   * editor document — opened by one person, and it must agree with what he
   * just did. Indexed reads only (stats PK range per page, `idx_lead_owner`).
   */
  private async stats(owner: bigint, pageIds: string[]) {
    const since = new Date(Date.now() - 30 * 86_400_000);
    since.setUTCHours(0, 0, 0, 0);
    const [agg, perPage, openLeads, statusCounts] = await Promise.all([
      pageIds.length
        ? this.db.landingPageStat.aggregate({
            where: { landingPageId: { in: pageIds }, day: { gte: since } },
            _sum: { views: true, leads: true, orders: true },
          })
        : null,
      pageIds.length
        ? this.db.landingPageStat.groupBy({
            by: ['landingPageId'],
            where: { landingPageId: { in: pageIds }, day: { gte: since } },
            _sum: { revenue: true },
          })
        : [],
      this.db.landingLead.count({ where: { merchantId: owner, status: 'open' } }),
      this.db.landingPage.groupBy({
        by: ['status'],
        where: { merchantId: owner, deletedAt: null },
        _count: { _all: true },
      }),
    ]);
    // Revenue per CURRENCY: summing KWD and SAR into one figure is a lie.
    const pages = perPage.length
      ? await this.db.landingPage.findMany({
          where: { id: { in: perPage.map((p) => p.landingPageId) } },
          select: { id: true, country: { select: { currencyCode: true, currencySymbol: true } } },
        })
      : [];
    const cur = new Map(pages.map((p) => [p.id, p.country]));
    const byCur = new Map<string, { amount: Prisma.Decimal; symbol: string | null }>();
    for (const r of perPage) {
      const c = cur.get(r.landingPageId);
      if (!c) continue;
      const prev = byCur.get(c.currencyCode);
      byCur.set(c.currencyCode, {
        amount: (prev?.amount ?? new Prisma.Decimal(0)).add(r._sum.revenue ?? 0),
        symbol: c.currencySymbol,
      });
    }
    const count = (st: string) => statusCounts.find((x) => x.status === st)?._count._all ?? 0;
    return {
      views30d: agg?._sum.views ?? 0,
      leads30d: agg?._sum.leads ?? 0,
      orders30d: agg?._sum.orders ?? 0,
      openLeads,
      revenue30d: [...byCur].map(([currencyCode, v]) => ({
        amount: v.amount.toFixed(2),
        currencyCode,
        currencySymbol: v.symbol ?? undefined,
      })),
      livePages: count('approved'),
      pendingPages: count('pending'),
    };
  }

  /**
   * 085 — show/hide and order his products on the store, one click at a
   * time, without re-sending the whole store form. Same scoping as `save`:
   * only rows with HIS merchant id are touched, whatever ids were sent.
   */
  async setPages(input: StorePagesInput, actorId: bigint): Promise<boolean> {
    const owner = await this.landing.ownerFor(actorId, input.merchantId);
    const seen = new Set<string>();
    const order = input.pages.filter((p) => !seen.has(p.id) && seen.add(p.id));
    const countryId = (await this.storeOf(owner, input.storeId))?.countryId;
    await this.db.$transaction(
      order.map((p, i) =>
        this.db.landingPage.updateMany({
          where: { id: p.id, merchantId: owner, deletedAt: null, ...(countryId ? { countryId } : {}) },
          data: { storeVisible: p.visible, storeSort: i },
        }),
      ),
    );
    await this.afterWrite();
    return true;
  }

  /** 085 — show/hide and order his categories on the store. */
  async setCategories(input: StoreCategoriesInput, actorId: bigint): Promise<boolean> {
    const owner = await this.landing.ownerFor(actorId, input.merchantId);
    const res = await this.db.merchantStore.updateMany({
      where: { id: (await this.storeOf(owner, input.storeId))?.id ?? 0n, merchantId: owner },
      data: {
        categoryPrefs: input.categories.map((c) => {
          const name = c.name?.replace(/\s+/g, ' ').trim();
          return name ? { id: c.id, visible: c.visible, name } : { id: c.id, visible: c.visible };
        }) as Prisma.InputJsonValue,
      },
    });
    if (!res.count) throw AppException.validation('Set up your store first.');
    await this.afterWrite();
    return true;
  }

  private async scopeFor(actorId: bigint, requested?: string): Promise<bigint> {
    if (!requested) return actorId;
    // Staff (any merchant) and an active agency (its merchants only — validated
    // inside ownerFor) both route through the one owner check.
    return this.landing.ownerFor(actorId, requested);
  }

  /** Both cache tiers, always (§5.1): Redis namespace AND the storefront tag. */
  private async afterWrite(): Promise<void> {
    await this.cache.bumpVersion(LandingStoreService.NS);
    this.storefront.publish(['landing:page']);
  }
}

/** 104 — stored allowed-country list → clean upper-case ISO codes. */
function readCountries(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c): c is string => typeof c === 'string' && /^[A-Za-z]{2}$/.test(c)).map((c) => c.toUpperCase());
}
