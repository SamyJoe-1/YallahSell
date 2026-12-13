import { Field, ID, Int, ObjectType } from '@nestjs/graphql';

/**
 * Row + page models for every admin list.
 *
 * One `PageInfo` shape for all of them. The frontend's pagination row is a
 * single component precisely because it never has to ask which list it is
 * rendering — the envelope is identical, so the component is too.
 */

@ObjectType('AdminPageInfo')
export class PageInfoModel {
  @Field(() => Int) page!: number;
  @Field(() => Int) perPage!: number;
  @Field(() => Int) total!: number;
  @Field(() => Int) totalPages!: number;
  /** 1-based index of the first row on this page; 0 when empty. */
  @Field(() => Int) from!: number;
  @Field(() => Int) to!: number;
  /**
   * True when the requested page did not exist and the server served page 1
   * instead. The client rewrites the URL on this flag so a reload doesn't
   * reproduce the same surprise.
   */
  @Field() clamped!: boolean;
}

// ── Users ────────────────────────────────────────────────────────────────────

@ObjectType('AdminRoleChip')
export class RoleChipModel {
  @Field() id!: string;
  @Field() key!: string;
  @Field() name!: string;
  @Field() scope!: string;
}

/**
 * A role option for the roles/primary-role pickers — `RoleChipModel` plus
 * `permissionIds`, kept as a SEPARATE type rather than added to the chip.
 * `RoleChipModel` also backs `AdminUserRowModel.roles`, populated per row on
 * every Users list page; gluing a role's full permission set onto that would
 * mean every row on that list carries every permission id of every role its
 * user holds, for a value the list never displays. This type exists only for
 * the two pickers that actually need the union.
 */
@ObjectType('AdminRoleOption')
export class RoleOptionModel {
  @Field() id!: string;
  @Field() key!: string;
  @Field() name!: string;
  @Field() scope!: string;
  @Field(() => [ID]) permissionIds!: string[];
}

/**
 * A user row.
 *
 * PII IS NULLABLE BY DESIGN. `firstName`, `lastName`, `email` and `phone` are
 * resolved to null for a viewer without `users.viewPii`, server-side, before
 * the payload is built. Hiding a column in the client would still ship the
 * value over the wire and into the browser's memory and network log — which is
 * not "hidden", it is "not displayed".
 */
@ObjectType('AdminUserRow')
export class AdminUserRowModel {
  @Field() id!: string;
  @Field() username!: string;
  @Field({ nullable: true }) firstName?: string;
  @Field({ nullable: true }) lastName?: string;
  @Field({ nullable: true }) email?: string;
  @Field({ nullable: true }) phone?: string;
  @Field({ nullable: true }) avatar?: string;
  @Field({ nullable: true }) countryCode?: string;
  @Field() status!: string;
  /** The admin kill-switch (`users.active`). Orthogonal to `status`. */
  @Field() active!: boolean;
  @Field() emailVerified!: boolean;
  @Field() phoneVerified!: boolean;
  @Field() twoFactorEmail!: boolean;
  /** Every role held, primary first. */
  @Field(() => [RoleChipModel]) roles!: RoleChipModel[];
  /** Count of ABAC overrides — a non-zero value means "role alone is a lie". */
  @Field(() => Int) overrideCount!: number;
  @Field({ nullable: true }) storeName?: string;
  /** `account_manager_id` — the assigned account manager, NULL when none. */
  @Field({ nullable: true }) accountManagerId?: string;
  /** That manager's display name (staff, not PII). NULL when unassigned or the
   *  manager row was archived. */
  @Field({ nullable: true }) accountManagerLabel?: string;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

/** Average price one unit sold for, in one currency (Products Stats). */
@ObjectType('AdminProductSelling')
export class AdminProductSellingModel {
  @Field() currencyCode!: string;
  @Field() currencySymbol!: string;
  @Field() price!: string;
  @Field(() => Int) units!: number;
}

@ObjectType('AdminProductStats')
export class AdminProductStatsModel {
  @Field(() => Int) productId!: number;
  @Field(() => Int) orders48h!: number;
  @Field(() => Int) orders30d!: number;
  @Field(() => Int) ordersTotal!: number;
  @Field(() => Int) stockNet!: number;
  @Field(() => [AdminProductSellingModel]) selling!: AdminProductSellingModel[];
}

/** One merchant's order counts — rolling 48h and 30 days (Merchants page). */
@ObjectType('AdminAgentCallType')
export class AdminAgentCallTypeModel {
  @Field() type!: string;
  @Field(() => Int) orders!: number;
  @Field(() => Int) calls!: number;
}

@ObjectType('AdminAgentUncalled')
export class AdminAgentUncalledModel {
  @Field() type!: string;
  @Field(() => Int) orders!: number;
}

@ObjectType('AdminAgentUncalledOrder')
export class AdminAgentUncalledOrderModel {
  @Field() id!: string;
  @Field() status!: string;
}

@ObjectType('AdminMerchantStats')
export class AdminMerchantStatsModel {
  @Field() merchantId!: string;
  @Field(() => Int) orders48h!: number;
  @Field(() => Int) orders30d!: number;
  @Field(() => Int) orders!: number;
  @Field(() => Int) confirmDenom!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) cancelled!: number;
  @Field(() => Int) shipDenom!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) returned!: number;
  @Field(() => Int, { nullable: true }) calls48h?: number;
  @Field(() => Int, { nullable: true }) calls30d?: number;
  @Field(() => Int, { nullable: true }) calls?: number;
  @Field(() => [AdminAgentCallTypeModel], { nullable: true })
  today?: AdminAgentCallTypeModel[];
  @Field(() => [AdminAgentUncalledModel], { nullable: true })
  uncalled?: AdminAgentUncalledModel[];
}

@ObjectType('AdminManagedCount')
export class AdminManagedCountModel {
  @Field() managerId!: string;
  @Field(() => Int) merchants!: number;
}

/** One assignable account manager, for the Assign dialog's picker. */
@ObjectType('AccountManagerOption')
export class AccountManagerOptionModel {
  @Field() id!: string;
  @Field() label!: string;
}

@ObjectType('AdminUserPage')
export class AdminUserPageModel {
  @Field(() => [AdminUserRowModel]) rows!: AdminUserRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Traders / Sellers ────────────────────────────────────────────────────────

@ObjectType('AdminTraderRow')
export class AdminTraderRowModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field() code!: string;
  @Field() active!: boolean;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

@ObjectType('AdminTraderPage')
export class AdminTraderPageModel {
  @Field(() => [AdminTraderRowModel]) rows!: AdminTraderRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/** Minimal option for pickers (product form trader assignment). */
@ObjectType('AdminTraderOption')
export class AdminTraderOptionModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field() code!: string;
}

// ── Products ─────────────────────────────────────────────────────────────────

/** One country a product is offered in — the Markets column shows the flag
 *  alone, with the country name in a hover tooltip. */
@ObjectType('AdminProductMarket')
export class AdminProductMarketModel {
  @Field() code!: string;
  @Field() name!: string;
  @Field({ nullable: true }) flagSvg?: string;
}

@ObjectType('AdminProductRow')
export class AdminProductRowModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  /** Arabic title. Carried for the export; the list UI shows `title` only. */
  @Field({ nullable: true }) titleAr?: string;
  @Field({ nullable: true }) thumbnail?: string;
  @Field({ nullable: true }) categoryName?: string;
  /**
   * How this product is sold (012). Two independent flags, not one string:
   * a product can be drop-shipping, wholesale, or both, and `isDropshipping`
   * is half the marketplace gate — the list renders it as a badge so an
   * operator can see at a glance which rows the storefront can even show.
   */
  @Field() isDropshipping!: boolean;
  @Field() isWholesale!: boolean;
  @Field() availability!: boolean;
  /**
   * The approval-workflow status (009). `accepted_admin` is the ONLY value the
   * public marketplace shows — the list uses it to decide whether the "View"
   * row action opens the storefront page or sits disabled as "Under review".
   */
  @Field() status!: string;
  /** ISO codes of every country this product is offered in. Kept for the CSV
   *  export; the list UI reads `markets` instead. */
  @Field(() => [String]) countryCodes!: string[];
  /** Same countries as `countryCodes`, carrying the display name + flag the
   *  Markets column renders. */
  @Field(() => [AdminProductMarketModel]) markets!: AdminProductMarketModel[];
  /** Traders assigned to this product (step 1's checklist) — the list row's own copy, not a lookup. */
  @Field(() => [AdminTraderOptionModel]) traders!: AdminTraderOptionModel[];
  @Field(() => Int) skuCount!: number;
  @Field(() => Int) availableUnits!: number;
  /**
   * The price the list's "Price" column shows:
   *   • drop-shipping product → cheapest trader price across its offers;
   *   • otherwise, a wholesale ("Services") product → the merchant's lowest
   *     configured selling price (`product_sell_prices.sell_price`).
   * NULL when neither exists — the UI then renders "(-)" for a Services
   * product with no price set, or "—" when there is nothing to price.
   */
  @Field({ nullable: true }) fromPrice?: string;
  @Field({ nullable: true }) currencyCode?: string;
  /** Display glyph for `currencyCode` (`country.currency_symbol`, code as
   *  fallback) — the Price column renders this, not the code. */
  @Field({ nullable: true }) currencySymbol?: string;
  /**
   * Services (wholesale) side of the Stock / Price columns. `availableUnits` /
   * `fromPrice` above are drop-shipping only; these are read from the wholesale
   * SKU rows — summed stock and the cheapest SKU price. Scoped to the pinned
   * merchant when there is one, so a merchant never sees another's numbers.
   */
  // Nullable ON PURPOSE: list pages are cached in Redis (24h) and a page cached
  // before this field existed has no value — non-null would 500 it until a flush.
  @Field(() => Int, { nullable: true }) servicesUnits?: number;
  @Field({ nullable: true }) servicesPrice?: string;
  @Field({ nullable: true }) servicesCurrencySymbol?: string;
  @Field() createdAt!: string;
  /** Last edit to the product row. Carried for the export ("Modified"). */
  @Field() updatedAt!: string;
  /** Creator's user id (072). Nullable: older cached pages lack it, and old rows may have no known creator. */
  @Field({ nullable: true }) createdById?: string;
  /** `#<id> <username>` for a `users.viewPii` holder, `#<id>` otherwise — filled per request in the resolver, never cached. */
  @Field({ nullable: true }) createdByLabel?: string;
  /**
   * Merchant "My Products" only: where the row came from — 'marketplace'
   * (picked from Dropshipping, read-only) or 'services' (his own). Null for
   * staff lists. Nullable: older cached pages lack it.
   */
  @Field({ nullable: true }) source?: string;
  /** 138: stock tracked in expiring batches. Nullable: pages cached before this field lack it. */
  @Field({ nullable: true }) perishable?: boolean;
}

@ObjectType('AdminProductPage')
export class AdminProductPageModel {
  @Field(() => [AdminProductRowModel]) rows!: AdminProductRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Services Requests (catalog Services-tab lead form) ───────────────────────

/**
 * One row of the "Services Requests" screen.
 *
 * `productId` / `countryId` are NULL-able because a lead outlives the listing
 * that produced it (migration 006: `ON DELETE SET NULL`). `userId` NULL means
 * GUEST, not unknown — the storefront form is usable without an account by
 * design; when a signed-in seller happens to submit it, `userLabel` carries
 * their name. `wantsLogistics` / `wantsCallcenter` stay two booleans, never one
 * enum — "Full Operation" is the label the UI renders when both are true.
 */
@ObjectType('AdminServiceRequestRow')
export class AdminServiceRequestRowModel {
  @Field() id!: string;
  @Field() name!: string;
  @Field() phone!: string;
  @Field({ nullable: true }) email?: string;
  @Field() wantsLogistics!: boolean;
  @Field() wantsCallcenter!: boolean;
  /** Staff-written follow-up note (`service_requests.note`). */
  @Field({ nullable: true }) note?: string;
  /** `new` | `contacted` | `closed`. */
  @Field() status!: string;
  /** Where the lead came from — `product_page` today. */
  @Field() source!: string;
  /** UI locale at submission time (`en` / `ar`). */
  @Field() locale!: string;
  @Field({ nullable: true }) productId?: string;
  @Field({ nullable: true }) productTitle?: string;
  @Field({ nullable: true }) productSlug?: string;
  @Field({ nullable: true }) countryCode?: string;
  @Field({ nullable: true }) countryName?: string;
  /** Set only when a signed-in seller submitted — otherwise a guest lead. */
  @Field({ nullable: true }) userId?: string;
  @Field({ nullable: true }) userLabel?: string;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

@ObjectType('AdminServiceRequestPage')
export class AdminServiceRequestPageModel {
  @Field(() => [AdminServiceRequestRowModel])
  rows!: AdminServiceRequestRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Countries / exchange rates ───────────────────────────────────────────────

/** One rate CHANGE (never a check) — the History dialog's row. */
@ObjectType('ExchangeRateHistoryRow')
export class ExchangeRateHistoryRowModel {
  @Field() id!: string;
  @Field(() => Int) countryId!: number;
  @Field() countryName!: string;
  @Field() countryCode!: string;
  @Field() currencyCode!: string;
  @Field() oldRate!: string;
  @Field() newRate!: string;
  /** 'manual' | 'auto' | 'sync'. */
  @Field() source!: string;
  /** The feed that supplied the number (auto/sync); null for manual. */
  @Field({ nullable: true }) provider?: string;
  /** Who changed it; null = the scheduled job. */
  @Field({ nullable: true }) changedByName?: string;
  /** ISO-8601, UTC. */
  @Field() changedAt!: string;
}

@ObjectType('ExchangeRateSyncResult')
export class ExchangeRateSyncResultModel {
  /** False = no feed answered; nothing was changed. */
  @Field() ok!: boolean;
  @Field({ nullable: true }) provider?: string;
  /** Countries whose rate moved. */
  @Field(() => Int) updated!: number;
  /** Countries checked whose rate was already current. */
  @Field(() => Int) unchanged!: number;
  /** Per-country lines the owner should look at (held jumps, missing codes). */
  @Field(() => [String]) notes!: string[];
  @Field() message!: string;
}

@ObjectType('AdminCountryRow')
export class AdminCountryRowModel {
  @Field() id!: string;
  /** When the rate last CHANGED (ISO, UTC); null = not changed since tracking began. */
  @Field({ nullable: true }) rateUpdatedAt?: string;
  @Field() code!: string;
  @Field() name!: string;
  /** Arabic name. Carried for the export; the list UI shows `name` only. */
  @Field({ nullable: true }) nameAr?: string;
  @Field({ nullable: true }) flagSvg?: string;
  /** Uploaded country image (root-relative path). Export renders it embedded. */
  @Field({ nullable: true }) image?: string;
  @Field(() => Int) sortOrder!: number;
  @Field() currencyCode!: string;
  @Field({ nullable: true }) currencySymbol?: string;
  /** Units of local currency per 1 USD. */
  @Field() exchangeRate!: string;
  /** exchangeRate inverted — "1 <local> = $x" — computed once, server-side. */
  @Field() usdPerUnit!: string;
  @Field() active!: boolean;
  @Field(() => Int) productsCount!: number;
  /** How many lanes deliver INTO this country. 0 = nothing can be shipped here. */
  @Field(() => Int) inboundLanes!: number;
  /** Live cities / areas under this country — the Cities and Areas columns. */
  @Field(() => Int) citiesCount!: number;
  @Field(() => Int) areasCount!: number;
  /** Delivery + call-center fee, summed. Null when country_fees is unconfigured. */
  @Field({ nullable: true }) fulfillmentFee?: string;
  /** The three fees split apart — carried for the export. Null = no fee row. */
  @Field({ nullable: true }) deliveryFee?: string;
  @Field({ nullable: true }) rtoFee?: string;
  @Field({ nullable: true }) callcenterFee?: string;
}

/**
 * ONE country, with every field any of the three edit screens needs —
 * identity, currency, and fees together in one shape, even though no single
 * screen writes all of them. The list row (`AdminCountryRowModel`) carries only
 * `nameEn` (as `name`) and a summed `fulfillmentFee`; a form needs the three
 * locales, `sortOrder`, `image`, and the two fees split apart to edit them
 * individually. Reusing the list model would either force a second server round
 * trip per locale or leak a summed number into a field meant to hold one half
 * of it.
 */
@ObjectType('AdminCountryDetail')
export class AdminCountryDetailModel {
  @Field() id!: string;
  @Field() nameAr!: string;
  @Field() nameEn!: string;
  @Field() nameRu!: string;
  @Field() code!: string;
  @Field({ nullable: true }) flagSvg?: string;
  @Field({ nullable: true }) image?: string;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
  @Field() currencyCode!: string;
  @Field({ nullable: true }) currencySymbol?: string;
  @Field() exchangeRate!: string;
  /** Null when `country_fees` has no row yet — the fee screen shows "0.00". */
  @Field({ nullable: true }) deliveryFee?: string;
  /** Return-to-origin fee, charged on a returned drop-shipping order. */
  @Field({ nullable: true }) rtoFee?: string;
  @Field({ nullable: true }) callcenterFee?: string;
  // The up-sell / cross-sell margin amounts moved to `MarginProfile` (037).
}

@ObjectType('AdminCountryPage')
export class AdminCountryPageModel {
  @Field(() => [AdminCountryRowModel]) rows!: AdminCountryRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Cities / Areas ───────────────────────────────────────────────────────────

@ObjectType('AdminCityRow')
export class AdminCityRowModel {
  @Field() id!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
  @Field(() => Int) countryId!: number;
  @Field() countryName!: string;
  @Field() countryCode!: string;
  @Field({ nullable: true }) flagSvg?: string;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
  @Field(() => Int) areasCount!: number;
}

@ObjectType('AdminCityPage')
export class AdminCityPageModel {
  @Field(() => [AdminCityRowModel]) rows!: AdminCityRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('AdminAreaRow')
export class AdminAreaRowModel {
  @Field() id!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
  @Field() cityId!: string;
  @Field() cityName!: string;
  @Field(() => Int) countryId!: number;
  @Field() countryName!: string;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
}

@ObjectType('AdminAreaPage')
export class AdminAreaPageModel {
  @Field(() => [AdminAreaRowModel]) rows!: AdminAreaRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Shipping lanes ───────────────────────────────────────────────────────────

/** One origin that can reach a destination, with its transit times. */
@ObjectType('AdminLaneOrigin')
export class AdminLaneOriginModel {
  /** The LANE's id — what archive/restore acts on. Not the country's. */
  @Field() id!: string;
  /**
   * The ORIGIN country's id. Distinct from `id` above, and both are needed: the
   * lane id identifies the row, the country id is what the edit form binds to.
   */
  @Field(() => Int) fromCountryId!: number;
  @Field() code!: string;
  @Field() name!: string;
  @Field({ nullable: true }) flagSvg?: string;
  /** Pre-rendered range ("1–3") for display. */
  @Field() dispatchDays!: string;
  @Field() deliveryDays!: string;
  /**
   * The same durations as raw numbers, for the edit form.
   *
   * Shipped alongside the rendered range rather than instead of it: the list
   * wants a string, the form wants integers, and having the client parse "1–3"
   * back into two numbers makes the display format load-bearing — rename the
   * separator and every edit form silently reads zeros.
   */
  @Field(() => Int) dispatchMinDays!: number;
  @Field(() => Int) dispatchMaxDays!: number;
  @Field(() => Int) deliveryMinDays!: number;
  @Field(() => Int) deliveryMaxDays!: number;
  @Field() active!: boolean;
  @Field() domestic!: boolean;
  /** SKUs pinned to this exact lane — the blast radius of deleting it. */
  @Field(() => Int) skuCount!: number;
}

/**
 * Lanes grouped BY DESTINATION, which is how they are read and how they are
 * chosen: "what can reach KSA" is the admin's question and the SKU form's
 * dropdown. A flat from→to list would make the UI do the grouping, and the
 * export would then disagree with the screen.
 */
@ObjectType('AdminLaneRow')
export class AdminLaneRowModel {
  @Field() countryId!: string;
  @Field() countryCode!: string;
  @Field() countryName!: string;
  @Field({ nullable: true }) flagSvg?: string;
  @Field(() => [AdminLaneOriginModel]) origins!: AdminLaneOriginModel[];
  @Field(() => Int) originCount!: number;
  /** True when the country cannot be shipped to from anywhere — a live gap. */
  @Field() unreachable!: boolean;
  /** True when no lane exists from the country to itself. */
  @Field() domesticMissing!: boolean;
}

@ObjectType('AdminLanePage')
export class AdminLanePageModel {
  @Field(() => [AdminLaneRowModel]) rows!: AdminLaneRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Access control ───────────────────────────────────────────────────────────

@ObjectType('AdminRoleRow')
export class AdminRoleRowModel {
  @Field() id!: string;
  @Field() key!: string;
  @Field() name!: string;
  @Field() scope!: string;
  @Field({ nullable: true }) description?: string;
  @Field() isSystem!: boolean;
  @Field(() => Int) userCount!: number;
  @Field(() => Int) permissionCount!: number;
  /** Permission GROUPS this role touches — "what it can reach", at a glance. */
  @Field(() => [String]) permissionGroups!: string[];
  /** Exact granted set — the edit dialog's matrix pre-ticks from this. */
  @Field(() => [String]) permissionIds!: string[];
  @Field() createdAt!: string;
}

@ObjectType('AdminRolePage')
export class AdminRolePageModel {
  @Field(() => [AdminRoleRowModel]) rows!: AdminRoleRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/**
 * A permission row.
 *
 * `roleCount` and `overrideCount` are the two columns that turn this from a
 * list into an answer: a permission held by 0 roles and 0 users is safe to
 * delete, and one held by 40 users via overrides is a role that should exist.
 */
@ObjectType('AdminPermissionRow')
export class AdminPermissionRowModel {
  @Field() id!: string;
  @Field() key!: string;
  @Field() group!: string;
  @Field({ nullable: true }) description?: string;
  @Field(() => Int) roleCount!: number;
  @Field(() => Int) allowCount!: number;
  @Field(() => Int) denyCount!: number;
  /** roleCount + allowCount + denyCount === 0 — nothing references it. */
  @Field() orphaned!: boolean;
  @Field() createdAt!: string;
}

@ObjectType('AdminPermissionPage')
export class AdminPermissionPageModel {
  @Field(() => [AdminPermissionRowModel]) rows!: AdminPermissionRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Export ───────────────────────────────────────────────────────────────────

@ObjectType('ExportJob')
export class ExportJobModel {
  @Field() id!: string;
  /** queued | running | ready | failed */
  @Field() status!: string;
  @Field(() => Int) percent!: number;
  @Field(() => Int) rowsDone!: number;
  @Field(() => Int) rowsTotal!: number;
  @Field({ nullable: true }) filename?: string;
  /** Relative URL to download the finished file. Null until ready. */
  @Field({ nullable: true }) downloadUrl?: string;
  /** User-safe failure reason. Never an exception string. */
  @Field({ nullable: true }) error?: string;
  /** The resolved date window, e.g. "2026-07-01 → 2026-07-31". */
  @Field({ nullable: true }) windowLabel?: string;
}

// ── Archive ──────────────────────────────────────────────────────────────────

/** One table's contribution to a delete, for the confirmation dialog. */
@ObjectType()
export class StepCountModel {
  @Field() table!: string;
  @Field() label!: string;
  @Field(() => Int) count!: number;
}

/**
 * What a delete WOULD take down, computed before anything is written.
 *
 * The whole reason this is a query and not just a message: an admin who clicks
 * delete on a country must see "40 products, 300 SKUs" BEFORE agreeing, not
 * discover it afterwards from the Archive screen.
 */
@ObjectType()
export class DeletePreviewModel {
  @Field() entity!: string;
  @Field() id!: string;
  @Field(() => String, { nullable: true }) label?: string | null;
  @Field(() => [StepCountModel]) steps!: StepCountModel[];
  @Field(() => Int) total!: number;
  /** Non-null = this record may not be archived at all, and why. */
  @Field(() => String, { nullable: true }) blocked?: string | null;
}

@ObjectType()
export class ArchiveResultModel {
  /** The handle a restore is issued against. */
  @Field() batchId!: string;
  @Field(() => Int) total!: number;
  /**
   * Rows the batch claimed but that no longer carried its stamp. Empty is the
   * normal case; anything here means something else touched those rows in
   * between, and it is surfaced rather than swallowed.
   */
  @Field(() => [String]) drift!: string[];
}

/** One archived batch, as the Archive section lists it. */
@ObjectType()
export class ArchiveBatchModel {
  @Field(() => ID) id!: string;
  @Field() rootType!: string;
  @Field() rootId!: string;
  /**
   * Captured at delete time. The list must be able to say "Morocco" without
   * reading a row that is itself archived.
   */
  @Field(() => String, { nullable: true }) rootLabel?: string | null;
  @Field(() => [StepCountModel]) steps!: StepCountModel[];
  @Field(() => Int) totalRows!: number;
  @Field(() => String, { nullable: true }) actorName?: string | null;
  @Field() createdAt!: string;
  /** Non-null = already restored; the row stays as an audit record. */
  @Field(() => String, { nullable: true }) restoredAt?: string | null;
  /**
   * Non-null = FORCE DELETED. The batch row outlives its own rows on purpose:
   * once they are destroyed, this row and its captured label are the only
   * evidence they ever existed.
   */
  @Field(() => String, { nullable: true }) purgedAt?: string | null;
  @Field(() => Int) purgedRows!: number;
}

// ── Force delete ─────────────────────────────────────────────────────────────

/** One reason the database itself will refuse to destroy these rows. */
@ObjectType()
export class PurgeBlockerModel {
  @Field() message!: string;
  @Field() table!: string;
  @Field() column!: string;
  @Field(() => Int) count!: number;
}

@ObjectType()
export class PurgePreviewModel {
  @Field() batchId!: string;
  @Field(() => String, { nullable: true }) rootLabel?: string | null;
  @Field() rootType!: string;
  /** The batch's own rows, counted now — not trusted from the archive receipt. */
  @Field(() => [StepCountModel]) steps!: StepCountModel[];
  @Field(() => Int) total!: number;
  /**
   * Rows the DATABASE destroys on its own through ON DELETE CASCADE. Nothing
   * stamped them, so this is the only place they are ever counted — and
   * "delete 8 rows" that silently deletes 40 is not informed consent.
   */
  @Field(() => [StepCountModel]) collateral!: StepCountModel[];
  /** Non-empty ⇒ the purge is refused, with the reason. */
  @Field(() => [PurgeBlockerModel]) blockers!: PurgeBlockerModel[];
}

@ObjectType()
export class AdminArchivePageModel {
  @Field(() => [ArchiveBatchModel]) rows!: ArchiveBatchModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Bulk restore / bulk purge ───────────────────────────────────────────────

/**
 * One batch's outcome inside a bulk restore/purge. The batches are unrelated,
 * so each stands or falls alone: `ok:false` carries the refusal (`error`) while
 * its neighbours still succeed.
 */
@ObjectType()
export class BulkArchiveOpResultModel {
  @Field() batchId!: string;
  @Field() ok!: boolean;
  @Field(() => Int) total!: number;
  @Field(() => [String]) drift!: string[];
  @Field(() => String, { nullable: true }) error?: string | null;
}

@ObjectType()
export class BulkArchiveOpSummaryModel {
  @Field(() => [BulkArchiveOpResultModel]) results!: BulkArchiveOpResultModel[];
  @Field(() => Int) ok!: number;
  @Field(() => Int) failed!: number;
  /** Rows restored / destroyed across every batch that succeeded. */
  @Field(() => Int) totalRows!: number;
}

// ── Content sections (Categories / Collections / Banners) ────────────────────

@ObjectType()
export class AdminCategoryRowModel {
  @Field(() => ID) id!: string;
  // All three locales travel to the client because the EDIT FORM needs them.
  // Fetching them again when the dialog opens would make every edit wait on a
  // round trip for data the list already had — see useRowDialog.
  @Field() nameAr!: string;
  @Field() nameEn!: string;
  @Field() nameRu!: string;
  @Field() slug!: string;
  @Field(() => String, { nullable: true }) image?: string | null;
  @Field(() => String, { nullable: true }) icon?: string | null;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
  /** Denormalized on the row; never counted live. */
  @Field(() => Int) productsCount!: number;
}

@ObjectType()
export class AdminCategoryPageModel {
  @Field(() => [AdminCategoryRowModel]) rows!: AdminCategoryRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType()
export class AdminCollectionRowModel {
  @Field(() => ID) id!: string;
  @Field() nameAr!: string;
  @Field() nameEn!: string;
  @Field() nameRu!: string;
  @Field() slug!: string;
  @Field(() => String, { nullable: true }) image?: string | null;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
  @Field(() => Int) productsCount!: number;
}

@ObjectType()
export class AdminCollectionPageModel {
  @Field(() => [AdminCollectionRowModel]) rows!: AdminCollectionRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType()
export class AdminBannerRowModel {
  @Field(() => ID) id!: string;
  @Field(() => String, { nullable: true }) altAr?: string | null;
  @Field(() => String, { nullable: true }) altEn?: string | null;
  @Field(() => String, { nullable: true }) altRu?: string | null;
  @Field(() => String, { nullable: true }) imageAr?: string | null;
  @Field(() => String, { nullable: true }) imageEn?: string | null;
  @Field(() => String, { nullable: true }) imageRu?: string | null;
  @Field(() => String, { nullable: true }) imageMobileAr?: string | null;
  @Field(() => String, { nullable: true }) imageMobileEn?: string | null;
  @Field(() => String, { nullable: true }) imageMobileRu?: string | null;
  @Field(() => String, { nullable: true }) href?: string | null;
  @Field() isExternal!: boolean;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
  @Field(() => String, { nullable: true }) startsAt?: string | null;
  @Field(() => String, { nullable: true }) endsAt?: string | null;
  /**
   * Showing RIGHT NOW — `active` AND inside its date window. Distinct from
   * `active`, and the distinction is the whole reason a scheduled banner that
   * is not visible does not look like a bug.
   */
  @Field() live!: boolean;
}

@ObjectType()
export class AdminBannerPageModel {
  @Field(() => [AdminBannerRowModel]) rows!: AdminBannerRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Product approval workflow ────────────────────────────────────────────────

/** One legal move, as the dashboard renders it on a button. */
@ObjectType()
export class ProductTransitionModel {
  @Field() to!: string;
  @Field() label!: string;
  /** approve | reject | undo — decides the button's tone. */
  @Field() kind!: string;
}

/**
 * Where a product sits, and what THIS user may do about it.
 *
 * The transitions are computed per-user, so the UI renders exactly the buttons
 * that will succeed. Offering an action the server then refuses is the same bug
 * as no check at all, only later and more confusing.
 */
@ObjectType()
export class ProductStatusModel {
  @Field() status!: string;
  @Field() label!: string;
  @Field(() => [ProductTransitionModel]) transitions!: ProductTransitionModel[];
}

// ── Product create / edit form ───────────────────────────────────────────────
//
// The edit form reads through ONE query, not five. A product's editable state
// spans three tables plus three lookup lists (categories, countries, lanes);
// fetched separately that is six round trips before the first field paints, and
// six chances for one of them to arrive late and re-render a half-filled form.

@ObjectType('AdminProductSku')
export class AdminProductSkuModel {
  @Field(() => ID) id!: string;
  @Field() code!: string;
  /** Canonical `color:black|size:m`. Empty for an option-less product. */
  @Field() varietyKey!: string;
  /** Money as a STRING all the way from the DECIMAL column. Never a Float. */
  @Field({ nullable: true }) traderPrice?: string;
  @Field(() => Int) stock!: number;
  @Field(() => Int) virtualStock!: number;
  @Field(() => Int, { nullable: true }) shippingLaneId?: number;
  @Field() active!: boolean;
  /**
   * Non-null = a SELLER'S private share, shown read-only. The admin form edits
   * platform stock only; a seller's units are his record of goods held, and an
   * admin silently repricing or zeroing them is a data-loss bug wearing a form.
   */
  @Field({ nullable: true }) ownerSellerId?: string;
  /**
   * `dropshipping` | `wholesale` (012) — which tab of the SKU editor this row
   * belongs to. Always present, never inferred client-side.
   */
  @Field() saleType!: string;
  /** The merchant who owns this wholesale stock. Null on drop-shipping rows. */
  @Field({ nullable: true }) merchantId?: string;
  /**
   * Resolved display name for `merchantId`, batched server-side.
   *
   * Sent rather than looked up in the browser: the SKU grid renders one row per
   * (market × combination × merchant), and a client-side lookup would either
   * need the whole user list shipped to every product page or one request per
   * row. Null when the row is drop-shipping, or when the merchant is gone.
   */
  @Field({ nullable: true }) merchantName?: string;
  /** Which trader this SKU's stock comes from. Null on legacy/unassigned rows. */
  @Field(() => Int, { nullable: true }) traderId?: number;
}

@ObjectType('AdminProductOffer')
export class AdminProductOfferModel {
  @Field(() => Int, { nullable: true }) id?: number;
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  @Field() currencyCode!: string;
  @Field(() => Int) shipsFromCountryId!: number;
  @Field({ nullable: true }) defaultTraderPrice?: string;
  @Field({ nullable: true }) compareAtPrice?: string;
  @Field({ nullable: true }) deliveryFeeOverride?: string;
  @Field({ nullable: true }) rtoFeeOverride?: string;
  @Field({ nullable: true }) callcenterFeeOverride?: string;
  @Field(() => Int, { nullable: true }) markupMinBp?: number;
  @Field(() => Int, { nullable: true }) markupMaxBp?: number;
  @Field() active!: boolean;
  @Field(() => Int) sortOrder!: number;
  @Field(() => [AdminProductSkuModel]) skus!: AdminProductSkuModel[];
}

@ObjectType('AdminProductForm')
export class AdminProductFormModel {
  @Field(() => Int) id!: number;
  @Field() titleAr!: string;
  @Field() titleEn!: string;
  @Field() titleRu!: string;
  @Field() slug!: string;
  @Field({ nullable: true }) descriptionAr?: string;
  @Field({ nullable: true }) descriptionEn?: string;
  @Field({ nullable: true }) descriptionRu?: string;
  /** Raw JSON text, exactly as stored. Parsed by the form, never by GraphQL. */
  @Field({ nullable: true }) details?: string;
  @Field({ nullable: true }) varieties?: string;
  /** Raw JSON text, exactly as stored — same tolerant read as `details` above. */
  @Field({ nullable: true }) keywords?: string;
  @Field(() => Int, { nullable: true }) categoryId?: number;
  @Field({ nullable: true }) thumbnail?: string;
  @Field(() => [String]) images!: string[];
  @Field({ nullable: true }) video?: string;
  @Field({ nullable: true }) badge?: string;
  @Field({ nullable: true }) code?: string;
  @Field({ nullable: true }) price?: string;
  @Field({ nullable: true }) compareAtPrice?: string;
  @Field() availability!: boolean;
  /** See AdminProductRow — the sale-type flags the form's type picker edits. */
  @Field() isDropshipping!: boolean;
  @Field() isWholesale!: boolean;
  /** Whole-product default for the price gate (017) — see ProductContentInput. */
  @Field() showPrice!: boolean;
  /** Whole-product stock visibility gate — see ProductContentInput. */
  @Field() showRequest!: boolean;
  @Field(() => Int) sortOrder!: number;
  /** Read-only here. Status moves ONLY through adminTransitionProduct. */
  @Field() status!: string;
  @Field() statusLabel!: string;
  /**
   * The optimistic-concurrency token. The client echoes it back on save and the
   * write refuses if the row moved meanwhile — a six-step form is open long
   * enough that two admins saving over each other is a matter of when.
   */
  @Field() updatedAt!: string;
  @Field(() => [AdminProductOfferModel]) offers!: AdminProductOfferModel[];
  /** IDs of traders assigned to this product. */
  @Field(() => [Int]) traderIds!: number[];
}

/**
 * A merchant a wholesale SKU can be attributed to.
 *
 * `id` is a STRING, unlike AdminOptionModel's Int: user ids are BIGINT and a
 * JavaScript number stops being exact above 2^53. Every user id on this API
 * crosses the wire as a string, and a picker quietly disagreeing is how stock
 * gets attributed to the wrong merchant on a large table.
 */
@ObjectType('AdminMerchantOption')
export class AdminMerchantOptionModel {
  @Field(() => ID) id!: string;
  /** `#<id> <username>` for a `users.viewPii` holder, `#<id>` otherwise. */
  @Field() label!: string;
  @Field({ nullable: true }) username?: string;
}

@ObjectType('AdminOption')
export class AdminOptionModel {
  @Field(() => Int) id!: number;
  @Field() label!: string;
}

/**
 * One user for the Activity Logs "User" filter typeahead.
 *
 * The audit trail's actor can be ANY account — staff, merchant or system — so
 * this searches the whole `users` table (server-side, debounced), unlike the
 * order pickers which are scoped to a role. `id` is what the filter submits;
 * `AdminActivityService.list` already treats an all-digits `actor` as an exact
 * `actor_id`.
 */
@ObjectType('AdminActivityActor')
export class AdminActivityActorModel {
  @Field(() => ID) id!: string;
  /** `#<id> <username>` for a `users.viewPii` holder, `#<id>` otherwise. */
  @Field() label!: string;
}

@ObjectType('AdminCountryOption')
export class AdminCountryOptionModel {
  @Field(() => Int) id!: number;
  @Field() code!: string;
  @Field() name!: string;
  @Field() currencyCode!: string;
  @Field({ nullable: true }) currencySymbol?: string;
}

@ObjectType('AdminLaneOption')
export class AdminLaneOptionModel {
  @Field(() => Int) id!: number;
  @Field(() => Int) fromCountryId!: number;
  @Field(() => Int) toCountryId!: number;
  @Field() label!: string;
}

// ── The product hub and its dedicated pages ──────────────────────────────────

/**
 * The header every product sub-page shares: who this product is, what state it
 * is in, and the counts the tab bar badges.
 *
 * Loaded ONCE by the layout and handed down, rather than re-fetched per tab.
 * Four tabs each asking for the product's title is four queries to render one
 * heading that never changes while you are on the product.
 *
 * Cache policy — key `admin:v{admincount}:product:{id}:header`, TTL 24h,
 * invalidated by the `admincount` version bump every product write already
 * performs. The TTL is a backstop, not a freshness control: this is the one
 * query that fires on every tab change, so expiring it in a minute meant the
 * editor paid MySQL to re-read a heading that had not moved.
 */
@ObjectType('AdminProductHeader')
export class AdminProductHeaderModel {
  @Field(() => Int) id!: number;
  @Field() titleEn!: string;
  @Field() titleAr!: string;
  @Field() slug!: string;
  @Field({ nullable: true }) thumbnail?: string;
  @Field({ nullable: true }) categoryName?: string;
  @Field() status!: string;
  @Field() statusLabel!: string;
  /** "In stock / orderable" — NOT marketplace visibility. `status` is that. */
  @Field() availability!: boolean;
  /** See AdminProductRow. */
  @Field() isDropshipping!: boolean;
  @Field() isWholesale!: boolean;
  /** Active markets. The Markets & SKUs tab's badge. */
  @Field(() => Int) marketCount!: number;
  /** Active PLATFORM SKUs across every market. The SKU tab's badge. */
  @Field(() => Int) skuCount!: number;
  /** Real units, platform rows only. The Stock tab's badge. */
  @Field(() => Int) totalStock!: number;
  /** The primary offer's price, already formatted with its currency's code. */
  @Field({ nullable: true }) fromPrice?: string;
  @Field({ nullable: true }) currencyCode?: string;
  /** Display glyph for `currencyCode` (`country.currency_symbol`, code as
   *  fallback). */
  @Field({ nullable: true }) currencySymbol?: string;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
  /** 138: stock tracked in expiring batches. Nullable: headers cached before this field lack it. */
  @Field({ nullable: true }) perishable?: boolean;
}

/**
 * One SKU on the STOCK page — the same row as `AdminProductSkuModel` seen from
 * the warehouse rather than the catalog, so it carries where the units are
 * (country, lane) and not what they cost.
 */
@ObjectType('AdminStockSku')
export class AdminStockSkuModel {
  @Field(() => ID) id!: string;
  @Field() code!: string;
  @Field() varietyKey!: string;
  /** Resolved labels for the combination, as stored. Display only. */
  @Field({ nullable: true }) varietyJson?: string;
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  /** Real physical units — what orders decrement. */
  @Field(() => Int) stock!: number;
  /** What the storefront shows. Equal to `stock` unless held back on purpose. */
  @Field(() => Int) virtualStock!: number;
  /** 138: units written off as expired (perishable). Never sellable; not part of `stock`. */
  @Field(() => Int) expiredStock!: number;
  /**
   * "On request" gate (023). TRUE = nobody has ever saved a real figure for
   * this SKU — `stock`/`virtualStock` are still their default 0, and the
   * storefront is showing "On Request", not "sold out". Cleared automatically
   * the first time `adjustStock` runs. Shown here so an admin looking at a
   * zero knows whether it's a placeholder or a confirmed sold-out.
   */
  @Field() onRequest!: boolean;
  @Field() active!: boolean;
  /** Non-null = a seller's private share. Read-only to admins. */
  @Field({ nullable: true }) ownerSellerId?: string;
  /**
   * `dropshipping` | `wholesale` (012). The Stock page splits its table on this
   * when the product carries both types — a merchant's units and the
   * platform's are two different people's stock and must never be read as one
   * running total.
   */
  @Field() saleType!: string;
  @Field({ nullable: true }) merchantId?: string;
  @Field({ nullable: true }) merchantName?: string;
  @Field() updatedAt!: string;
}

/**
 * One movement in or out of a SKU — the REAL ledger.
 *
 * Merged server-side from two append-only sources, each written inside the
 * transaction that moved the stock: `order_stock_moves` (a confirm deducts, a
 * return / reset / archive puts back) and `activity_log`'s `sku.stock_changed`
 * (a manual admin correction). `balance` is walked back from the SKU's current
 * `stock`, so the newest row's balance is the live figure. `prototype` is now
 * always false — it stays on the type so the UI's guard is a no-op rather than
 * a compile break.
 */
@ObjectType('AdminStockMovement')
export class AdminStockMovementModel {
  @Field(() => ID) id!: string;
  /** Signed: positive is units IN, negative is units OUT. Never zero. */
  @Field(() => Int) delta!: number;
  /** The running total AFTER this movement — what the ledger column shows. */
  @Field(() => Int) balance!: number;
  /** order | return | reset | archive | correction */
  @Field() kind!: string;
  /** Human sentence for the row. Built server-side, never assembled in the UI. */
  @Field() summary!: string;
  @Field({ nullable: true }) actorLabel?: string;
  @Field() at!: string;
  /** Always false now — the ledger is real. Kept for a one-release UI grace. */
  @Field() prototype!: boolean;
  /**
   * Which SKU this row belongs to — populated always, but only DISPLAYED by
   * the product-wide Stock tab table (the single-SKU detail page already knows
   * which SKU it's looking at).
   */
  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  /** `dropshipping` | `wholesale` (012) — the SKU's own sale type. */
  @Field() saleType!: string;
  /**
   * The merchant/marketer who owns the ORDER this movement is tied to — blank
   * for a manual correction, which has no order. Present for BOTH sale types:
   * `orders.merchant_id` is "the marketer on a drop-shipping order, the
   * merchant on every other type" (see `Order.merchantId`), never just wholesale.
   */
  @Field({ nullable: true }) merchantName?: string;
}

/** The stock page for one SKU: the row, and its ledger. */
@ObjectType('AdminSkuStockDetail')
export class AdminSkuStockDetailModel {
  @Field(() => AdminStockSkuModel) sku!: AdminStockSkuModel;
  @Field(() => [AdminStockMovementModel]) movements!: AdminStockMovementModel[];
  @Field({
    description:
      'There are older movements than the ones returned — the caller may ask for a larger `limit`.',
  })
  hasMore!: boolean;
}

/**
 * The outer Stock tab's ledger — the SAME merged movement source as
 * `AdminSkuStockDetailModel.movements`, just across every SKU of the product
 * instead of one. Its own type only because there is no single SKU row to
 * nest it under here.
 */
@ObjectType('AdminProductStockMovements')
export class AdminProductStockMovementsModel {
  @Field(() => [AdminStockMovementModel]) movements!: AdminStockMovementModel[];
  @Field({
    description:
      'There are older movements than the ones returned — the caller may ask for a larger `limit`.',
  })
  hasMore!: boolean;
}

/** Everything the product form needs to paint, in one response. */
@ObjectType('AdminProductFormData')
export class AdminProductFormDataModel {
  /** Null when creating. */
  @Field(() => AdminProductFormModel, { nullable: true })
  product?: AdminProductFormModel;
  @Field(() => [AdminOptionModel]) categories!: AdminOptionModel[];
  @Field(() => [AdminCountryOptionModel]) countries!: AdminCountryOptionModel[];
  @Field(() => [AdminLaneOptionModel]) lanes!: AdminLaneOptionModel[];
  /**
   * Who a wholesale SKU may be attributed to. Shipped with the rest of the
   * form's lookups for the same reason they are: the alternative is a second
   * round trip the moment somebody ticks Wholesale, mid-typing.
   */
  @Field(() => [AdminMerchantOptionModel])
  merchants!: AdminMerchantOptionModel[];
  /**
   * Traders assigned to this product. Used by the SKU picker to let the admin
   * select a trader when creating a new SKU.
   */
  @Field(() => [AdminTraderOptionModel]) traders!: AdminTraderOptionModel[];
}

// ── Activity log (dashboard-wide audit trail) ───────────────────────────────
//
// One denormalized row out of `activity_log`. Every label (`actorLabel`,
// `entityLabel`) was captured at write time on purpose — the timeline must
// still read correctly after the actor or the entity is renamed or archived,
// so nothing here is resolved against a live row.

@ObjectType('ActivityLogRow')
export class ActivityLogRowModel {
  @Field(() => ID) id!: string;
  @Field() eventId!: string;
  /** ISO-8601. When the ACTION happened, not when the row landed. */
  @Field() occurredAt!: string;
  /** Null = the system acted (cron, consumer, migration). */
  @Field(() => String, { nullable: true }) actorId?: string | null;
  @Field(() => String, { nullable: true }) actorLabel?: string | null;
  /** Dotted verb, e.g. `order.status_changed`. The prefix is the section. */
  @Field() action!: string;
  /** `entity_type` — the section the row belongs to. */
  @Field() section!: string;
  @Field(() => String, { nullable: true }) entityId?: string | null;
  @Field(() => String, { nullable: true }) entityLabel?: string | null;
  /** Pre-rendered human sentence. The UI shows this directly. */
  @Field(() => String, { nullable: true }) summary?: string | null;
  /** Raw `diff_json` ({field:[before,after]}), already truncated by the producer. */
  @Field(() => String, { nullable: true }) diff?: string | null;
  @Field(() => String, { nullable: true }) ip?: string | null;
  @Field(() => String, { nullable: true }) requestId?: string | null;
}

@ObjectType()
export class AdminActivityPageModel {
  @Field(() => [ActivityLogRowModel]) rows!: ActivityLogRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}
