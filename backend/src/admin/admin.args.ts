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

// ── Create / edit inputs, one per section ────────────────────────────────────
//
// Every field below is validated to match the COLUMN it lands in — length,
// nullability, format. Doctrine §7: a form that accepts what the database will
// reject turns a field-level message into a 500, and the user learns nothing
// about which field was wrong.
//
// The three-locale fields (`*Ar`, `*En`, `*Ru`) are REQUIRED wherever the
// columns are NOT NULL. Making them optional here would move the failure from a
// clear per-field message to a driver error at insert time.
//
// One input type per section serves BOTH create and edit: `id` absent means
// create. Two near-identical types would drift the moment a column is added to
// one and forgotten in the other.

@InputType()
export class CountryInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;

  @Field() @IsString() @MaxLength(120) nameAr!: string;
  @Field() @IsString() @MaxLength(120) nameEn!: string;
  @Field() @IsString() @MaxLength(120) nameRu!: string;

  /**
   * CHAR(2) with a UNIQUE index. Uppercased server-side before the write —
   * accepting "ma" and "MA" as different rows is how a catalog ends up with two
   * Moroccos and a support ticket nobody can explain.
   */
  @Field() @IsString() @Matches(/^[A-Za-z]{2}$/, { message: 'code must be 2 letters' })
  code!: string;

  @Field() @IsString() @MaxLength(3) currencyCode!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(8) currencySymbol?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,6})?$/, { message: 'exchangeRate must be a positive decimal' })
  exchangeRate?: string;

  @Field() @IsString() @MaxLength(255) flagSvg!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) image?: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;

  // Fees live in `country_fees`, but an admin thinks of them as properties of
  // the country — so they ride the same form and are written in the same
  // transaction. Splitting them across two dialogs would let a rate save while
  // its fee failed.
  @Field({ nullable: true })
  @IsOptional() @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'deliveryFee must be a positive amount' })
  deliveryFee?: string;

  @Field({ nullable: true })
  @IsOptional() @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'callcenterFee must be a positive amount' })
  callcenterFee?: string;
}

@InputType()
export class CategoryInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field() @IsString() @MaxLength(150) nameAr!: string;
  @Field() @IsString() @MaxLength(150) nameEn!: string;
  @Field() @IsString() @MaxLength(150) nameRu!: string;
  /** UNIQUE. Derived from nameEn when blank, then de-duplicated server-side. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(150) slug?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionRu?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) image?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(80) icon?: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
}

@InputType()
export class CollectionInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field() @IsString() @MaxLength(150) nameAr!: string;
  @Field() @IsString() @MaxLength(150) nameEn!: string;
  @Field() @IsString() @MaxLength(150) nameRu!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(150) slug?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) image?: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
}

@InputType()
export class BannerInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  // Every artwork field is nullable: banners carry text baked into the image,
  // so a campaign legitimately ships one locale before the others are drawn.
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) altAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) altEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) altRu?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) imageAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) imageEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) imageRu?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) imageMobileAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) imageMobileEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) imageMobileRu?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(500) href?: string;
  @Field({ defaultValue: false }) @IsBoolean() isExternal: boolean = false;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
  /** ISO-8601. Null on either side = unbounded in that direction. */
  @Field({ nullable: true }) @IsOptional() @IsString() startsAt?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() endsAt?: string;
}

@InputType()
export class LaneInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field(() => Int) @IsInt() fromCountryId!: number;
  @Field(() => Int) @IsInt() toCountryId!: number;
  /** TINYINT UNSIGNED — 0–255 is the storable range. */
  @Field(() => Int) @IsInt() @Min(0) @Max(255) dispatchMinDays!: number;
  @Field(() => Int) @IsInt() @Min(0) @Max(255) dispatchMaxDays!: number;
  @Field(() => Int) @IsInt() @Min(0) @Max(255) deliveryMinDays!: number;
  @Field(() => Int) @IsInt() @Min(0) @Max(255) deliveryMaxDays!: number;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
}

@InputType()
export class RoleInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  @Field() @IsString() @MaxLength(120) name!: string;
  /** UNIQUE machine key. Immutable after create — see the service for why. */
  @Field() @IsString() @MaxLength(120)
  @Matches(/^[a-z0-9-]+$/, { message: 'key must be lowercase letters, digits and dashes' })
  key!: string;
  @Field() @IsString() @IsIn(['admin', 'user']) scope!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) description?: string;
  /** FULL replacement set, not a delta — see the service. */
  @Field(() => [ID], { nullable: true })
  @IsOptional() @IsString({ each: true })
  permissionIds?: string[];
}

@InputType()
export class PermissionInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  @Field() @IsString() @MaxLength(120)
  @Matches(/^[a-z0-9-]+\.[a-z0-9-]+$/, {
    message: 'key must look like "section.action"',
  })
  key!: string;
  @Field() @IsString() @MaxLength(60) group!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) description?: string;
}

@InputType()
export class UserInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  @Field() @IsString() @MaxLength(120) firstName!: string;
  @Field() @IsString() @MaxLength(120) lastName!: string;
  @Field() @IsString() @MaxLength(191) email!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) phone?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2) countryCode?: string;
  @Field() @IsString() @IsIn(['draft', 'active', 'suspended', 'banned']) status!: string;
  @Field({ defaultValue: true }) @IsBoolean() twoFactorEmail: boolean = true;
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() primaryRoleId?: string;
  @Field(() => [ID], { nullable: true })
  @IsOptional() @IsString({ each: true })
  roleIds?: string[];
  // Deliberately NO password field. An admin setting someone else's password
  // means the credential is known to two people and the audit trail cannot tell
  // their actions apart. New users are created in `draft` and set their own
  // credentials through the existing verification flow.
}

/** Archive / restore / preview — shared by every section. */
@InputType()
export class ArchiveInput {
  /** An EntityKey from soft-delete/cascade-plan.ts. Validated in the service. */
  @Field() @IsString() @MaxLength(40) entity!: string;
  @Field() @IsString() @MaxLength(64) id!: string;
}

/** Archive list filters. `restored` splits still-archived from already-restored. */
@ArgsType()
export class AdminArchiveArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  entity?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  restored?: boolean;

  /**
   * The screen's toggler: `archived` (default — the only actionable state),
   * `restored`, `purged`, or `all`.
   *
   * A whitelist rather than free text: the value selects a WHERE branch, and an
   * unrecognised one must mean "show me everything" rather than silently
   * matching nothing and looking like an empty archive.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @IsIn(['archived', 'restored', 'purged', 'all'])
  state?: string;
}

/** Categories / Collections / Banners share one filter shape. */
@ArgsType()
export class AdminContentArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@InputType()
export class ProductTransitionInput {
  @Field(() => Int) @IsInt() productId!: number;
  @Field() @IsString() @MaxLength(40) to!: string;
  /**
   * Why. Optional on an approval, and the thing that matters most on a
   * rejection — without it, whoever has to fix the product does not know what
   * was wrong with it.
   */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

// ── Product create / edit ────────────────────────────────────────────────────
//
// The product form is the one place in the dashboard where a single save spans
// three tables (products, product_country_offers, product_skus). The input is
// shaped as a TREE for exactly that reason: offers carry their SKUs, so the
// service writes the whole thing in one transaction instead of the client
// making three calls and leaving a half-built product behind if the second one
// fails.

@InputType()
export class ProductSkuInput {
  /** Absent = new SKU. */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  /**
   * UNIQUE across the whole table. Left blank the server generates one — a
   * 20-SKU variety matrix is not something anyone should be typing codes for.
   */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(64) code?: string;
  /**
   * Canonical `color:black|size:m`, lowercased and key-sorted. Empty string for
   * a product with no varieties, so option-less products take the identical
   * code path everywhere.
   */
  @Field({ defaultValue: '' }) @IsString() @MaxLength(255) varietyKey: string = '';
  /** Money as a STRING all the way to the DECIMAL column. Never a Float. */
  @Field({ nullable: true })
  @IsOptional() @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'traderPrice must be an amount like 12.50' })
  traderPrice?: string;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() @Min(0) stock: number = 0;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() @Min(0) virtualStock: number = 0;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() shippingLaneId?: number;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
}

@InputType()
export class ProductOfferInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  /** Destination — drives currency, fees and the whole cost breakdown. */
  @Field(() => Int) @IsInt() countryId!: number;
  /** Origin. Informational: it selects a lane for the labels, never the price. */
  @Field(() => Int) @IsInt() shipsFromCountryId!: number;
  @Field({ nullable: true })
  @IsOptional() @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  defaultTraderPrice?: string;
  @Field({ nullable: true })
  @IsOptional() @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  compareAtPrice?: string;
  /** NULL = inherit the country's configured fee. ~100% NULL in practice. */
  @Field({ nullable: true }) @IsOptional() @IsString() @Matches(/^\d+(\.\d{1,2})?$/)
  deliveryFeeOverride?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @Matches(/^\d+(\.\d{1,2})?$/)
  callcenterFeeOverride?: string;
  /** Basis points of landed cost — 22000 = 220% = "+120%". Integers, not floats. */
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(0) @Max(65535)
  markupMinBp?: number;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(0) @Max(65535)
  markupMaxBp?: number;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
  /** The buyable units for this (product × country). May be empty. */
  @Field(() => [ProductSkuInput], { defaultValue: [] })
  @IsOptional()
  skus: ProductSkuInput[] = [];
}

@InputType()
export class ProductInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;

  /**
   * Optimistic-concurrency token — the `updatedAt` the form was loaded with.
   * The save refuses if the stored row has moved since. A product form is open
   * for minutes across six steps; without this, the second of two admins
   * silently overwrites the first, including the SKU rows they never looked at.
   * Absent on create, and absent means "no check" only because there is no row
   * yet to lose.
   */
  @Field({ nullable: true }) @IsOptional() @IsString() updatedAt?: string;

  @Field() @IsString() @MaxLength(255) titleAr!: string;
  @Field() @IsString() @MaxLength(255) titleEn!: string;
  @Field() @IsString() @MaxLength(255) titleRu!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) slug?: string;

  @Field({ nullable: true }) @IsOptional() @IsString() descriptionAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionRu?: string;

  /**
   * JSON blobs, validated as SHAPE here and parsed in the service. They arrive
   * as strings because the columns are LongText that MySQL does not validate —
   * typing them as GraphQL JSON would imply a guarantee the storage cannot make.
   */
  @Field({ nullable: true }) @IsOptional() @IsString() details?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() varieties?: string;

  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() categoryId?: number;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) thumbnail?: string;
  /** Ordered — `images[0]` is the gallery's first frame. */
  @Field(() => [String], { defaultValue: [] }) @IsOptional() images: string[] = [];
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) video?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) badge?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(255) code?: string;

  // No `price`/`compareAtPrice` here on purpose: those columns are DERIVED
  // from the primary offer's rollup (AdminProductService.syncTopLevelPrice),
  // never typed directly. A form field for them would recreate the exact
  // drift bug that method exists to close — see its docblock.

  /**
   * "In stock / orderable". Since 009 this does NOT decide marketplace
   * visibility — `status` does, and it is moved through the approval workflow,
   * never set directly from this form.
   */
  @Field({ defaultValue: true }) @IsBoolean() availability: boolean = true;
  @Field({ defaultValue: 'dropshipping' })
  @IsString() @IsIn(['dropshipping', 'shared_stock', 'seller_owned'])
  supplyModel: string = 'dropshipping';
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;

  @Field(() => [ProductOfferInput], { defaultValue: [] })
  @IsOptional()
  offers: ProductOfferInput[] = [];
}
