import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Context, Field, Int, ObjectType } from '@nestjs/graphql';
import { CatalogService } from './catalog.service';
import { CatalogSearchService } from './catalog.search.service';
import { CatalogProductService } from './catalog.product.service';
import { CatalogServiceRequestService } from './catalog.service-request.service';
import {
  ProductsArgs,
  SearchArgs,
  ServiceRequestInput,
} from './dto/catalog.inputs';
import {
  CategoryTileModel,
  CollectionTileModel,
  CountryTileModel,
  HomePageModel,
  Locale,
  ProductConnectionModel,
  ProductDetailModel,
  SearchSuggestionModel,
} from './catalog.models';

@ObjectType('BadgeFacet')
class BadgeFacetModel {
  @Field() badge!: string;
  @Field() title!: string;
}

@ObjectType('ServiceRequestResult')
class ServiceRequestResultModel {
  @Field() id!: string;
  /**
   * True when this submission fell inside the dedupe window and matched an
   * existing lead. The client shows the same success state either way — a
   * double-tapped button must not look like a failure — but the flag is there
   * so analytics can tell a real lead from a retry.
   */
  @Field() duplicate!: boolean;
}

@ObjectType('SitemapEntry')
class SitemapEntryModel {
  @Field(() => Int) id!: number;
  @Field() slug!: string;
  /** ISO-8601. Feeds `<lastmod>`, which is what makes a recrawl worth it. */
  @Field() updatedAt!: string;
}

@ObjectType('CatalogFacets')
class CatalogFacetsModel {
  @Field(() => [CategoryTileModel]) categories!: CategoryTileModel[];
  @Field(() => [CountryTileModel]) countries!: CountryTileModel[];
  @Field(() => [CollectionTileModel]) collections!: CollectionTileModel[];
  @Field(() => [BadgeFacetModel]) badges!: BadgeFacetModel[];
  @Field(() => Int) minPrice!: number;
  @Field(() => Int) maxPrice!: number;
}

/**
 * Public catalog surface. Deliberately unguarded — this is an anonymous,
 * crawlable storefront, and putting an auth guard on it would break the SEO
 * requirement outright.
 *
 * That makes every argument here untrusted input from the open internet, which
 * is why the ArgsTypes carry hard `@Max` caps on `limit`, length bounds on every
 * string, and why cursors are validated rather than trusted (§6). The global
 * ValidationPipe (whitelist + forbidNonWhitelisted) rejects unknown fields
 * before they reach a resolver.
 *
 * No mutations exist on this resolver, by design: catalog content is edited
 * through the existing admin dashboard. CatalogPrismaService is read-only by
 * contract — see its header.
 */
@Resolver()
export class CatalogResolver {
  constructor(
    private readonly catalog: CatalogService,
    private readonly search: CatalogSearchService,
    private readonly product: CatalogProductService,
    private readonly serviceRequests: CatalogServiceRequestService,
  ) {}

  /** The entire homepage in one round-trip. Cached 300s per locale. */
  @Query(() => HomePageModel)
  async catalogHome(
    @Args('locale', { type: () => Locale, defaultValue: Locale.en })
    locale: Locale,
  ): Promise<HomePageModel> {
    return this.catalog.homePage(locale);
  }

  /** All Products listing — cursor-paginated, filtered, sorted. */
  @Query(() => ProductConnectionModel)
  async catalogProducts(
    @Args() args: ProductsArgs,
  ): Promise<ProductConnectionModel> {
    return this.catalog.products(args);
  }

  /** Sidebar filter data for the listing page. */
  @Query(() => CatalogFacetsModel)
  async catalogFacets(
    @Args('locale', { type: () => Locale, defaultValue: Locale.en })
    locale: Locale,
  ): Promise<CatalogFacetsModel> {
    return this.catalog.facets(locale);
  }

  /**
   * Product detail — the whole page in one document: every selling country,
   * every platform SKU, the cost breakdown and the logistics labels.
   *
   * Returns null (not an error) for an unknown slug AND for a product that is
   * not publicly listed, so the frontend renders its 404 for both. A
   * `seller_owned` product carries `availability = false` and is therefore
   * indistinguishable from a nonexistent one here, which is the point: a direct
   * URL must not confirm that a private product exists.
   */
  @Query(() => ProductDetailModel, { nullable: true })
  async catalogProduct(
    @Args('slug') slug: string,
    @Args('locale', { type: () => Locale, defaultValue: Locale.en })
    locale: Locale,
  ): Promise<ProductDetailModel | null> {
    return this.product.bySlug(slug, locale);
  }

  /**
   * Unlisted product view behind `/p/<token>` (approved but hidden products).
   * The token is HMAC-signed — see `private-link.ts`. Null for a bad/forged
   * token AND for an ineligible product, indistinguishably, so a probe learns
   * nothing.
   */
  @Query(() => ProductDetailModel, { nullable: true })
  async catalogPrivateProduct(
    @Args('token') token: string,
    @Args('slug') slug: string,
    @Args('locale', { type: () => Locale, defaultValue: Locale.en })
    locale: Locale,
  ): Promise<ProductDetailModel | null> {
    return this.product.byPrivateToken(token, slug, locale);
  }

  /**
   * "Services" tab lead form — the only mutation on the public catalog.
   *
   * Unauthenticated BY DESIGN: a seller must be able to ask for wholesale
   * pricing without an account, and gating it would lose the lead the page
   * exists to capture. When a session cookie IS present the user id is attached
   * so the request lands under their account; otherwise it is stored as a guest
   * lead with user_id NULL.
   *
   * The id is read from the request context rather than accepted as an
   * argument — a client-supplied user id on an unauthenticated endpoint is an
   * open invitation to file leads under someone else's account.
   */
  @Mutation(() => ServiceRequestResultModel)
  async submitServiceRequest(
    @Args('input') input: ServiceRequestInput,
    @Context() ctx: { req?: { user?: { sub?: string | number } } },
  ): Promise<ServiceRequestResultModel> {
    const raw = ctx?.req?.user?.sub;
    const userId =
      raw === undefined || raw === null || raw === '' ? null : BigInt(raw);
    return this.serviceRequests.submit(input, userId);
  }

  /** Live suggestions for the navbar search box. */
  @Query(() => [SearchSuggestionModel])
  async catalogSearchSuggest(
    @Args() args: SearchArgs,
  ): Promise<SearchSuggestionModel[]> {
    return this.search.suggest(args.q, args.locale, args.limit);
  }

  /**
   * Product slugs for the storefront's sitemap.xml, keyset-paged.
   *
   * Keyset, not OFFSET: the caller walks the whole catalog by passing back the
   * last `id` it saw, so page 50 costs the same as page 1. An OFFSET walk over
   * 10k+ rows re-scans everything it already skipped, and the cost grows with
   * the catalog — exactly the shape §5 says to design out.
   *
   * Uncached on purpose (§5): this is a cold path — one hourly sitemap
   * regeneration — and caching a full slug dump would evict hot product
   * documents to serve a consumer that runs 24 times a day.
   *
   * `take` is hard-capped at 5000 because this is an anonymous, internet-facing
   * resolver: without the cap it is a free full-table dump.
   */
  @Query(() => [SitemapEntryModel])
  async catalogSitemapSlugs(
    @Args('afterId', { type: () => Int, defaultValue: 0 }) afterId: number,
    @Args('take', { type: () => Int, defaultValue: 1000 }) take: number,
  ): Promise<SitemapEntryModel[]> {
    const rows = await this.catalog.slugsForSitemap(
      Math.max(0, afterId),
      Math.min(Math.max(1, take), 5000),
    );
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }
}
