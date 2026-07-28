import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  registerEnumType,
} from '@nestjs/graphql';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * Every admin list screen takes the SAME arguments.
 *
 * This type is the contract behind "one table template": the frontend's
 * DataTable serialises its state into these fields and nothing else, so a new
 * list page is a column definition plus a resolver — never a new query shape,
 * a new pagination convention, or a new way of spelling "search".
 */

export enum DatePreset {
  today = 'today',
  yesterday = 'yesterday',
  this_week = 'this_week',
  this_month = 'this_month',
  this_year = 'this_year',
  custom = 'custom',
  all = 'all',
}
registerEnumType(DatePreset, { name: 'DatePreset' });

export enum SortDir {
  asc = 'asc',
  desc = 'desc',
}
registerEnumType(SortDir, { name: 'SortDir' });

/**
 * Hard ceilings, not suggestions.
 *
 * `perPage` is capped at 200 because the page size is a client-supplied number
 * that reaches the database: uncapped, `perPage=1000000` is a one-request
 * denial of service that needs no authentication beyond a viewer token.
 *
 * `page` is capped because OFFSET pagination degrades linearly — MySQL walks
 * and discards every skipped row, so page 50,000 is a table scan wearing a
 * LIMIT. The UI asked for numbered pages (cursor pagination cannot express
 * "jump to page 97"), so the cost is accepted and then bounded.
 */
export const MAX_PER_PAGE = 200;
export const MAX_PAGE = 10_000;
export const DEFAULT_PER_PAGE = 25;

@ArgsType()
export class AdminListArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page: number = 1;

  @Field(() => Int, { defaultValue: DEFAULT_PER_PAGE })
  @IsInt()
  @Min(1)
  @Max(MAX_PER_PAGE)
  perPage: number = DEFAULT_PER_PAGE;

  /**
   * Free-text box. Each service decides which columns it spans — deliberately
   * NOT a client-supplied column list, which would let a caller search an
   * unindexed column and turn the search box into a scan generator.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  /**
   * Sort column as a WHITELISTED KEY, never a column name. Passing a raw column
   * through to `orderBy` is an injection surface even via an ORM, and it lets a
   * caller sort by an unindexed column at will.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  sort?: string;

  @Field(() => SortDir, { defaultValue: SortDir.desc })
  @IsIn(Object.values(SortDir))
  dir: SortDir = SortDir.desc;

  /**
   * Default `this_month`, matching the UI. An admin list with no date bound is
   * a full-table read the first time the table gets large; the default window
   * is what keeps the untouched page cheap.
   */
  @Field(() => DatePreset, { defaultValue: DatePreset.this_month })
  @IsIn(Object.values(DatePreset))
  datePreset: DatePreset = DatePreset.this_month;

  /** ISO date (YYYY-MM-DD). Read only when datePreset = custom. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  @Matches(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/)
  dateFrom?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  @Matches(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/)
  dateTo?: string;
}

/**
 * `adminStartExport`'s own args — `kind` lives on the DTO instead of a
 * separately named `@Args('kind')` sibling. Mixing a whole-object `@Args()`
 * capture with an individually named `@Args('kind')` on the same resolver
 * method makes Nest hand the object binder the FULL raw arguments map
 * (including `kind`) to validate against `AdminListArgs`, which never
 * declared it — `forbidNonWhitelisted` then rejects the request with
 * "property kind should not exist" on every export, permission check passed
 * or not.
 */
@ArgsType()
export class AdminExportArgs extends AdminListArgs {
  @Field()
  @IsString()
  @MaxLength(40)
  kind: string;
}

@ArgsType()
export class AdminUsersArgs extends AdminListArgs {
  /**
   * Role KEYS, not ids. The sidebar's "Finance" / "Operations" entries are a
   * static config of role keys, and keys survive a re-seed while autoincrement
   * ids do not — a bookmarked `?group=finance` must not silently become
   * "Warehouse" because the seed order changed.
   */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsString({ each: true })
  roleKeys?: string[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  verified?: boolean;
}

@ArgsType()
export class AdminProductsArgs extends AdminListArgs {
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  categoryId?: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  availability?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  inStock?: boolean;
}

@ArgsType()
export class AdminCountriesArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@ArgsType()
export class AdminLanesArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  toCountryCode?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@ArgsType()
export class AdminRolesArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  scope?: string;
}

@ArgsType()
export class AdminPermissionsArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  group?: string;
}

// ── Mutation inputs ──────────────────────────────────────────────────────────

/**
 * Money and rates arrive as STRINGS, never as GraphQL Float.
 *
 * A rate of 3.750000 through an IEEE-754 double is 3.7499999999999996 often
 * enough to matter, and the value is written straight into a DECIMAL column
 * that the entire pricing chain reads. The string is parsed into Prisma.Decimal
 * server-side; the wire format never gets a chance to round it.
 */
@InputType()
export class UpdateCountryInput {
  @Field(() => Int)
  @IsInt()
  id!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,6})?$/, { message: 'exchangeRate must be a positive decimal' })
  exchangeRate?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'deliveryFee must be a positive amount' })
  deliveryFee?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'callcenterFee must be a positive amount' })
  callcenterFee?: string;
}

@InputType()
export class UpsertLaneInput {
  @Field(() => Int) @IsInt() fromCountryId!: number;
  @Field(() => Int) @IsInt() toCountryId!: number;

  /**
   * TINYINT UNSIGNED in the schema, so 0–255 is the storable range. Bounded
   * here as well, because a value the column cannot hold becomes a driver
   * error instead of a field-level message.
   */
  @Field(() => Int) @IsInt() @Min(0) @Max(255) dispatchMinDays!: number;
  @Field(() => Int) @IsInt() @Min(0) @Max(255) dispatchMaxDays!: number;
  @Field(() => Int) @IsInt() @Min(0) @Max(255) deliveryMinDays!: number;
  @Field(() => Int) @IsInt() @Min(0) @Max(255) deliveryMaxDays!: number;

  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
}

@InputType()
export class SetUserRolesInput {
  @Field(() => ID) @IsString() userId!: string;
  @Field(() => [ID]) @IsString({ each: true }) roleIds!: string[];
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() primaryRoleId?: string;
}
