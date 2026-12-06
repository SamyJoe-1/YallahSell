import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  Max,
} from 'class-validator';
import { PageInfoModel } from '../admin/admin.models';

/**
 * Stores → Integrations, API surface.
 *
 * Enums are declared HERE and not imported from the generated Prisma client,
 * for the reason stated in `finance.models.ts`: the published contract must not
 * change shape because an introspection re-ran. The service asserts the two
 * agree on the way in.
 */

/**
 * Wire values carry hyphens because that is what the column stores and what the
 * old Laravel app wrote. GraphQL enum VALUES cannot contain a hyphen, so the
 * name is underscored and `valuesMap` is not usable for this direction — the
 * service translates. Changing the wire spelling would break every stored row.
 */
export enum IntegrationTypeGql {
  google_sheet = 'google_sheet',
  shopify = 'shopify',
  easy_order = 'easy_order',
  custom = 'custom',
  salla = 'salla',
  lightfunnels = 'lightfunnels',
}
registerEnumType(IntegrationTypeGql, {
  name: 'IntegrationType',
  description: 'Which external platform a connection talks to.',
});

/**
 * Which side of the business the connection sells. Mirrors `SaleType` on
 * ProductSku deliberately — see the schema note on `Integration.market`.
 */
export enum IntegrationMarket {
  dropshipping = 'dropshipping',
  wholesale = 'wholesale',
}
registerEnumType(IntegrationMarket, {
  name: 'IntegrationMarket',
  description:
    'dropshipping = our stock. wholesale = the merchant’s own stock.',
});

/**
 * The lifecycle, as ONE field the UI can switch on.
 *
 * Derived from (`verifiedAt IS NULL`, `status`) rather than stored: two booleans
 * describing one state is how a row ends up "live but never verified", and the
 * database already refuses that (`ck_int_verified`). Deriving it means the API
 * cannot report a state the database considers impossible.
 */
export enum IntegrationState {
  /** Created, never proved reachable. Cannot receive orders. */
  pending = 'pending',
  /** Verified and receiving. */
  live = 'live',
  /** Verified, then switched off by the merchant. One click from live. */
  paused = 'paused',
  /**
   * HARD-BLOCKED on the server (112): its webhook token is dropped before any body is read. Set by an
   * operator or automatically (15+ failures in 48h, or a request flood). Enabling it returns it to `pending`.
   */
  disabled = 'disabled',
}
registerEnumType(IntegrationState, { name: 'IntegrationState' });

// ── Platform detail ──────────────────────────────────────────────────────────

/**
 * The type-specific half of an integration, flattened into ONE object type with
 * nullable fields rather than a GraphQL union.
 *
 * A union would be the textbook answer and is the wrong trade here: the client
 * is a single form that switches on `type`, so a union buys four inline
 * fragments in every query and four branches in the TypeScript that consumes
 * it, to express a constraint the server already enforces (`ck_int_target`).
 * Flat nullable fields keep the query one shape while the DATABASE keeps the
 * invariant — which is where an invariant should live.
 *
 * NOTHING SECRET IS ON THIS TYPE. No access token, no refresh token, no app
 * secret, not even masked. `hasAdminToken` answers the only question the UI
 * actually asks ("is it configured?") without the value ever crossing the wire.
 */
@ObjectType('IntegrationTarget')
export class IntegrationTargetModel {
  /** Merchant-facing name of the store/platform/sheet. */
  @Field({ nullable: true }) storeName?: string;
  @Field({ nullable: true }) storefrontUrl?: string;

  /**
   * PLATFORM-ASSERTED domain, captured at verification. Present means the
   * store proved its identity; absent means it has not yet.
   */
  @Field({ nullable: true }) shopDomain?: string;

  // ── Salla ──────────────────────────────────────────────────────────────────
  /** PLATFORM-ASSERTED Salla merchant id, claimed on the first webhook. */
  @Field({ nullable: true }) sallaMerchantId?: string;
  /** Whether a Salla signing secret/token is stored (the value never leaves). */
  @Field({ defaultValue: false }) hasWebhookSecret!: boolean;
  /**
   * Shopify: whether the store's app secret is stored. With it every request must carry a valid
   * HMAC from THAT store (exclusive); without it the URL token alone protects the webhook.
   */
  @Field({ defaultValue: false }) hasAppSecret!: boolean;
  /** Custom: a request-signing secret exists (the value never leaves). */
  @Field({ defaultValue: false }) hasSigningSecret!: boolean;

  // ── Google Sheet ───────────────────────────────────────────────────────────
  /** The reusable `GoogleOAuthAccount` this sheet reads through (048). */
  @Field(() => ID, { nullable: true }) googleAccountId?: string;
  @Field({ nullable: true }) googleAccountEmail?: string;
  @Field({ nullable: true }) spreadsheetId?: string;
  @Field({ nullable: true }) sheetName?: string;
  /** Human-readable spreadsheet file title, set after the first successful Test run. */
  @Field({ nullable: true }) spreadsheetTitle?: string;
  @Field({ defaultValue: false }) hasRefreshToken!: boolean;
  @Field(() => Int, { defaultValue: 0 }) lastRowImported!: number;
  @Field({ nullable: true }) lastSyncedAt?: string;
}

/** One mapped field, as the editor renders it. */
@ObjectType('IntegrationMappingLine')
export class MappingLineModel {
  /** OUR canonical key. Frozen string — see integration-keys.ts. */
  @Field() key!: string;
  @Field() labelKey!: string;
  @Field() requirement!: string;
  @Field({ nullable: true }) hint?: string;
  /** THEIR parameter name. Empty when unmapped. */
  @Field({ defaultValue: '' }) parameter!: string;
}

@ObjectType('IntegrationMapping')
export class MappingModel {
  @Field(() => [MappingLineModel]) fields!: MappingLineModel[];
  @Field(() => [MappingLineModel]) products!: MappingLineModel[];
  /** Merchant-invented passthrough fields. Key and value are both his. */
  @Field(() => [MappingLineModel]) extras!: MappingLineModel[];
}

// ── Products ─────────────────────────────────────────────────────────────────

/**
 * One SKU the connection may create orders against.
 *
 * Carries `productTitle` and `varietyLabel` alongside the code because the
 * picker is read by a human choosing from his catalogue, and a bare list of
 * codes is not a chooser. Denormalized into the row rather than fetched per
 * item — see the service's single-query load.
 */
@ObjectType('IntegrationSku')
export class IntegrationSkuModel {
  @Field(() => ID) skuId!: string;
  @Field() code!: string;
  @Field(() => Int) productId!: number;
  @Field() productTitle!: string;
  @Field({ nullable: true }) thumbnail?: string;
  /** e.g. "Black / M". Empty for products with no varieties. */
  @Field({ defaultValue: '' }) varietyLabel!: string;
  @Field(() => Int) stock!: number;
  @Field({ nullable: true }) traderPrice?: string;
  @Field() active!: boolean;
}

/**
 * One option in the wizard's Profile Fees picker.
 *
 * Its own query (`integrationFeeProfiles`), NOT the `profileFees` one, which is
 * gated on `profile-fees.view` — an admin grant a merchant setting up his own
 * store does not hold (same reasoning as `orderFeeProfiles` on the orders
 * side). Four fields, no fee amounts, no `details` JSON.
 *
 * Visibility: a merchant sees only the country's PUBLIC standard price lists;
 * the private, per-client negotiated ones are staff-only.
 */
@ObjectType('IntegrationFeeProfileOption')
export class IntegrationFeeProfileOptionModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
  /** `call_center` | `logistic` | `full_operation` | `dropshipping`. */
  @Field() operation!: string;
  @Field() public!: boolean;
}

// ── The row ──────────────────────────────────────────────────────────────────

@ObjectType('Integration')
export class IntegrationModel {
  /** CHAR(7). A string on the wire — it has leading-zero forms. */
  @Field(() => ID) id!: string;
  /** Optional free-text note (049) — null when the merchant left it blank. */
  @Field(() => String, { nullable: true }) label!: string | null;
  @Field(() => IntegrationTypeGql) type!: IntegrationTypeGql;
  @Field(() => IntegrationMarket) market!: IntegrationMarket;
  @Field(() => IntegrationState) state!: IntegrationState;
  @Field() status!: boolean;

  @Field(() => Int) countryId!: number;
  @Field() countryName!: string;
  @Field() countryCode!: string;
  @Field({ nullable: true }) flagSvg?: string;

  @Field(() => ID) userId!: string;
  /** Resolved by the DataLoader; falls back to the id when the user is gone. */
  @Field({ nullable: true }) userName?: string;

  @Field(() => IntegrationTargetModel) target!: IntegrationTargetModel;

  /**
   * The fee profile pinned to this connection (033; mandatory since 051).
   * `ProfileFee.id` is an Int; the setup wizard writes it and the 047 intake
   * pipeline classifies every inbound order's operation from it.
   */
  @Field(() => Int) feeProfileId!: number;

  /**
   * The inbound URL, WITHOUT the secret — `…/webhook/shopify/{id}`. The secret
   * is appended only by `createIntegration` / `rotateIntegrationSecret`, which
   * return the full URL exactly once. This field exists so the list can show
   * where a connection points without every list read shipping a live
   * credential to the browser (and into its cache, and its history).
   */
  @Field({ nullable: true }) webhookPath?: string;
  @Field({ nullable: true }) secretRotatedAt?: string;

  @Field(() => Int) productCount!: number;
  /** Intake jobs that failed (dead/retrying) in the last 48h. Overlaid per request, never cached. */
  @Field(() => Int) failedCount!: number;
  /** Orders ACTUALLY created from this connection in the last 48h (finished intake jobs that produced an order). Overlaid per request, never cached. */
  @Field(() => Int) ordersCreated48h!: number;
  /** Lifetime webhook receipts (includes ones that failed) — NOT the orders count. */
  @Field(() => Int) ordersReceived!: number;
  @Field({ nullable: true }) lastReceivedAt?: string;
  @Field({ nullable: true }) verifiedAt?: string;
  /** Set while DISABLED (112). */
  @Field({ nullable: true }) blockedAt?: string;
  /** manual | failures | flood */
  @Field({ nullable: true }) blockedReason?: string;
  @Field() createdAt!: string;
  @Field({ nullable: true }) updatedAt?: string;
}

@ObjectType('IntegrationPage')
export class IntegrationPageModel {
  @Field(() => [IntegrationModel]) rows!: IntegrationModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/**
 * The full record for the edit screen: the row, plus the two things the list
 * deliberately does not carry — the mapping document and the attached SKUs.
 */
@ObjectType('IntegrationDetail')
export class IntegrationDetailModel {
  @Field(() => IntegrationModel) integration!: IntegrationModel;
  /** Null for shopify/easy-order, whose payload shape is fixed by the vendor. */
  @Field(() => MappingModel, { nullable: true }) mapping?: MappingModel;
  @Field(() => [IntegrationSkuModel]) products!: IntegrationSkuModel[];
}

/**
 * Returned ONCE, by create and by rotate. The only time the raw token exists
 * outside the merchant's clipboard: we store its SHA-256 and cannot show it
 * again, which is stated in the UI at the moment it is displayed.
 */
/** Returned ONCE by `rotateIntegrationSigningSecret`; stored sealed, never re-readable. */
@ObjectType('IntegrationSigningSecret')
export class IntegrationSigningSecretModel {
  @Field(() => ID) id!: string;
  @Field() signingSecret!: string;
}

@ObjectType('IntegrationListenState')
export class ListenStateModel {
  /** waiting | verified | expired */
  @Field() state!: string;
  @Field(() => Int) secondsLeft!: number;
  /** Why the last received request failed: token | unsigned | secret | domain_missing | domain_taken */
  @Field({ nullable: true }) error?: string;
}

@ObjectType('IntegrationSecret')
export class IntegrationSecretModel {
  @Field(() => ID) id!: string;
  /** Full absolute URL including the token. Shown once, never re-readable. */
  @Field() webhookUrl!: string;
}

/**
 * One line of the Google Sheet Test checklist (054). The whole point of the
 * checklist is that a failed sheet names its OWN culprit — credentials vs
 * access vs tab name vs a bad column vs one malformed row — instead of a single
 * "it broke" string.
 */
@ObjectType('IntegrationSheetCheck')
export class SheetCheckModel {
  /** Stable id: 'account' | 'credentials' | 'link' | 'open' | 'tab' | 'read' |
   *  'write' | 'columns' | 'mapping' | 'validation'. */
  @Field() id!: string;
  @Field() label!: string;
  /** 'pass' | 'fail' | 'warn'. 'warn' does not block the verified badge. */
  @Field() status!: string;
  /** One short sentence — what passed, or exactly what to fix. */
  @Field() detail!: string;
  /** false ⇒ this check failing does NOT pull the verified badge (row-level
   *  validation, "columns will be created"). */
  @Field({ defaultValue: true }) critical!: boolean;
}

@ObjectType('IntegrationTestResult')
export class TestResultModel {
  @Field() ok!: boolean;
  /** Operator-facing outcome. Never a raw upstream error body. */
  @Field() message!: string;
  /** The domain we captured, when the test claimed one. */
  @Field({ nullable: true }) shopDomain?: string;
  /** True when the connection went live as a result of this test. */
  @Field({ defaultValue: false }) activated!: boolean;
  /** Google Sheet test: data rows seen in the probe window. */
  @Field(() => Int, { nullable: true }) rowsSeen?: number;
  /** Google Sheet test: the real header row read back from the tab. */
  @Field(() => [String], { nullable: true }) headers?: string[];
  /** Google Sheet test: mapped columns that are NOT in row 1. */
  @Field(() => [String], { nullable: true }) missingColumns?: string[];
  /** Google Sheet test (054): the full checklist, one row per check. */
  @Field(() => [SheetCheckModel], { nullable: true })
  checks?: SheetCheckModel[];
  /** Google Sheet test (054): true ⇒ every critical check passed and the
   *  connection now carries the verified badge that the cron requires. */
  @Field({ nullable: true }) verified?: boolean;
  /** Google Sheet test (054): which writer will keep the sheet in sync —
   *  'account' (the merchant's grant) or 'service' (the platform account). */
  @Field({ nullable: true }) writerMode?: string;
}

/**
 * The wizard's column auto-fill + pre-save sheet check (053). Reads row 1 of the
 * linked tab so the mapping can be pre-filled from real column names instead of
 * typed blind.
 */
@ObjectType('SheetHeaders')
export class SheetHeadersModel {
  @Field(() => [String]) headers!: string[];
  @Field(() => Int) dataRows!: number;
}

/** The outcome of a manual `integrations.fetch` pull (053). */
@ObjectType('SheetFetchResult')
export class SheetFetchResultModel {
  @Field() ok!: boolean;
  @Field() message!: string;
  @Field(() => Int) scanned!: number;
  @Field(() => Int) enqueued!: number;
  @Field(() => Int) duplicates!: number;
  @Field(() => Int) skippedCount!: number;
}

/** The outcome of "Retry failed rows" — clears the in-sheet `fetch_status`
 *  cell of every row currently stamped 'failed' (054). */
@ObjectType('SheetRetryResult')
export class SheetRetryResultModel {
  @Field(() => Int) cleared!: number;
  @Field() message!: string;
}

/** One header/value pair of the sample row shown in the Reset pop-up. */
@ObjectType('SheetResetSampleCell')
export class SheetResetSampleCellModel {
  @Field() header!: string;
  @Field() value!: string;
}

/** What the Reset pop-up shows: where the sync cursor is, where the sheet
 *  actually ends, and a few cells of the latest row read (admin Reset). */
@ObjectType('SheetResetInfo')
export class SheetResetInfoModel {
  /** Last sheet row the sync has read (0 = nothing read yet). */
  @Field(() => Int) cursor!: number;
  /** Last non-empty row of the tab, null when the sheet could not be read. */
  @Field(() => Int, { nullable: true }) sheetLastRow?: number | null;
  /** true ⇒ the probe window was full, so the sheet runs at least this far. */
  @Field() lastRowCapped!: boolean;
  @Field(() => [SheetResetSampleCellModel]) sample!: SheetResetSampleCellModel[];
  /** Set when the live sheet could not be read (cursor is still accurate). */
  @Field(() => String, { nullable: true }) note?: string | null;
}

@ObjectType('SheetResetResult')
export class SheetResetResultModel {
  @Field() ok!: boolean;
  @Field() message!: string;
  @Field(() => Int) cursor!: number;
}

// ── Args & inputs ────────────────────────────────────────────────────────────

@ArgsType()
export class IntegrationListArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(10_000)
  page: number = 1;

  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;

  /** Spans label, store name and platform name. Never a client column list. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @Field(() => IntegrationTypeGql, { nullable: true })
  @IsOptional()
  @IsEnum(IntegrationTypeGql)
  type?: IntegrationTypeGql;

  @Field(() => IntegrationMarket, { nullable: true })
  @IsOptional()
  @IsEnum(IntegrationMarket)
  market?: IntegrationMarket;

  @Field(() => IntegrationState, { nullable: true })
  @IsOptional()
  @IsEnum(IntegrationState)
  state?: IntegrationState;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @IsPositive()
  countryId?: number;

  /** Sortable columns: state | updatedAt | createdAt. Anything else is ignored (never a client column name). */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  sort?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(4)
  dir?: string;

  /**
   * ADMIN ONLY, and enforced in the service, not here. A merchant sending this
   * does not get somebody else's list — his own id is forced over it. Present
   * so the admin list can be filtered to one merchant.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  userId?: string;
}

/** Line of a mapping, as submitted. */
@InputType()
export class MappingLineInput {
  @Field() @IsString() @MaxLength(60) key!: string;
  /** THEIR parameter name. Blank = not mapped (allowed only for optionals). */
  @Field({ defaultValue: '' }) @IsString() @MaxLength(120) parameter!: string;
}

@InputType()
export class MappingInputGql {
  @Field(() => [MappingLineInput])
  @IsArray()
  @ArrayMaxSize(64)
  fields!: MappingLineInput[];

  @Field(() => [MappingLineInput])
  @IsArray()
  @ArrayMaxSize(16)
  products!: MappingLineInput[];

  /** Merchant-invented passthrough. Capped — this is a form, not a bucket. */
  @Field(() => [MappingLineInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(32)
  extras?: MappingLineInput[];
}

/**
 * Create OR update — `id` decides which.
 *
 * ONE mutation for the whole connection rather than a field-per-mutation: the
 * platform row, the mapping and the product scope are one configuration, and
 * applying them separately leaves a connection that is live with half a mapping.
 */
@InputType()
export class SaveIntegrationInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;

  /**
   * Optional note (049). Blank ⇒ the connection is identified by its store
   * name; the list never shows this field.
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string;

  /** Immutable after create — see the service. Ignored on update. */
  @Field(() => IntegrationTypeGql)
  @IsEnum(IntegrationTypeGql)
  type!: IntegrationTypeGql;

  @Field(() => IntegrationMarket, {
    defaultValue: IntegrationMarket.dropshipping,
  })
  @IsEnum(IntegrationMarket)
  market!: IntegrationMarket;

  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;

  /**
   * The fee profile to pin (033, MANDATORY since 051). Every inbound order is
   * classified by operation from this profile, so it is required. The service
   * checks it exists, belongs to `countryId`, and its operation matches the
   * market (drop-shipping profile ⇔ drop-shipping connection).
   */
  @Field(() => Int)
  @IsInt()
  @IsPositive()
  feeProfileId!: number;

  /**
   * ADMIN ONLY. A merchant's own id is forced; sending someone else's is not an
   * error to report, it is a value to drop.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  userId?: string;

  // ── Platform fields. Which apply is decided by `type`. ─────────────────────
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  storeName?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  storefrontUrl?: string;

  /**
   * Shopify only. The store's app (client) secret — the key Shopify signs every webhook with.
   * Required for a NEW Shopify integration: it is what makes the URL exclusive to that store.
   * Sealed at rest, never returned. Omit to leave unchanged.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  shopifyAppSecret?: string;

  /**
   * Salla only. The signing secret / token Salla shows when the webhook is
   * created. Sealed at rest, never returned. Omit to leave unchanged; empty
   * string clears it.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  sallaWebhookSecret?: string;

  /**
   * Salla only. The merchant's Salla store id — what the app-level webhook
   * (`POST /webhook/salla`) uses to route an event to this connection.
   * Digits only; empty string clears it.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(18)
  sallaMerchantId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  spreadsheetId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  sheetName?: string;

  /**
   * The reusable `GoogleOAuthAccount` id this sheet connection reads through
   * (048). Only meaningful for `google_sheet`. The user connects an account
   * once (Google consent) and then picks it here for every sheet after.
   */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  googleAccountId?: string;

  /** Required for `custom` and `google_sheet`; ignored for the other two. */
  @Field(() => MappingInputGql, { nullable: true })
  @IsOptional()
  mapping?: MappingInputGql;

  /**
   * The product scope, as SKU ids. Capped at 5,000: a connection selling more
   * than that is really "sell everything", which is a different feature and
   * should not arrive as a 40,000-element array on a form submit.
   */
  @Field(() => [ID], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5_000)
  skuIds?: string[];
}

@ArgsType()
export class SkuPickerArgs {
  /** Narrows to what this connection may legally attach. */
  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;

  @Field(() => IntegrationMarket)
  @IsEnum(IntegrationMarket)
  market!: IntegrationMarket;

  /** Fuzzy across SKU code and product title. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  /** Admin only, same forcing rule as the list. */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  userId?: string;

  /** Bounded: this feeds a picker, not an export. */
  @Field(() => Int, { defaultValue: 50 })
  @IsInt()
  @Min(1)
  @Max(200)
  limit: number = 50;
}

@InputType()
export class ToggleIntegrationInput {
  @Field(() => ID) @IsString() id!: string;
  @Field() @IsBoolean() status!: boolean;
}
