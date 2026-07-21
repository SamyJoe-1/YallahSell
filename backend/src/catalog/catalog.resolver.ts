import { Args, Query, Resolver } from '@nestjs/graphql';
import { Field, Int, ObjectType } from '@nestjs/graphql';
import { CatalogService } from './catalog.service';
import { CatalogSearchService } from './catalog.search.service';
import { ProductsArgs, SearchArgs } from './dto/catalog.inputs';
import {
  CategoryTileModel,
  CollectionTileModel,
  CountryTileModel,
  HomePageModel,
  Locale,
  ProductConnectionModel,
  SearchSuggestionModel,
} from './catalog.models';

@ObjectType('BadgeFacet')
class BadgeFacetModel {
  @Field() badge!: string;
  @Field() title!: string;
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
 * through the existing admin dashboard, and the credentials behind
 * CATALOG_DATABASE_URL should be SELECT-only in production.
 */
@Resolver()
export class CatalogResolver {
  constructor(
    private readonly catalog: CatalogService,
    private readonly search: CatalogSearchService,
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

  /** Live suggestions for the navbar search box. */
  @Query(() => [SearchSuggestionModel])
  async catalogSearchSuggest(
    @Args() args: SearchArgs,
  ): Promise<SearchSuggestionModel[]> {
    return this.search.suggest(args.q, args.locale, args.limit);
  }
}
