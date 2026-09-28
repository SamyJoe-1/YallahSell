import {
  ArgsType,
  Field,
  InputType,
  Int,
  registerEnumType,
} from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Locale } from '../catalog.models';

/**
 * Sort options for the All Products listing.
 *
 * Every one of these is backed by a composite index whose trailing column is
 * the sort column (see 001_catalog_expansion.sql), so the database never
 * filesorts a filtered result set.
 */
export enum ProductSort {
  /** Editorial order — the default everywhere. */
  DEFAULT = 'DEFAULT',
  NEWEST = 'NEWEST',
  PRICE_ASC = 'PRICE_ASC',
  PRICE_DESC = 'PRICE_DESC',
}
registerEnumType(ProductSort, { name: 'ProductSort' });

/**
 * Fulfillment-type filter dimension for the All Products listing.
 *
 * This is NOT a visibility gate — `isDropshipping` stopped gating marketplace
 * existence (owner-confirmed). It is a pure "which kind of product" filter,
 * matching the two independent "In House" / "Services" checkboxes on the
 * listing sidebar. `IN_HOUSE` = `isDropshipping === true`; `SERVICES` =
 * `isDropshipping === false`. Neither/both selected = no filter.
 */
export enum FulfillmentType {
  IN_HOUSE = 'IN_HOUSE',
  SERVICES = 'SERVICES',
}
registerEnumType(FulfillmentType, { name: 'FulfillmentType' });

@ArgsType()
export class ProductsArgs {
  @Field(() => Locale, { defaultValue: Locale.en })
  @IsEnum(Locale)
  locale: Locale = Locale.en;

  /** Category slugs. Multiple values are OR-ed within the facet. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(1, 150, { each: true })
  categories?: string[];

  /** ISO-3166 alpha-2 country codes. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(2, 2, { each: true })
  countries?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(1, 150, { each: true })
  collections?: string[];

  /**
   * Badge values. This is how "view more" from a homepage rail carries its
   * section through to the listing page.
   */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Length(1, 120, { each: true })
  badges?: string[];

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  minPrice?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  maxPrice?: number;

  /**
   * @deprecated No longer has any effect. `availability` (the "Shown"/"Hidden"
   * storefront toggle) is now an unconditional part of the public-visibility
   * gate (see `CatalogService.buildWhere`) — it can no longer be opted out of
   * from a public argument, since that would let a caller bypass the gate.
   * Kept only so an existing client sending this field does not break.
   */
  @Field({ nullable: true, deprecationReason: 'No longer has any effect.' })
  @IsOptional()
  @IsBoolean()
  availableOnly?: boolean;

  /**
   * Filter by fulfillment type — "In House" (drop-shipping) vs "Services"
   * (wholesale). Two independent checkboxes on the frontend: passing both, or
   * neither, means no filter (show everything).
   */
  @Field(() => [FulfillmentType], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsEnum(FulfillmentType, { each: true })
  fulfillmentTypes?: FulfillmentType[];

  /** Free-text query. Runs through the same FULLTEXT path as the search box. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  q?: string;

  @Field(() => ProductSort, { defaultValue: ProductSort.DEFAULT })
  @IsEnum(ProductSort)
  sort: ProductSort = ProductSort.DEFAULT;

  /**
   * Keyset cursor from the previous page's `pageInfo.endCursor`.
   *
   * Cursor pagination, not OFFSET, is deliberate: `LIMIT 40 OFFSET 16000` makes
   * MySQL walk and discard 16,000 rows before returning anything. A keyset seek
   * costs the same on page 400 as on page 1 — and it cannot skip or duplicate a
   * row when the underlying data shifts between page loads.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Length(1, 200)
  after?: string;

  /**
   * 1-based page number for numbered pagination (owner-directed: the listing
   * needs clickable page numbers, and a page that survives a refresh or a
   * browser back-step — neither is possible with an opaque keyset cursor,
   * which cannot be reconstructed from a URL alone).
   *
   * Deliberately OFFSET (`skip`), not a cursor walk, when present — the
   * documented reason `after` exists (`LIMIT 40 OFFSET 16000` walks and
   * discards rows) is real for an unbounded table, but this catalog is
   * bounded (~10k products, see CLAUDE.md §5.1's sizing table) and the result
   * is cache-aside behind `CatalogService.products` (6h TTL, invalidated on
   * write) — so a deep page pays the scan at most once per filter
   * combination per cache window, not once per request. `after` remains the
   * cheap path for straight next/prev consumers; `page` is for direct jumps
   * and wins when both are sent.
   */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;

  /** Hard-capped: an unbounded list is a denial-of-service vector (§6). */
  @Field(() => Int, { defaultValue: 40 })
  @IsInt()
  @Min(1)
  @Max(60)
  limit: number = 40;
}

@ArgsType()
export class SearchArgs {
  @Field(() => Locale, { defaultValue: Locale.en })
  @IsEnum(Locale)
  locale: Locale = Locale.en;

  @Field()
  @IsString()
  @Length(1, 120)
  q!: string;

  @Field(() => Int, { defaultValue: 8 })
  @IsInt()
  @Min(1)
  @Max(20)
  limit: number = 8;
}

/**
 * "Services" tab lead form.
 *
 * Every bound here is deliberate: this is an unauthenticated write, so the DTO
 * is the first and cheapest place to reject junk. Lengths match the column
 * widths in 006 exactly (CLAUDE.md §7 — validation must mirror the schema, or
 * the difference shows up as a production truncation error).
 *
 * References arrive as SLUG and ISO CODE, never as database ids: the client has
 * no business naming a primary key, and a slug is the value it already holds.
 */
@InputType()
export class ServiceRequestInput {
  @Field()
  @IsString()
  @Length(2, 120)
  name!: string;

  /** Digits, spaces, dashes, parens and an optional leading `+`. Normalized
   *  server-side before storage. */
  @Field()
  @IsString()
  @Length(6, 32)
  @Matches(/^\+?[\d\s()-]{6,32}$/, { message: 'phone must be a valid number' })
  phone!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsEmail({}, { message: 'email must be a valid address' })
  @Length(3, 191)
  email?: string;

  @Field({ defaultValue: false })
  @IsBoolean()
  wantsLogistics: boolean = false;

  @Field({ defaultValue: false })
  @IsBoolean()
  wantsCallcenter: boolean = false;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Length(0, 1000)
  note?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Length(1, 255)
  productSlug?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Length(2, 3)
  countryCode?: string;

  @Field(() => Locale, { defaultValue: Locale.en })
  @IsEnum(Locale)
  locale: Locale = Locale.en;
}
