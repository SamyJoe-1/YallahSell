import { ArgsType, Field, Int, registerEnumType } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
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

  /** Restrict to in-stock/available items. */
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  availableOnly?: boolean;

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
