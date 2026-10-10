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

// ─────────────────────────────────────────────────────────────────────────────
// Product detail (migration 005)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * How a variety group renders. EXPLICIT, from the data — never inferred at
 * render time. A colour NAME cannot be turned into a colour by code
 * ("Navy Marl", "Off White", "Rose Gold"), so a swatch must carry its own hex.
 * The key-name heuristic (`color` / `colour` / `اللون`) is applied ONCE, in the
 * service, only for legacy rows that never declared a type — the client always
 * receives a resolved `kind` and never guesses.
 */
export enum VarietyKind {
  swatch = 'swatch',
  chip = 'chip',
  image = 'image',
}
registerEnumType(VarietyKind, { name: 'VarietyKind' });

@ObjectType('VarietyValue')
export class VarietyValueModel {
  /** Canonical, lowercased token — the half of `variety_key` after the colon. */
  @Field() value!: string;
  /** Human label for display AND for the swatch tooltip. */
  @Field() label!: string;
  /** Present for `swatch` groups. Null here means "render as a chip instead". */
  @Field({ nullable: true }) hex?: string;
  /** Second stop for melange/two-tone swatches. */
  @Field({ nullable: true }) hex2?: string;
  @Field({ nullable: true }) image?: string;
}

@ObjectType('VarietyGroup')
export class VarietyGroupModel {
  /** Canonical key — the half of `variety_key` before the colon. */
  @Field() key!: string;
  @Field() label!: string;
  @Field(() => VarietyKind) kind!: VarietyKind;
  @Field(() => [VarietyValueModel]) values!: VarietyValueModel[];
}

/** One resolved axis of a SKU's combination, ready to print. */
@ObjectType('SkuSelection')
export class SkuSelectionModel {
  @Field() key!: string;
  @Field() value!: string;
}

/**
 * Ships From / Dispatch / Delivery — read off `shipping_lanes`, never off the
 * product. Pre-formatted as ranges here because the range is what every screen
 * shows, and three screens inventing "1-3 days" independently is three bugs.
 *
 * DECLARED BEFORE ProductSkuModel ON PURPOSE. `emitDecoratorMetadata` writes a
 * `design:type` reference that is evaluated EAGERLY when the referring class is
 * defined — not lazily like the `@Field(() => X)` thunk beside it. Declaring
 * this below its consumer therefore throws "Cannot access 'OfferLogisticsModel'
 * before initialization" at import time and takes the whole API down on boot.
 * Order is load-bearing here; do not move it back.
 */
@ObjectType('OfferLogistics')
export class OfferLogisticsModel {
  @Field() shipsFromCode!: string;
  @Field() shipsFromName!: string;
  /** e.g. "0–1" — unit-less; the client appends its own localized "days". */
  @Field({ nullable: true }) dispatchDays?: string;
  @Field({ nullable: true }) deliveryDays?: string;
  /** True when origin = destination, so the UI can say "Domestic". */
  @Field() domestic!: boolean;
}


/** A cross-sell edge on a merchant's own SKU (private Information tab only). */
@ObjectType('SkuCrossSell')
export class SkuCrossSellModel {
  @Field() code!: string;
  @Field(() => MoneyModel) unitPrice!: MoneyModel;
}

@ObjectType('ProductSku')
export class ProductSkuModel {
  @Field() id!: string;
  @Field() code!: string;

  /**
   * Canonical combination, e.g. `color:black|size:m`. Empty string for a
   * product with no varieties. The client matches its picker state against
   * this — an O(1) map lookup over rows it already holds, never a request.
   */
  @Field() varietyKey!: string;

  @Field(() => [SkuSelectionModel]) selection!: SkuSelectionModel[];

  /** The seller's own cost. Platform SKUs always have one (DB CHECK). */
  @Field(() => MoneyModel) traderPrice!: MoneyModel;

  /**
   * traderPrice + the country's fulfillment fee. Computed server-side with
   * Decimal arithmetic so the headline figure is exact; the client never adds
   * two money strings together.
   */
  @Field(() => MoneyModel) costToDoor!: MoneyModel;

  /** Profit-Safe Range — costToDoor × the country's markup band. */
  @Field(() => MoneyModel) suggestedMin!: MoneyModel;
  @Field(() => MoneyModel) suggestedMax!: MoneyModel;

  /** `virtual_stock` — the public number. Never a mutation input. */
  @Field(() => Int) stock!: number;
  @Field() inStock!: boolean;

  /**
   * "On request" gate (023): TRUE when nobody has ever saved a real stock
   * figure for this SKU (still at its default `stock = 0`). The client must
   * not render `stock`/`inStock` while this is true — show "On Request"
   * instead, the same way `showPrice: false` swaps out the price widget.
   */
  @Field() onRequest!: boolean;

  /**
   * The RESOLVED "show price" decision for this SKU (017): the SKU's own
   * override if it set one, otherwise the product's default. Dropshipping
   * only — a wholesale row never reaches this model at all. FALSE means the
   * client must not render `traderPrice`/`costToDoor`/`suggestedMin/Max` and
   * should show the "contact our Account Managers" widget instead. Sent as a
   * flat, already-resolved boolean so no client re-implements the
   * SKU-overrides-product inheritance rule.
   */
  @Field() showPrice!: boolean;

  /**
   * The lane THIS stock travels (007). Two SKUs in the same country offer are
   * routinely two different lanes — one arriving from AE, one already inside
   * SA — and they therefore have different Ships From / Dispatch / Delivery.
   *
   * Resolved server-side from `shipping_lane_id`, falling back to the offer's
   * lane when the SKU doesn't override. Never null: the buy box always has a
   * lane to render, so the client needs no fallback branch of its own.
   */
  @Field(() => OfferLogisticsModel) logistics!: OfferLogisticsModel;

  /**
   * PRIVATE INFORMATION VIEW ONLY (merchant link) — the merchant's configured
   * up-sell price and cross-sell edges for THIS SKU. Absent everywhere else, so
   * the public payload is byte-for-byte what it was.
   */
  @Field(() => MoneyModel, { nullable: true }) upSellPrice?: MoneyModel;
  @Field(() => [SkuCrossSellModel], { nullable: true })
  crossSells?: SkuCrossSellModel[];
}

/**
 * One selling country: everything needed to repaint the entire buy box.
 *
 * The whole set ships in the product payload (≤6 offers × ≤40 SKUs — small),
 * so switching the country chip is LOCAL STATE. No refetch, no spinner, no URL
 * change, and price/currency/SKU/logistics/calculator all recompute in the same
 * frame.
 */
@ObjectType('CountryOffer')
export class CountryOfferModel {
  @Field() countryCode!: string;
  @Field() countryName!: string;
  @Field({ nullable: true }) flagSvg?: string;
  @Field() currencyCode!: string;
  @Field({ nullable: true }) currencySymbol?: string;
  /**
   * Local-currency units per 1 USD, as a decimal string. Null for USD countries.
   * Powers the display-only "USD" toggle on the price band; never used for a
   * mutation decision.
   */
  @Field({ nullable: true }) usdRate?: string;

  /**
   * Call-centre + delivery, ALREADY SUMMED. The split is real in the database
   * and is used for internal margin accounting; it deliberately does not exist
   * in this payload, so no client can render it and no tooltip can leak it.
   */
  @Field(() => MoneyModel) fulfillmentFee!: MoneyModel;

  @Field(() => OfferLogisticsModel) logistics!: OfferLogisticsModel;

  /** Platform stock only. A seller's private share is not public availability. */
  @Field(() => Int) availableUnits!: number;

  @Field(() => [ProductSkuModel]) skus!: ProductSkuModel[];
}

/**
 * Product detail document.
 *
 * Cache policy (CLAUDE.md §5.1):
 *   key  catalog:v{ver}:product:{slug}:{locale}
 *   ttl  600s
 *   inv  bumpVersion('catalog') on any catalog write
 * One `getOrLoad` per page view, single-flight: a seller hammering refresh
 * costs one Redis GET, not a query chain.
 */
@ObjectType('ProductDetail')
export class ProductDetailModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field({ nullable: true }) description?: string;

  @Field({ nullable: true }) thumbnail?: string;
  @Field(() => [String]) images!: string[];
  @Field({ nullable: true }) video?: string;

  @Field({ nullable: true }) badge?: string;
  @Field(() => BadgeColor, { nullable: true }) badgeColor?: BadgeColor;
  @Field({ nullable: true }) categorySlug?: string;
  @Field({ nullable: true }) categoryName?: string;

  /**
   * Fulfillment-type dimension, not a visibility gate (owner-confirmed): a
   * product with `isDropshipping = false` is a Services-only product. It
   * still has a public page once `status`/`availability` clear the gate; the
   * storefront uses this to pick the default tab and to swap the
   * Dropshipping tab's content for a "switch to Services" message.
   */
  @Field() isDropshipping!: boolean;

  /**
   * What the product COMES IN. Not the authority on what can be bought — that
   * is the SKU list per offer. A product may advertise 4 colours × 5 sizes and
   * stock 6 of the 20 combinations; the picker resolves that in memory.
   */
  @Field(() => [VarietyGroupModel]) varieties!: VarietyGroupModel[];

  /** Free-form spec rows parsed out of `details`, for the description panel. */
  @Field(() => [SkuSelectionModel]) specs!: SkuSelectionModel[];

  @Field(() => [CountryOfferModel]) offers!: CountryOfferModel[];

  /**
   * TRUE only on the unlisted `/p/<token>/<slug>` document: the storefront then
   * shows the single "Information" tab instead of Dropshipping / Services.
   * Absent (null) on the public document.
   */
  @Field({ nullable: true }) privateView?: boolean;
}

@ObjectType('SearchSuggestion')
export class SearchSuggestionModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field({ nullable: true }) thumbnail?: string;
  @Field({ nullable: true }) categoryName?: string;
}
