import { Field, Int, ObjectType } from '@nestjs/graphql';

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
  @Field() emailVerified!: boolean;
  @Field() phoneVerified!: boolean;
  @Field() twoFactorEmail!: boolean;
  /** Every role held, primary first. */
  @Field(() => [RoleChipModel]) roles!: RoleChipModel[];
  /** Count of ABAC overrides — a non-zero value means "role alone is a lie". */
  @Field(() => Int) overrideCount!: number;
  @Field({ nullable: true }) storeName?: string;
  @Field() createdAt!: string;
}

@ObjectType('AdminUserPage')
export class AdminUserPageModel {
  @Field(() => [AdminUserRowModel]) rows!: AdminUserRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Products ─────────────────────────────────────────────────────────────────

@ObjectType('AdminProductRow')
export class AdminProductRowModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field({ nullable: true }) thumbnail?: string;
  @Field({ nullable: true }) categoryName?: string;
  @Field() supplyModel!: string;
  @Field() availability!: boolean;
  /** ISO codes of every country this product is offered in. */
  @Field(() => [String]) countryCodes!: string[];
  @Field(() => Int) skuCount!: number;
  @Field(() => Int) availableUnits!: number;
  /** Cheapest trader price across offers, with its currency. Null if unpriced. */
  @Field({ nullable: true }) fromPrice?: string;
  @Field({ nullable: true }) currencyCode?: string;
  @Field() createdAt!: string;
}

@ObjectType('AdminProductPage')
export class AdminProductPageModel {
  @Field(() => [AdminProductRowModel]) rows!: AdminProductRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Countries / exchange rates ───────────────────────────────────────────────

@ObjectType('AdminCountryRow')
export class AdminCountryRowModel {
  @Field() id!: string;
  @Field() code!: string;
  @Field() name!: string;
  @Field({ nullable: true }) flagSvg?: string;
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
  /** Delivery + call-centre fee, summed. Null when country_fees is unconfigured. */
  @Field({ nullable: true }) fulfillmentFee?: string;
}

@ObjectType('AdminCountryPage')
export class AdminCountryPageModel {
  @Field(() => [AdminCountryRowModel]) rows!: AdminCountryRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

// ── Shipping lanes ───────────────────────────────────────────────────────────

/** One origin that can reach a destination, with its transit times. */
@ObjectType('AdminLaneOrigin')
export class AdminLaneOriginModel {
  @Field() id!: string;
  @Field() code!: string;
  @Field() name!: string;
  @Field({ nullable: true }) flagSvg?: string;
  @Field() dispatchDays!: string;
  @Field() deliveryDays!: string;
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
