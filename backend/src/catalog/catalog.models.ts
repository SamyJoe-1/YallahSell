import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';

/**
 * Supported content locales. Matches the `*_ar` / `*_en` / `*_ru` column triples
 * that every content table in the catalog database uses.
 */
export enum Locale {
  ar = 'ar',
  en = 'en',
  ru = 'ru',
}
registerEnumType(Locale, { name: 'Locale' });

export enum BadgeColor {
  accent = 'accent',
  brand = 'brand',
  danger = 'danger',
}
registerEnumType(BadgeColor, { name: 'BadgeColor' });

/**
 * Every model below is LOCALE-RESOLVED: the resolver picks the right column
 * triple once and returns a flat `title` / `name` / `description`.
 *
 * Why not expose all three languages and let the client choose:
 *   1. Payload size. A 40-card grid would ship ~3× the text it renders, on the
 *      hottest public path, to every crawler.
 *   2. SEO. A server-rendered page must emit one language in the markup. Giving
 *      the client three and asking it to pick moves that decision to hydration
 *      time, where crawlers may not follow.
 *   3. Cache keys stay honest — the locale is already part of the key, so the
 *      cached document should be the thing that was asked for.
 */

@ObjectType('Money')
export class MoneyModel {
  /**
   * Decimal serialized as a string, never a float. Sending 19.99 as an IEEE-754
   * double and formatting it in JS is how a catalog ends up displaying 19.989999.
   */
  @Field()
  amount!: string;

  /** From the product's country — the single source of truth for currency. */
  @Field()
  currencyCode!: string;

  @Field({ nullable: true })
  currencySymbol?: string;
}

@ObjectType('ProductCard')
export class ProductCardModel {
  @Field()
  id!: string;

  @Field()
  slug!: string;

  /** Locale-resolved title. The card truncates with an ellipsis at one line. */
  @Field()
  title!: string;

  @Field({ nullable: true })
  thumbnail?: string;

  /** Free-text editorial badge — also the value that decides section membership. */
  @Field({ nullable: true })
  badge?: string;

  @Field(() => BadgeColor, { nullable: true })
  badgeColor?: BadgeColor;

  @Field(() => MoneyModel, { nullable: true })
  price?: MoneyModel;

  /**
   * Pre-discount price. Populated ONLY when it is genuinely higher than
   * `price` — the service drops it otherwise, so the client can render the
   * strikethrough on presence alone and can never show a fake discount.
   */
  @Field(() => MoneyModel, { nullable: true })
  compareAtPrice?: MoneyModel;

  /** Whole-number percent off, precomputed so every card doesn't do math. */
  @Field(() => Int, { nullable: true })
  discountPercent?: number;

  @Field({ nullable: true })
  countryCode?: string;

  @Field({ nullable: true })
  countryName?: string;

  @Field({ nullable: true })
  categorySlug?: string;

  @Field({ nullable: true })
  categoryName?: string;
}

@ObjectType('CategoryTile')
export class CategoryTileModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() name!: string;
  @Field({ nullable: true }) image?: string;
  @Field({ nullable: true }) icon?: string;

  /** Exact count — used for filter sidebars where precision is expected. */
  @Field(() => Int) productsCount!: number;

  /** Marketing-rounded count (nearest 100, rendered as "+N"). */
  @Field(() => Int) productsCountRounded!: number;
}

@ObjectType('CountryTile')
export class CountryTileModel {
  @Field() id!: string;
  /** ISO-3166 alpha-2. Doubles as the URL filter key: ?country=ma */
  @Field() code!: string;
  @Field() name!: string;
  /** Photographic tile for the homepage grid. */
  @Field({ nullable: true }) image?: string;
  /** Compact mark for dense UI (filter rows, search results). */
  @Field({ nullable: true }) flagSvg?: string;
  @Field(() => Int) productsCount!: number;
  @Field(() => Int) productsCountRounded!: number;
}

@ObjectType('CollectionTile')
export class CollectionTileModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() name!: string;
  @Field({ nullable: true }) image?: string;
  @Field(() => Int) productsCount!: number;
  @Field(() => Int) productsCountRounded!: number;
}

/** Pure artwork — the image IS the content. Alt is a11y/SEO, not copy. */
@ObjectType('Banner')
export class BannerModel {
  @Field() id!: string;
  @Field({ nullable: true }) alt?: string;
  @Field({ nullable: true }) image?: string;
  @Field({ nullable: true }) imageMobile?: string;
  @Field({ nullable: true }) href?: string;
  /** True when the slide links into Project 1 (the dropshipping service). */
  @Field() isExternal!: boolean;
}

/**
 * A badge-driven homepage rail ("Limited", "Top Selling", …).
 *
 * `badge` is echoed back so the client can build the "view more" link as
 * /all-products?badge=<value> without hardcoding any string of its own — the
 * whole section set stays configurable from the admin side.
 */
@ObjectType('ProductRail')
export class ProductRailModel {
  @Field() key!: string;
  @Field() badge!: string;
  @Field() title!: string;
  @Field(() => [ProductCardModel]) items!: ProductCardModel[];
  /** Total matching products, so "view more" can show what is left unseen. */
  @Field(() => Int) totalCount!: number;
}

/**
 * The entire homepage in one query.
 *
 * Cache policy (CLAUDE.md §5.1):
 *   key  catalog:v{ver}:home:{locale}
 *   ttl  300s
 *   inv  bumpVersion('catalog') on any catalog content mutation
 *
 * This is the single hottest path in the product. Six separate queries would be
 * six Redis round-trips and six cache entries to keep coherent; one document is
 * one GET, and a refresh-hammering visitor costs exactly that.
 */
@ObjectType('HomePage')
export class HomePageModel {
  @Field(() => [BannerModel]) banners!: BannerModel[];
  @Field(() => [ProductRailModel]) rails!: ProductRailModel[];
  @Field(() => [CategoryTileModel]) categories!: CategoryTileModel[];
  @Field(() => [CountryTileModel]) countries!: CountryTileModel[];
  @Field(() => [CollectionTileModel]) collections!: CollectionTileModel[];
}

@ObjectType('PageInfo')
export class PageInfoModel {
  @Field({ nullable: true }) endCursor?: string;
  @Field() hasNextPage!: boolean;
}

@ObjectType('ProductConnection')
export class ProductConnectionModel {
  @Field(() => [ProductCardModel]) items!: ProductCardModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;

  /**
   * Exact matching-row count (cached server-side; see CatalogService). Used
   * verbatim only for small results ("Showing 40 of 40 products").
   */
  @Field(() => Int) totalCount!: number;

  /**
   * Marketing-rounded figure (nearest 100). Whenever it differs from
   * totalCount the UI renders it with a "+" prefix and locale separators:
   * 41,207 → "+41,200". The public page never prints the precise number.
   */
  @Field(() => Int) totalCountRounded!: number;
}

@ObjectType('SearchSuggestion')
export class SearchSuggestionModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field({ nullable: true }) thumbnail?: string;
  @Field({ nullable: true }) categoryName?: string;
}
