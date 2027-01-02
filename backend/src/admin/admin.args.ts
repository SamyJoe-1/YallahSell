import { SHOPIFY_FORMATS, type ShopifyFormat } from './shopify-export';
import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumberString,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  IsDate,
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
  /** Rolling: today and the 89 days before it. */
  last_90 = 'last_90',
  this_year = 'this_year',
  /** Same window as `custom`, date-only (no time component) on both bounds. */
  custom_date = 'custom_date',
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
   *
   * Sections that support it (orders, products) accept a pasted list of ids /
   * references / SKU codes here. The length cap is generous enough for a long
   * paste; the token count is bounded again in the service (see
   * `OrdersService.MAX_SEARCH_TOKENS`), so each paste is still bounded index
   * ranges, not a scan.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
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
   * Default `all`. It used to be `this_month`, and that was a bug with a
   * calendar for a trigger.
   *
   * WHAT IT DID: on the 1st of every month, every admin list emptied itself.
   * Users 0 of 8, products 2 of 1091, roles 0 of 2 — no error, no warning, just
   * a dashboard reporting that the business had no data. It presents as "the
   * database is gone", which is the single most alarming way for a filter
   * default to fail, and it recurs twelve times a year.
   *
   * WHY THE OLD REASONING WAS WRONG: the window was defended as keeping an
   * untouched page cheap, but these queries are already `ORDER BY <indexed
   * column> LIMIT 25`. Removing the `created_at` range does not make them read
   * the table — it lets the optimizer walk the index in order and stop after 25
   * rows, which is if anything cheaper than seeking into a range first.
   *
   * A time window is the right DEFAULT for a genuine time series (orders,
   * logs), where "recent" is what the screen is for. It is the wrong default
   * for a reference list: nobody opens Users to ask who registered this month,
   * they open it to ask who the users are. Those screens can set their own
   * preset — this is the floor, not a policy.
   */
  @Field(() => DatePreset, { defaultValue: DatePreset.all })
  @IsIn(Object.values(DatePreset))
  datePreset: DatePreset = DatePreset.all;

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

  /**
   * Explicit row selection. When the user has ticked rows on the table and hits
   * Export, the checked ids come through here and the list is narrowed to
   * exactly them — filters, sort and pagination still apply on top, so a
   * selection that spans pages exports whole. Empty / omitted ⇒ export the
   * whole filtered set, as before.
   *
   * Capped so a hand-built request cannot turn one export into a 100k-item
   * `IN (...)`. The UI can only ever tick what a page shows.
   */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  @MaxLength(20, { each: true })
  ids?: string[];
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
/**
 * `kind` selects the fetcher AND column set (see `fetcherFor`). The rest of
 * the fields below are not new filters — each one already exists, word for
 * word, on that section's own list-args class (`AdminProductsArgs.countryCode`,
 * `AdminUsersArgs.status`, …). They are repeated here ONLY because a single
 * GraphQL mutation needs one fixed args shape; `fetcherFor` reads back just
 * the subset its own kind declared, exactly as the on-screen list query does.
 * Adding a filter to an existing generic screen means adding it here once —
 * never a new mutation, never a per-section args class.
 */
@ArgsType()
export class AdminExportArgs extends AdminListArgs {
  @Field()
  @IsString()
  @MaxLength(40)
  kind: string;

  /** `shopify-products` only (Export Center). Every other kind is always xlsx. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsIn(SHOPIFY_FORMATS)
  format?: ShopifyFormat;

  // Products
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  categoryId?: number;
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  categoryIds?: number[];
  @Field({ nullable: true }) @IsOptional() @IsBoolean() availability?: boolean;
  @Field({ nullable: true }) @IsOptional() @IsBoolean() inStock?: boolean;
  @Field({ nullable: true }) @IsOptional() @IsBoolean() hasOrders?: boolean;
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['dropshipping', 'wholesale'])
  saleType?: string;
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  traderIds?: number[];
  // Shared: Products / Users / Service-Requests
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;
  // Users
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsString({ each: true })
  roleKeys?: string[];
  @Field({ nullable: true }) @IsOptional() @IsBoolean() verified?: boolean;
  // Shared: Countries / Lanes / Users
  @Field({ nullable: true }) @IsOptional() @IsBoolean() active?: boolean;
  // Lanes
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  toCountryCode?: string;
  // Roles
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  scope?: string;
  // Permissions
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  group?: string;
  // Shared: Users.status / Service-Requests.status — different enums, so left
  // unvalidated here; each list-args class still enforces its own @IsIn on
  // the SCREEN query, this is export-only and each fetcher reads it for its
  // own kind alone.
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;
  // Service-Requests
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['logistics', 'callcenter', 'full'])
  service?: string;
  @Field({ nullable: true }) @IsOptional() @IsBoolean() hasAccount?: boolean;
  // Wallet transactions (WalletTxnListArgs). `txnStatus`/`txnKind`, not
  // `status`/`kind` — those names are already taken (the mutation's own
  // `kind` discriminator, and Users/Service-Requests' shared `status` above).
  // Left as plain strings rather than importing the real GraphQL enums
  // (WalletTxnStatusGql etc.) from `wallet.models.ts`, which already imports
  // AdminListArgs FROM this file — that import would run the other way too.
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  txnStatus?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  txnKind?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  docType?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  orderRef?: string;
  // The wallet filter panel's "Type" (delivered / returned / refunded …). Was
  // missing, so an export under that filter silently ignored it.
  @Field({ nullable: true })
  @IsOptional()
  @IsIn([
    'delivered',
    'returned',
    'refunded',
    'other_order',
    'withdrawal',
    'invoice_payment',
    'adjustment',
    'payout',
    'compensate',
    'deduct',
  ])
  category?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(3)
  currencyCode?: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() minAmount?: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() maxAmount?: string;
  // The Wallet filter panel's two multi-value chips (Order ID, Source) —
  // same bounds as WalletTxnListArgs so the sheet can't be a wider door.
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  orderIds?: string[];
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  countryIds?: number[];
  /** `trader-wallet-txn` only. */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  productIds?: number[];
  // Bank Accounts (BankAccountListArgs)
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  userId?: string;
}

@ArgsType()
export class AdminUsersArgs extends AdminListArgs {
  /** Only the account managers of any of these merchants. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @ArrayMaxSize(100)
  @Matches(/^\d{1,18}$/, { each: true })
  managesIds?: string[];

  /** Merchants: order sorts and figures over all time instead of 48h / 30d. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['all'])
  period?: string;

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

  /** The `users.active` kill-switch — "Access: enabled/disabled" filter. */
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  verified?: boolean;

  /** Affiliate (099): only users registered through this user's referral link. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  referredBy?: string;

  /** Agency (127): only members of this agency (`users.agency_id`). */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  agencyId?: string;

  /** Only users managed by this account manager (`users.account_manager_id`). */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,18}$/)
  accountManagerId?: string;
}

@ArgsType()
export class AdminProductsArgs extends AdminListArgs {
  /**
   * SERVER-SET ONLY (127 agency): the agency's merchant ids (strings, sorted).
   * Deliberately NOT a GraphQL field; part of the cache key via `args`.
   * The validator decorators are still REQUIRED: the global ValidationPipe is
   * `whitelist + forbidNonWhitelisted`, and an undecorated property on the args
   * class is rejected on EVERY request ("property agencyMerchantIds should not
   * exist") — it took down the whole Products list. No `@Field`, so a client
   * still cannot send it.
   */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  agencyMerchantIds?: string[];

  /**
   * SERVER-SET ONLY (merchant My Products): also include the Dropshipping
   * products this merchant picked. The resolver overwrites it for every caller
   * — a client-supplied value is never trusted.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  savedByMerchantId?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  categoryId?: number;

  /** Products in ANY of these categories. */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  categoryIds?: number[];

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  availability?: boolean;

  /**
   * ONE combined Status filter: an approval-pipeline status
   * (moderator_approval … rejected_admin) OR the two post-approval views
   * `listed` / `hidden` (= accepted_admin AND availability true / false).
   * Anything else is ignored by the service rather than erroring.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  inStock?: boolean;

  /** All-time order history: true = on at least one order, false = never ordered. */
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  hasOrders?: boolean;

  /** Products Stats: `all` sorts on all-time figures instead of 48h / 7d. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['all'])
  period?: string;

  /**
   * "This merchant's products" — products carrying at least one live wholesale
   * SKU owned by him.
   *
   * A STRING, not an Int: user ids are BIGINT and JavaScript numbers stop being
   * exact above 2^53. Every other user id on this API crosses the wire as a
   * string for the same reason, and one endpoint quietly disagreeing is how a
   * filter starts matching the wrong merchant on a large table.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;

  /** `dropshipping` | `wholesale`. A Both product matches either. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['dropshipping', 'wholesale'])
  saleType?: string;

  /** Products with ANY of these traders assigned (the join table, not per-SKU). */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsInt({ each: true })
  traderIds?: number[];
}

@ArgsType()
export class AdminCountriesArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@ArgsType()
export class AdminCitiesArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  countryId?: number;
}

@ArgsType()
export class AdminAreasArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  cityId?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  countryId?: number;
}

@ArgsType()
export class AdminTradersArgs extends AdminListArgs {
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
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY CURRENCY IS ITS OWN INPUT, SEPARATE FROM `CountryInput` AND FROM FEES
 * ─────────────────────────────────────────────────────────────────────────────
 * This used to ride inside one combined country form. The owner's instruction
 * was explicit: identity (name/code/artwork), currency/exchange, and fees are
 * THREE forms, on three screens, because a screen that mixes "what is this
 * country called" with "what does the call centre cost" makes every edit touch
 * fields the editor did not come to change. This input is the Exchange Rates
 * screen's own — nothing else writes these three columns.
 */
@InputType()
export class UpdateCountryCurrencyInput {
  @Field(() => Int)
  @IsInt()
  id!: number;

  @Field() @IsString() @MaxLength(3) currencyCode!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  currencySymbol?: string;

  @Field()
  @IsString()
  @Matches(/^\d+(\.\d{1,6})?$/, {
    message: 'exchangeRate must be a positive decimal',
  })
  exchangeRate!: string;
}

/**
 * The Shipping Lanes screen's own fee fields — delivery and call-center, the
 * two the owner asked to sit "below the lane rows" on that page rather than on
 * the country identity form. `country_fees` also carries a markup band, but no
 * screen currently edits it here, so it is left untouched by this input the
 * same way it always was: `updateCountryFees` preserves whatever is already on
 * the row.
 */
@InputType()
export class UpdateCountryFeesInput {
  @Field(() => Int)
  @IsInt()
  id!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'deliveryFee must be a positive amount',
  })
  deliveryFee?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, { message: 'rtoFee must be a positive amount' })
  rtoFee?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'callcenterFee must be a positive amount',
  })
  callcenterFee?: string;
  // The up-sell / cross-sell margin amounts moved to `MarginProfile` (037) —
  // Finance → Margin Profiles, not this fee form.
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
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  primaryRoleId?: string;
}

/**
 * Bulk "Assign / Unassign account manager" from the Users list.
 * `managerId` null → clear it on every selected user.
 */
@InputType()
export class AssignAccountManagerInput {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  userIds!: string[];

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  managerId?: string | null;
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

/**
 * IDENTITY ONLY: name in three locales, ISO code, artwork, ordering.
 *
 * Deliberately does NOT carry currency, exchange rate, or fees — those write
 * through `UpdateCountryCurrencyInput` and `UpdateCountryFeesInput` on their
 * own screens (Exchange Rates, Shipping Lanes). This is the split the owner
 * asked for: three short forms instead of one form that mixes what a country
 * is called with what it costs to fulfil.
 *
 * `currencyCode`/`exchangeRate` are absent from the write on purpose, not just
 * from this DTO — see `saveCountry`. A brand-new country still gets a working
 * row: the columns carry schema defaults (`USD`, rate `1.000000`) until the
 * Exchange Rates screen sets the real ones, so nothing downstream ever reads a
 * NULL currency.
 */
@InputType()
export class TraderInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  /**
   * Display name. No uniqueness constraint in the DB — two traders may have
   * the same name as long as their codes differ (the code is the UNIQUE key).
   */
  @Field() @IsString() @MaxLength(120) name!: string;
  /**
   * 1–3 uppercase letters. UNIQUE in the database. Uppercased server-side
   * before the write — "xyz" and "XYZ" are the same trader, and accepting
   * both would let the join table silently fan out under two codes.
   */
  @Field()
  @IsString()
  @Matches(/^[A-Za-z]{1,3}$/, { message: 'code must be 1–3 letters' })
  code!: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
}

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
  @Field()
  @IsString()
  @Matches(/^[A-Za-z]{2}$/, { message: 'code must be 2 letters' })
  code!: string;

  @Field() @IsString() @MaxLength(255) flagSvg!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
}

@InputType()
export class CityInput {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  id?: string;
  @Field(() => Int) @IsInt() countryId!: number;
  @Field() @IsString() @IsNotEmpty() @MaxLength(190) nameEn!: string;
  @Field() @IsString() @IsNotEmpty() @MaxLength(190) nameAr!: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 })
  @IsInt()
  @Min(0)
  @Max(32767)
  sortOrder: number = 0;
}

@InputType()
export class AreaInput {
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  id?: string;
  @Field(() => ID) @IsNumberString() cityId!: string;
  @Field() @IsString() @IsNotEmpty() @MaxLength(190) nameEn!: string;
  @Field() @IsString() @IsNotEmpty() @MaxLength(190) nameAr!: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 })
  @IsInt()
  @Min(0)
  @Max(32767)
  sortOrder: number = 0;
}

@InputType()
export class CategoryInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field() @IsString() @MaxLength(150) nameAr!: string;
  @Field() @IsString() @MaxLength(150) nameEn!: string;
  @Field() @IsString() @MaxLength(150) nameRu!: string;
  /** UNIQUE. Derived from nameEn when blank, then de-duplicated server-side. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  slug?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionRu?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  icon?: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
}

@InputType()
export class CollectionInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field() @IsString() @MaxLength(150) nameAr!: string;
  @Field() @IsString() @MaxLength(150) nameEn!: string;
  @Field() @IsString() @MaxLength(150) nameRu!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  slug?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
}

@InputType()
export class BannerInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  // Every artwork field is nullable: banners carry text baked into the image,
  // so a campaign legitimately ships one locale before the others are drawn.
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altAr?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altEn?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altRu?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imageAr?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imageEn?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imageRu?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imageMobileAr?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imageMobileEn?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imageMobileRu?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  href?: string;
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
  @Field()
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-z0-9-]+$/, {
    message: 'key must be lowercase letters, digits and dashes',
  })
  key!: string;
  @Field() @IsString() @IsIn(['admin', 'user']) scope!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
  /** FULL replacement set, not a delta — see the service. */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsString({ each: true })
  permissionIds?: string[];
}

@InputType()
export class PermissionInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  @Field()
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-z0-9-]+\.[a-z0-9-]+$/, {
    message: 'key must look like "section.action"',
  })
  key!: string;
  @Field() @IsString() @MaxLength(60) group!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
}

@InputType()
export class UserInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  @Field() @IsString() @MaxLength(120) firstName!: string;
  @Field() @IsString() @MaxLength(120) lastName!: string;
  /**
   * The public handle. Optional ON CREATE ONLY — omitted, the server derives
   * one from the email and de-duplicates it, which is what the migration did
   * for every existing row. On edit, omitting it leaves the current handle
   * alone; it is never cleared, because the column is NOT NULL.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  username?: string;
  @Field() @IsString() @MaxLength(191) email!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;
  /** Selected dial code, digits only. When sent, `phone` is the raw local
   * part and the server normalizes it to E.164 (see `normalizePhone`). */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' })
  phoneDialCode?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;
  @Field()
  @IsString()
  @IsIn(['draft', 'active', 'suspended', 'banned'])
  status!: string;
  @Field({ defaultValue: true }) @IsBoolean() twoFactorEmail: boolean = true;
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  primaryRoleId?: string;
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsString({ each: true })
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

/**
 * Bulk archive — what the shared bulk-action bar sends when an admin ticks
 * rows and picks "Archive". One entity, many ids, archived as ONE batch.
 * Capped so a selection cannot be turned into an unbounded fan-out of cascade
 * plans in a single request.
 */
@InputType()
export class ArchiveManyInput {
  @Field() @IsString() @MaxLength(40) entity!: string;
  @Field(() => [String])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  ids!: string[];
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

/**
 * Activity-log list filters — "user, section and action", the three the owner
 * asked for, on top of the shared search + date window.
 *
 * All three are plain equality/contains narrows, never a client-supplied
 * column: `section` and `action` map to `entity_type` / `action`, and `actor`
 * is matched as an id when it is all digits and as an `actor_label` contains
 * otherwise. The date window is the one that matters at scale — it is what
 * prunes the monthly partitions of a table that is the largest in the system.
 */
@ArgsType()
export class AdminActivityArgs extends AdminListArgs {
  /** `entity_type` — exact. The section prefix of the dotted action verb. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  section?: string;

  /** Full dotted verb, exact — e.g. `order.status_changed`. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  action?: string;

  /** A numeric actor id (exact) or a fragment of the captured actor label. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  actor?: string;
}

/** Categories / Collections / Banners share one filter shape. */
@ArgsType()
export class AdminContentArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

/**
 * "Services Requests" list (the catalog Services-tab lead form).
 *
 * `search` spans name / phone / email — deliberately unindexed columns, which
 * is fine here: `service_requests` takes one write per storefront submission
 * and an operator searches it a handful of times a day (migration 006 §"NOT
 * indexed"). Every other filter is an indexed equality.
 */
@ArgsType()
export class AdminServiceRequestsArgs extends AdminListArgs {
  /** `service_request_status` — new | contacted | closed. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['new', 'contacted', 'closed'])
  status?: string;

  /**
   * Which service was asked for. `logistics` / `callcenter` match the single
   * boolean; `full` means BOTH were ticked ("Full Operation" in the UI). Not an
   * enum on the row — the table stores two independent booleans on purpose.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['logistics', 'callcenter', 'full'])
  service?: string;

  /** ISO-2 country code the enquiry came from. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  /** true = submitted while signed in (userId set); false = guest. */
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  hasAccount?: boolean;
}

/**
 * Update one service request from the admin screen — status transition, an
 * internal follow-up note, or both in one save. Neither field is required: the
 * dialog sends whichever the operator touched.
 */
@InputType()
export class ServiceRequestUpdateInput {
  /** `service_requests.id` — BIGINT, so a string on the wire. */
  @Field(() => ID)
  @IsNumberString()
  id!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['new', 'contacted', 'closed'])
  status?: string;

  /** Staff-written. Mirrors the VARCHAR(1000) column; empty string clears it. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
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
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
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
   * Unique per (code, saleType, merchant) since 012 — so one code may exist
   * once as drop-shipping and once per merchant as wholesale, and a second use
   * inside one of those scopes is a validation error. Left blank the server
   * generates one: a 20-SKU variety matrix is not something anyone should be
   * typing codes for.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;
  /**
   * WHICH TAB THIS ROW CAME FROM. `dropshipping` is the default because a
   * product with no declared type has no place anywhere — and because every
   * SKU that existed before 012 is one.
   */
  @Field({ defaultValue: 'dropshipping' })
  @IsIn(['dropshipping', 'wholesale'])
  saleType: string = 'dropshipping';
  /**
   * REQUIRED on a wholesale row, REFUSED on a drop-shipping one — there is no
   * wholesale stock without a merchant to attribute it to, which is why the
   * form makes you pick the merchant before it will show you a SKU grid.
   *
   * String for the same BIGINT-precision reason as `AdminProductsArgs.merchantId`.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  /**
   * Canonical `color:black|size:m`, lowercased and key-sorted. Empty string for
   * a product with no varieties, so option-less products take the identical
   * code path everywhere.
   */
  @Field({ defaultValue: '' }) @IsString() @MaxLength(255) varietyKey: string =
    '';
  /** Money as a STRING all the way to the DECIMAL column. Never a Float. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'traderPrice must be an amount like 12.50',
  })
  traderPrice?: string;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() @Min(0) stock: number = 0;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() @Min(0) virtualStock: number =
    0;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  shippingLaneId?: number;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  /**
   * Which of the product's assigned traders this drop-shipping row belongs to
   * — drives the `{country}-{trader}-…` code prefix client-side. Refused on a
   * wholesale row the same way `merchantId` is required there: traders are a
   * drop-shipping concept. NULL is legal — a row need not name a trader.
   */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  traderId?: number;
}

@InputType()
export class ProductOfferInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  /** Destination — drives currency, fees and the whole cost breakdown. */
  @Field(() => Int) @IsInt() countryId!: number;
  /** Origin. Informational: it selects a lane for the labels, never the price. */
  @Field(() => Int) @IsInt() shipsFromCountryId!: number;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  defaultTraderPrice?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  compareAtPrice?: string;
  /** NULL = inherit the country's configured fee. ~100% NULL in practice. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  deliveryFeeOverride?: string;
  /** NULL = inherit CountryFee.rtoFee. Negotiated per-product return rate. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  rtoFeeOverride?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  callcenterFeeOverride?: string;
  /** Basis points of landed cost — 22000 = 220% = "+120%". Integers, not floats. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  markupMinBp?: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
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
   * Agency only: create/edit this product AS that merchant. The resolver checks
   * the id is inside the agency scope; any other caller sending it is ignored.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;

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
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  slug?: string;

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
  /**
   * Suggested/editable search keywords, same tolerant JSON-array-as-string
   * treatment as `details`/`varieties` above — a bounded VARCHAR(500) column,
   * not a user-uploaded blob, but validated the same way for consistency.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  keywords?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  categoryId?: number;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  thumbnail?: string;
  /** Ordered — `images[0]` is the gallery's first frame. */
  @Field(() => [String], { defaultValue: [] }) @IsOptional() images: string[] =
    [];
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  video?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  badge?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  code?: string;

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
  /**
   * HOW THIS PRODUCT IS SOLD (012) — the multi-select on step 1.
   *
   * Defaults to drop-shipping-only: that is the business default, and it means
   * every existing caller and every existing product keeps its exact behaviour
   * without sending the field.
   *
   * "At least one" is NOT validated here by a decorator, because the rule spans
   * two fields — it is checked in the service (with a message naming the fix)
   * and again by `ck_products_sale_type` in the database, which is what holds
   * under a concurrent write or a hand-written SQL edit.
   */
  @Field({ defaultValue: true }) @IsBoolean() isDropshipping: boolean = true;
  @Field({ defaultValue: false }) @IsBoolean() isWholesale: boolean = false;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;

  @Field(() => [ProductOfferInput], { defaultValue: [] })
  @IsOptional()
  offers: ProductOfferInput[] = [];

  /**
   * IDs of traders assigned to this product. When provided, the join table is
   * synced to exactly this set. Absent means "leave the current assignments
   * alone", so older clients that do not send this field do not wipe traders.
   */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  traderIds?: number[];
}

// ── The three dedicated product pages ────────────────────────────────────────
//
// `ProductInput` above stays exactly as it is: it is the CREATE wizard's input,
// where the whole tree has to land in one transaction because a product with a
// price and nothing to sell is not a product.
//
// EDITING is a different problem. Once the product exists, its information, its
// markets and its stock are three separate screens owned by three separate
// grants, and each has to save on its own. Sending the whole tree from the SKU
// page to change one price would mean that page also writes the title, the
// gallery and every stock level it merely happened to have loaded — so a save
// from the SKU tab would silently revert whatever someone changed on the
// information tab thirty seconds earlier. That is a lost update with extra
// steps, and no optimistic-lock token can catch it, because the client really
// did read the row it is now overwriting.
//
// Hence three narrow inputs. Each carries ONLY the fields its page owns, so a
// field a page cannot see is a field that page cannot write.

/**
 * Page 1 — product information.
 *
 * No money, no markets, no stock, no `status`: this input physically cannot
 * express them. That is the point — the guarantee is structural, not a rule
 * somebody has to remember to enforce in the service.
 */
@InputType()
export class ProductContentInput {
  @Field(() => Int) @IsInt() id!: number;
  /** The `updatedAt` the page was loaded with. See ProductInput.updatedAt. */
  @Field({ nullable: true }) @IsOptional() @IsString() updatedAt?: string;

  @Field() @IsString() @MaxLength(255) titleAr!: string;
  @Field() @IsString() @MaxLength(255) titleEn!: string;
  @Field() @IsString() @MaxLength(255) titleRu!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  slug?: string;

  @Field({ nullable: true }) @IsOptional() @IsString() descriptionAr?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionEn?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() descriptionRu?: string;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  categoryId?: number;
  /**
   * Editorial pill (`products.badge`) — a curated VARCHAR, not an enum. The
   * Information page offers a fixed list; anything up to 120 chars is accepted
   * here. Sent verbatim, so an untouched value round-trips rather than being
   * cleared; `null`/empty stores NULL (no badge).
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  badge?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  thumbnail?: string;
  /** Ordered — `images[0]` is the gallery's first frame. */
  @Field(() => [String], { defaultValue: [] }) @IsOptional() images: string[] =
    [];
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  video?: string;
  /** JSON array as a string, same tolerant treatment as everywhere else. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  keywords?: string;

  /**
   * Sale type (012), editable from the Information page as well as the wizard.
   *
   * DEFAULTS MATCH THE COLUMN DEFAULTS, and that matters more here than on the
   * wizard input: an older client that does not send these fields would
   * otherwise silently rewrite a wholesale product into a drop-shipping one.
   * `AdminProductService.assertSaleTypeChangeSafe` still refuses to untick a
   * type that holds SKUs, so the worst such a client can do is be refused.
   */
  @Field({ defaultValue: true }) @IsBoolean() isDropshipping: boolean = true;
  @Field({ defaultValue: false }) @IsBoolean() isWholesale: boolean = false;
  /**
   * Whole-product default for the "contact our Account Managers" price gate
   * (017), editable from the Information page. Defaults to `true` (matches
   * the column default) so an older client that doesn't send this field
   * cannot silently hide a product's price.
   */
  @Field({ defaultValue: true }) @IsBoolean() showPrice: boolean = true;
  /**
   * Whole-product stock visibility gate. Off ⇒ the storefront hides stock
   * everywhere this product sells, unless a SKU overrides via ProductSku.showRequest.
   */
  @Field({ defaultValue: true }) @IsBoolean() showRequest: boolean = true;

  /**
   * Traders assigned to this product (`product_traders`). Undefined leaves
   * the join table untouched — same "omitted means don't touch" rule as
   * everything else on this input. Setting a trader here never retroactively
   * changes any already-stored SKU's code; only a brand-new SKU picks it up.
   */
  @Field(() => [Int], { nullable: true })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  traderIds?: number[];
}

/**
 * One SKU as the MARKETS page knows it.
 *
 * `stock`/`virtualStock` are OPTIONAL and permission-gated. The page sends them
 * only for a caller holding `products.stock` (the field is a disabled `0` for
 * everyone else), and `saveMarkets` discards them server-side for anyone without
 * that grant — so a `products.skus`-only user still cannot move a unit from
 * here, and a SKU they create starts at zero until somebody with the stock
 * grant says otherwise.
 */
@InputType()
export class ProductMarketSkuInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;
  /**
   * Which table on the Markets page this row came from.
   *
   * Defaults to `dropshipping` so a client that predates the Wholesale table
   * behaves exactly as it did — see `AdminProductService.widen`, which used to
   * pin every row to that value and no longer can.
   */
  @Field({ defaultValue: 'dropshipping' })
  @IsIn(['dropshipping', 'wholesale'])
  saleType: string = 'dropshipping';
  /**
   * REQUIRED on a wholesale row, REFUSED on a drop-shipping one. Enforced in
   * `AdminProductService.save`, by `ck_sku_merchant` in MySQL, and by the form
   * — three layers, because unattributed wholesale stock is a merchant's goods
   * with no owner.
   *
   * String for BIGINT precision, like every other user id on this API.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
  @Field({ defaultValue: '' }) @IsString() @MaxLength(255) varietyKey: string =
    '';
  /** Money as a STRING all the way to the DECIMAL column. Never a Float. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/, {
    message: 'traderPrice must be an amount like 12.50',
  })
  traderPrice?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  shippingLaneId?: number;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  /**
   * Real units, and what the storefront shows (defaults to equal). OPTIONAL and
   * PERMISSION-GATED: the Markets & SKUs page sends these only for a caller who
   * holds `products.stock`, and `saveMarkets` discards them for anyone else —
   * see `AdminProductService.widen`. Absent means "leave the warehouse alone":
   * an existing row keeps its count, a brand-new row starts at zero.
   */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  virtualStock?: number;
  /** Perishable products only: expiry of the units this edit ADDS to this platform row. */
  @Field(() => Date, { nullable: true })
  @IsOptional()
  @IsDate()
  expiresAt?: Date | null;
  /** Same field as `ProductSkuInput.traderId` — see there. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  traderId?: number;
}

@InputType()
export class ProductMarketOfferInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field(() => Int) @IsInt() countryId!: number;
  @Field(() => Int) @IsInt() shipsFromCountryId!: number;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  defaultTraderPrice?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  compareAtPrice?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  deliveryFeeOverride?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  rtoFeeOverride?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d+(\.\d{1,2})?$/)
  callcenterFeeOverride?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  markupMinBp?: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  markupMaxBp?: number;
  @Field({ defaultValue: true }) @IsBoolean() active: boolean = true;
  @Field(() => Int, { defaultValue: 0 }) @IsInt() sortOrder: number = 0;
  @Field(() => [ProductMarketSkuInput], { defaultValue: [] })
  @IsOptional()
  skus: ProductMarketSkuInput[] = [];
}

/**
 * Page 2 — markets, variants and SKUs.
 *
 * `varieties` travels with the offers rather than on the information page
 * because the option DEFINITION and the SKU rows that reference it have to be
 * validated against each other in one transaction. Split across two saves,
 * deleting the "Size" option on one page would orphan every SKU on the other.
 *
 * The money fields are permission-gated in the resolver, not omitted here: the
 * same page owns them, just not for every user. See `adminSaveProductMarkets`.
 */
@InputType()
export class ProductMarketsInput {
  @Field(() => Int) @IsInt() id!: number;
  @Field({ nullable: true }) @IsOptional() @IsString() updatedAt?: string;
  /** The option definition. JSON array as a string. */
  @Field({ nullable: true }) @IsOptional() @IsString() varieties?: string;
  /**
   * Sale type (012) — now set from THIS page, since the toggle that gates the
   * Drop-shipping/Wholesale cards lives here rather than on the information
   * page. Always sent — an omitted flag defaults to the column default
   * server-side, which would silently retype the product.
   */
  @Field() @IsBoolean() isDropshipping!: boolean;
  @Field() @IsBoolean() isWholesale!: boolean;
  /**
   * The "Show price on marketplace" gate (017) — moved here from the Information
   * page to sit with Sale type and the money it governs. Defaults to `true`
   * (matches the column default) so an older client that omits it cannot
   * silently hide a product's price.
   */
  @Field({ defaultValue: true }) @IsBoolean() showPrice: boolean = true;
  /**
   * Whole-product stock visibility gate. Off ⇒ the storefront hides stock
   * everywhere this product sells, unless a SKU overrides via ProductSku.showRequest.
   */
  @Field({ defaultValue: true }) @IsBoolean() showRequest: boolean = true;
  @Field(() => [ProductMarketOfferInput], { defaultValue: [] })
  @IsOptional()
  offers: ProductMarketOfferInput[] = [];
}

/**
 * Page 3 — one SKU's stock.
 *
 * DELIBERATELY ONE SKU AT A TIME, and deliberately absolute values rather than
 * deltas. Stock is the number the order path decrements with an atomic
 * conditional UPDATE; a bulk "save all rows" here would be a single transaction
 * holding row locks across every SKU of a 6-market × 40-variant product while
 * customers are trying to buy them.
 *
 * `expectedStock` is what makes an absolute value safe: the write only lands if
 * the row still holds the number this page displayed. Without it, an admin who
 * opened the page when stock was 40, and types 45 while 3 units sold, silently
 * re-creates the 3 units that just left the warehouse.
 */
@InputType()
export class SkuStockInput {
  @Field(() => ID) @IsString() skuId!: string;
  /** Real physical units — admin truth, and what orders decrement. */
  @Field(() => Int) @IsInt() @Min(0) stock!: number;
  /**
   * What the storefront shows. Defaults to equal to `stock` on a new SKU and
   * may be set lower deliberately (scarcity, a buffer held back for an existing
   * order pipeline). Never higher — see the check in the service.
   */
  @Field(() => Int) @IsInt() @Min(0) virtualStock!: number;
  /** The `stock` value the page rendered. The write refuses if it moved. */
  @Field(() => Int) @IsInt() @Min(0) expectedStock!: number;
  /** Why. Free text, recorded on the activity entry — never on the row. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
  /** Perishable products only: expiry of the units this edit ADDS to this platform row. */
  @Field(() => Date, { nullable: true })
  @IsOptional()
  @IsDate()
  expiresAt?: Date | null;
}

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

@InputType()
export class AdminSetPasswordInput {
  @Field(() => ID) @IsString() @IsNotEmpty() userId!: string;

  @Field()
  @Matches(PASSWORD_RULE, {
    message:
      'Password must be at least 8 characters and include upper, lower and a number.',
  })
  newPassword!: string;
}
