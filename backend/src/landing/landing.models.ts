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
  IsHexColor,
  IsInt,
  IsISO8601,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PageInfoModel } from '../admin/admin.models';
import {
  MoneyModel,
  SkuSelectionModel,
  VarietyGroupModel,
} from '../catalog/catalog.models';
import { PIXEL_PLATFORMS } from './landing.pixels';

/**
 * Stores → Landing Pages, API surface.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * TWO AUDIENCES, AND THE SPLIT IS A SECURITY BOUNDARY
 * ═════════════════════════════════════════════════════════════════════════════
 * `LandingPublicModel` is what a STRANGER receives. `LandingRowModel` and
 * `LandingDetailModel` are what the seller and staff receive. They are separate
 * classes with no inheritance between them, on purpose:
 *
 *   The public payload carries NO seller economics. No trader price, no cost to
 *   door, no commission, no merchant id, no fee profile, no status. A landing
 *   page that serialised `traderPrice` would publish the merchant's buy price
 *   to his own customers, and the way that happens in practice is a shared base
 *   class growing one field.
 *
 * The word "SKU" also never reaches a customer-readable string. The visitor
 * picks a VARIETY; the code behind it rides in the payload and is rendered
 * nowhere. Same rule the storefront's `lib/landing.ts` states.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ENUMS ARE DECLARED HERE, NOT IMPORTED FROM THE PRISMA CLIENT
 * ═════════════════════════════════════════════════════════════════════════════
 * Same rule as `integrations.models.ts` and `finance.models.ts`: the published
 * contract must not change shape because an introspection re-ran. The service
 * asserts the two agree on the way in.
 */

export enum LandingTemplateGql {
  card = 'card',
  flyer = 'flyer',
  editorial = 'editorial',
  minimal = 'minimal',
}
registerEnumType(LandingTemplateGql, {
  name: 'LandingTemplate',
  description:
    'Which React tree renders the page. Structurally different layouts, not skins of one.',
});

export enum LandingLocaleGql {
  ar = 'ar',
  en = 'en',
}
registerEnumType(LandingLocaleGql, {
  name: 'LandingLocale',
  description:
    'The language of the OFFER — the ad was written in it and the confirmation call happens in it.',
});

export enum LandingStatusGql {
  pending = 'pending',
  approved = 'approved',
  rejected = 'rejected',
}
registerEnumType(LandingStatusGql, {
  name: 'LandingStatus',
  description: 'The review gate. Only `approved` is reachable from the public web.',
});

/** Mirrors `SaleType`, for the reason given on `Integration.market`. */
export enum LandingMarket {
  dropshipping = 'dropshipping',
  wholesale = 'wholesale',
}
registerEnumType(LandingMarket, {
  name: 'LandingMarket',
  description:
    'dropshipping = platform stock (shown to sellers as “Marketplace”). wholesale = the merchant’s own (“My Products” / “Services”).',
});

export enum PixelPlatformGql {
  tiktok = 'tiktok',
  meta = 'meta',
  google_ads = 'google_ads',
  ga4 = 'ga4',
  snapchat = 'snapchat',
  pinterest = 'pinterest',
  linkedin = 'linkedin',
}
registerEnumType(PixelPlatformGql, { name: 'PixelPlatform' });

/* ══════════════════════════════════════════════════════════════════════════
 * CONTENT — shared shapes, used by BOTH the public payload and the editor
 * ══════════════════════════════════════════════════════════════════════════ */

@ObjectType('LandingTheme')
export class LandingThemeModel {
  @Field() brand!: string;
  @Field() brandDeep!: string;
  @Field() brandTint!: string;
  @Field() cta!: string;
  @Field() ctaHover!: string;
  @Field() brandDark!: string;
  @Field() brandDeepDark!: string;
  @Field() brandTintDark!: string;
  @Field() ctaDark!: string;
  @Field() ctaHoverDark!: string;
}

@ObjectType('LandingImage')
export class LandingImageModel {
  @Field() url!: string;
  @Field() alt!: string;
  /**
   * MEASURED from the file at save time, never assumed — see `image-size.ts`.
   * Required, so the gallery cannot reflow when the photo lands on a phone that
   * arrived from a paid ad.
   */
  @Field(() => Int) width!: number;
  @Field(() => Int) height!: number;
  @Field(() => String, { nullable: true }) blurDataURL?: string | null;
}

@ObjectType('LandingTrustItem')
export class LandingTrustItemModel {
  @Field() icon!: string;
  @Field() title!: string;
  @Field() sub!: string;
}

@ObjectType('LandingPayment')
export class LandingPaymentModel {
  @Field() value!: string;
  @Field() title!: string;
  @Field() sub!: string;
  @Field(() => String, { nullable: true }) tag?: string | null;
}

@ObjectType('LandingReviewItem')
export class LandingReviewItemModel {
  @Field() name!: string;
  @Field() text!: string;
}

@ObjectType('LandingReviews')
export class LandingReviewsModel {
  @Field() score!: string;
  @Field() count!: string;
  @Field(() => [LandingReviewItemModel]) items!: LandingReviewItemModel[];
}

@ObjectType('LandingDetail')
export class LandingDetailBlockModel {
  @Field() icon!: string;
  @Field() title!: string;
  /** Sanitised server-side on the way IN — see `LandingContentService`. */
  @Field() html!: string;
}

@ObjectType('LandingEditorialTier')
export class LandingEditorialTierModel {
  @Field() label!: string;
  @Field(() => [String]) values!: string[];
}

@ObjectType('LandingEditorialFact')
export class LandingEditorialFactModel {
  @Field() label!: string;
  @Field() value!: string;
}

@ObjectType('LandingEditorial')
export class LandingEditorialModel {
  @Field() eyebrow!: string;
  @Field() story!: string;
  @Field(() => [LandingEditorialTierModel]) tiers!: LandingEditorialTierModel[];
  @Field(() => [LandingEditorialFactModel]) facts!: LandingEditorialFactModel[];
}

@ObjectType('LandingFlags')
export class LandingFlagsModel {
  @Field() rail!: boolean;
  @Field() trust!: boolean;
  @Field() urgency!: boolean;
  @Field() reviews!: boolean;
  @Field() details!: boolean;
  @Field() stickyBar!: boolean;
  @Field() tapToForm!: boolean;
  @Field() formFirst!: boolean;
}

@ObjectType('LandingCopy')
export class LandingCopyModel {
  @Field(() => String, { nullable: true }) orderTitle?: string | null;
  @Field(() => String, { nullable: true }) orderPill?: string | null;
  @Field(() => String, { nullable: true }) urgencyLabel?: string | null;
  @Field(() => String, { nullable: true }) submit?: string | null;
  @Field(() => String, { nullable: true }) tapHint?: string | null;
  @Field(() => String, { nullable: true }) barCta?: string | null;
}

@ObjectType('LandingPixel')
export class LandingPixelModel {
  @Field(() => PixelPlatformGql) platform!: PixelPlatformGql;
  @Field() id!: string;
  /** Google Ads only — the conversion label. Null everywhere else. */
  @Field(() => String, { nullable: true }) label?: string | null;
}

/**
 * One rung of the quantity-offer ladder (083): "2 for 349".
 *
 * `total` is the WHOLE bundle price, as a decimal string — the number the
 * seller writes in his ad. Rung 1 is never stored: it is the SKU's own price.
 */
@ObjectType('LandingOffer')
export class LandingOfferModel {
  @Field(() => Int) qty!: number;
  @Field() total!: string;
  @Field(() => String, { nullable: true }) label?: string | null;
}

/** The seller's store, when he has a live one — the landing page links back. */
@ObjectType('LandingStoreLink')
export class LandingStoreLinkModel {
  @Field() slug!: string;
  @Field() name!: string;
}

/* ══════════════════════════════════════════════════════════════════════════
 * THE PUBLIC PAYLOAD
 * ══════════════════════════════════════════════════════════════════════════ */

@ObjectType('LandingSku')
export class LandingSkuModel {
  @Field() id!: string;
  /** Carried into the order payload; never rendered. */
  @Field() code!: string;
  @Field() varietyKey!: string;
  @Field(() => [SkuSelectionModel]) selection!: SkuSelectionModel[];
  /** What the CUSTOMER pays. There is no cost price anywhere in this tree. */
  @Field(() => MoneyModel) price!: MoneyModel;
  @Field(() => MoneyModel, { nullable: true }) compareAtPrice?: MoneyModel | null;
  @Field() inStock!: boolean;
  @Field(() => Int, { nullable: true }) imageIndex?: number | null;
}

@ObjectType('LandingPage')
export class LandingPublicModel {
  @Field() id!: string;
  @Field() slug!: string;
  @Field(() => LandingTemplateGql) template!: LandingTemplateGql;
  @Field(() => LandingLocaleGql) locale!: LandingLocaleGql;
  @Field() merchantName!: string;
  @Field() merchantMark!: string;
  @Field(() => LandingThemeModel) theme!: LandingThemeModel;

  @Field() title!: string;
  @Field(() => String, { nullable: true }) badge?: string | null;
  @Field(() => [LandingImageModel]) images!: LandingImageModel[];

  @Field(() => [VarietyGroupModel]) varieties!: VarietyGroupModel[];
  @Field(() => [LandingSkuModel]) skus!: LandingSkuModel[];

  @Field(() => [LandingTrustItemModel]) trust!: LandingTrustItemModel[];
  @Field(() => [LandingPaymentModel]) payments!: LandingPaymentModel[];

  /**
   * DERIVED from `country_id` at compose time, not stored on the page — so a
   * city added next month appears on a page built last year. Same for the dial
   * codes below.
   */
  @Field(() => [String]) cities!: string[];
  @Field(() => [String]) phoneCodes!: string[];
  @Field() defaultPhoneCode!: string;

  @Field(() => LandingReviewsModel, { nullable: true })
  reviews?: LandingReviewsModel | null;
  @Field(() => [LandingDetailBlockModel]) details!: LandingDetailBlockModel[];
  @Field(() => LandingEditorialModel, { nullable: true })
  editorial?: LandingEditorialModel | null;
  @Field() footerHtml!: string;

  @Field(() => String, { nullable: true }) offerEndsAt?: string | null;
  @Field() freeShipping!: boolean;
  @Field(() => LandingFlagsModel) flags!: LandingFlagsModel;
  @Field(() => LandingCopyModel, { nullable: true }) copy?: LandingCopyModel | null;

  /**
   * The seller's own ad-platform ids, injected into the page's <head>.
   *
   * Public BY NECESSITY: a browser pixel is a client-side beacon and its id is
   * visible in the network tab of anyone who opens the page. Nothing here is a
   * credential, and treating it as one would mean the page cannot track at all.
   */
  @Field(() => [LandingPixelModel]) pixels!: LandingPixelModel[];

  /** 083 — empty = no ladder, the quantity picker stays a plain select. */
  @Field(() => [LandingOfferModel]) offers!: LandingOfferModel[];
  @Field(() => String, { nullable: true }) whatsapp?: string | null;
  @Field(() => String, { nullable: true }) thankYouMessage?: string | null;
  @Field(() => LandingStoreLinkModel, { nullable: true })
  store?: LandingStoreLinkModel | null;
}

/* ══════════════════════════════════════════════════════════════════════════
 * THE PUBLIC ORDER
 * ══════════════════════════════════════════════════════════════════════════ */

@InputType('LandingOrderInput')
export class LandingOrderInput {
  @Field()
  @IsString()
  @MaxLength(7)
  landingPageId!: string;

  /**
   * The resolved SKU. The client never sends a PRICE — the server re-derives it
   * from this code against `landing_page_skus`, because a client-supplied price
   * on a public endpoint is an invitation to buy a 400-riyal product for 4.
   */
  @Field()
  @IsString()
  @MaxLength(64)
  skuCode!: string;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;

  @Field()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @Field()
  @IsString()
  @MaxLength(6)
  phoneCode!: string;

  @Field()
  @IsString()
  @MaxLength(32)
  phone!: string;

  @Field()
  @IsString()
  @MaxLength(120)
  city!: string;

  @Field()
  @IsString()
  @MaxLength(500)
  address!: string;

  @Field()
  @IsString()
  @MaxLength(40)
  paymentMethod!: string;

  /**
   * Client-generated, stable across retries, minted once per FORM INSTANCE.
   * A UUID and not free text: it is the primary key of `landing_order_keys`,
   * and a caller who can choose an arbitrary string can collide with somebody
   * else's claim and be handed their order back.
   */
  @Field()
  @IsUUID('4')
  idempotencyKey!: string;

  /** 103 — Cloudflare Turnstile token; required when the challenge is on. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  captchaToken?: string;

  /** 104 — browser identity from our storefront (abuse engine). */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[A-Za-z0-9-]{16,64}$/)
  deviceId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^[a-f0-9]{16,64}$/)
  fingerprint?: string;

  /** Ad attribution, verbatim from the query string. Stored in `extra_json`. */
  @Field(() => [LandingUtmInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => LandingUtmInput)
  utm?: LandingUtmInput[];
}

@InputType('LandingUtmInput')
export class LandingUtmInput {
  @Field()
  @IsString()
  @MaxLength(40)
  key!: string;

  @Field()
  @IsString()
  @MaxLength(255)
  value!: string;
}

/**
 * 083 — an abandoned-checkout capture. Sent by the form once a valid phone is
 * typed, and again (upserting the same row) as more fields fill in.
 *
 * `sessionKey` IS the form's idempotency key: the same form placing its order
 * later finds this row by it and marks it converted. A UUID, never free text,
 * for the same reason as `LandingOrderInput.idempotencyKey`.
 */
@InputType('LandingLeadInput')
export class LandingLeadInput {
  @Field() @IsString() @MaxLength(7) landingPageId!: string;
  @Field() @IsUUID('4') sessionKey!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) fullName?: string;
  @Field() @IsString() @MaxLength(6) phoneCode!: string;
  @Field() @IsString() @MaxLength(32) phone!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) city?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(500) address?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(64) skuCode?: string;
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) @Max(20) quantity: number = 1;
  /** 104 — a blocked device's captures are dropped. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^[A-Za-z0-9-]{16,64}$/) deviceId?: string;

  @Field(() => [LandingUtmInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => LandingUtmInput)
  utm?: LandingUtmInput[];
}

@ObjectType('LandingOrderResult')
export class LandingOrderResultModel {
  @Field() id!: string;
  /**
   * True when this exact `idempotencyKey` had already produced an order. The
   * form shows the same success screen either way — the flag exists so the
   * client does not fire a second conversion pixel for one sale.
   */
  @Field() duplicate!: boolean;
}

/* ══════════════════════════════════════════════════════════════════════════
 * THE DASHBOARD LIST
 * ══════════════════════════════════════════════════════════════════════════ */

@ObjectType('LandingRow')
export class LandingRowModel {
  @Field(() => ID) id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field(() => LandingStatusGql) status!: LandingStatusGql;
  @Field(() => LandingTemplateGql) template!: LandingTemplateGql;
  @Field(() => LandingLocaleGql) locale!: LandingLocaleGql;
  @Field(() => LandingMarket) market!: LandingMarket;

  @Field(() => Int) productId!: number;
  /** The CATALOGUE title, beside the seller's own — they diverge, by design. */
  @Field() productTitle!: string;
  @Field(() => String, { nullable: true }) productThumbnail?: string | null;

  @Field(() => Int) countryId!: number;
  @Field() countryName!: string;
  @Field() countryCode!: string;
  @Field(() => String, { nullable: true }) flagSvg?: string | null;

  /** Populated for staff, null for a merchant reading his own list. */
  @Field(() => String, { nullable: true }) merchantId?: string | null;
  @Field(() => String, { nullable: true }) merchantName?: string | null;

  /** The cheapest live variety. What the seller recognises the page by. */
  @Field(() => MoneyModel, { nullable: true }) priceFrom?: MoneyModel | null;

  @Field(() => Int) ordersCount!: number;
  @Field(() => String, { nullable: true }) lastOrderAt?: string | null;
  @Field(() => String, { nullable: true }) publishedAt?: string | null;
  @Field(() => String, { nullable: true }) rejectionReason?: string | null;
  /** Absolute `/lp/<slug>` on the storefront origin. Null until approved. */
  @Field(() => String, { nullable: true }) publicUrl?: string | null;
  /**
   * True when an edit to this (already-live) page is sitting in `draft_json`,
   * awaiting review. The page keeps serving its last APPROVED content either
   * way — see `LandingService.save`.
   */
  @Field() hasDraftPending!: boolean;
  @Field(() => String, { nullable: true }) draftRejectionReason?: string | null;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;

  /**
   * 083 — the last 30 UTC days of the funnel, from `landing_page_stats`. Views
   * arrive through a 10-second in-process buffer, so a brand-new view can lag
   * by that much; orders and leads are written with the request.
   */
  @Field(() => Int) views30d!: number;
  @Field(() => Int) leads30d!: number;
  @Field(() => Int) orders30d!: number;
  @Field() revenue30d!: string;
  /** Abandoned checkouts still waiting for a call. */
  @Field(() => Int) openLeads!: number;
  @Field() storeVisible!: boolean;
}

@ObjectType('LandingPageList')
export class LandingPageListModel {
  @Field(() => [LandingRowModel]) rows!: LandingRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class LandingListArgs {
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

  /** Spans the page title, the slug and the product title. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @Field(() => LandingStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(LandingStatusGql)
  status?: LandingStatusGql;

  @Field(() => LandingMarket, { nullable: true })
  @IsOptional()
  @IsEnum(LandingMarket)
  market?: LandingMarket;

  @Field(() => LandingTemplateGql, { nullable: true })
  @IsOptional()
  @IsEnum(LandingTemplateGql)
  template?: LandingTemplateGql;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  countryId?: number;

  /**
   * Staff only, and enforced in `scopeFor` rather than here: a merchant sending
   * this argument is answered with his own rows, not with an error, so the
   * field cannot be used to probe whether another account exists.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  userId?: string;
}

/* ══════════════════════════════════════════════════════════════════════════
 * THE EDITOR
 * ══════════════════════════════════════════════════════════════════════════ */

@ObjectType('LandingPageSku')
export class LandingEditorSkuModel {
  @Field() skuId!: string;
  @Field() code!: string;
  @Field() varietyKey!: string;
  /** Human label for the row: "Black · M". Empty for an option-less product. */
  @Field() varietyLabel!: string;
  @Field() price!: string;
  @Field(() => String, { nullable: true }) compareAtPrice?: string | null;
  @Field(() => Int, { nullable: true }) imageIndex?: number | null;
  @Field(() => Int) stock!: number;
  @Field() inStock!: boolean;
  /**
   * The platform's suggested band for this SKU, in the page's currency, or null
   * where the platform publishes no price at all — which is the normal case for
   * services and exactly why the seller types his own number.
   */
  @Field(() => String, { nullable: true }) suggestedMin?: string | null;
  @Field(() => String, { nullable: true }) suggestedMax?: string | null;
  /** The floor a sell price may not go under (035). Null = no floor. */
  @Field(() => String, { nullable: true }) floor?: string | null;
}

@ObjectType('LandingPageDetail')
export class LandingDetailModel {
  @Field(() => LandingRowModel) row!: LandingRowModel;
  /**
   * The pending draft's own slug, when it differs from `row.slug`. `row.slug`
   * always names what is actually LIVE — see `LandingRowModel.publicUrl` — so a
   * seller's not-yet-approved slug change rides here instead, purely so the
   * editor can resume from what he last typed rather than from what's public.
   */
  @Field(() => String, { nullable: true }) draftSlug?: string | null;
  @Field(() => LandingThemeModel) theme!: LandingThemeModel;
  @Field(() => String, { nullable: true }) badge?: string | null;
  @Field() merchantName!: string;
  @Field() merchantMark!: string;
  @Field(() => [LandingImageModel]) images!: LandingImageModel[];
  @Field(() => [LandingTrustItemModel]) trust!: LandingTrustItemModel[];
  @Field(() => [LandingPaymentModel]) payments!: LandingPaymentModel[];
  @Field(() => [LandingDetailBlockModel]) details!: LandingDetailBlockModel[];
  @Field(() => LandingReviewsModel, { nullable: true })
  reviews?: LandingReviewsModel | null;
  @Field(() => LandingEditorialModel, { nullable: true })
  editorial?: LandingEditorialModel | null;
  @Field(() => LandingFlagsModel) flags!: LandingFlagsModel;
  @Field(() => LandingCopyModel, { nullable: true }) copy?: LandingCopyModel | null;
  @Field() footerHtml!: string;
  @Field(() => String, { nullable: true }) offerEndsAt?: string | null;
  @Field() freeShipping!: boolean;
  @Field(() => [LandingPixelModel]) pixels!: LandingPixelModel[];
  @Field(() => Int, { nullable: true }) feeProfileId?: number | null;
  @Field() currencyCode!: string;
  @Field(() => String, { nullable: true }) currencySymbol?: string | null;
  @Field(() => [LandingEditorSkuModel]) skus!: LandingEditorSkuModel[];
  @Field(() => [VarietyGroupModel]) varieties!: VarietyGroupModel[];
  @Field(() => [LandingOfferModel]) offers!: LandingOfferModel[];
  @Field(() => String, { nullable: true }) whatsapp?: string | null;
  @Field(() => String, { nullable: true }) thankYouMessage?: string | null;
}

/* ── Inputs ──────────────────────────────────────────────────────────────── */

/*
 * Every colour below is `@IsHexColor` and not free text: these values are
 * written into a `<style>` block on a public page, and a CSS custom property is
 * a string the browser will happily accept a `}` inside.
 */
@InputType()
export class LandingThemeInput {
  @Field() @IsString() @IsHexColor() brand!: string;
  @Field() @IsString() @IsHexColor() brandDeep!: string;
  @Field() @IsString() @IsHexColor() brandTint!: string;
  @Field() @IsString() @IsHexColor() cta!: string;
  @Field() @IsString() @IsHexColor() ctaHover!: string;
  @Field() @IsString() @IsHexColor() brandDark!: string;
  @Field() @IsString() @IsHexColor() brandDeepDark!: string;
  @Field() @IsString() @IsHexColor() brandTintDark!: string;
  @Field() @IsString() @IsHexColor() ctaDark!: string;
  @Field() @IsString() @IsHexColor() ctaHoverDark!: string;
}

@InputType()
export class LandingImageInput {
  /**
   * A stored media reference — `/uploads/...` or a legacy absolute URL. NOT a
   * free-form URL: `assertImages` measures it, and anything it cannot reach and
   * measure is refused rather than stored with invented dimensions.
   */
  @Field() @IsString() @MaxLength(1024) url!: string;
  @Field() @IsString() @MaxLength(200) alt!: string;
}

@InputType()
export class LandingTrustItemInput {
  @Field() @IsString() @MaxLength(20) icon!: string;
  @Field() @IsString() @MaxLength(80) title!: string;
  @Field() @IsString() @MaxLength(120) sub!: string;
}

@InputType()
export class LandingPaymentInput {
  @Field() @IsString() @MaxLength(40) value!: string;
  @Field() @IsString() @MaxLength(80) title!: string;
  @Field() @IsString() @MaxLength(120) sub!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) tag?: string;
}

@InputType()
export class LandingReviewItemInput {
  @Field() @IsString() @MaxLength(80) name!: string;
  @Field() @IsString() @MaxLength(500) text!: string;
}

@InputType()
export class LandingReviewsInput {
  @Field() @IsString() @MaxLength(8) score!: string;
  @Field() @IsString() @MaxLength(16) count!: string;

  @Field(() => [LandingReviewItemInput])
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LandingReviewItemInput)
  items!: LandingReviewItemInput[];
}

@InputType()
export class LandingDetailBlockInput {
  @Field() @IsString() @MaxLength(20) icon!: string;
  @Field() @IsString() @MaxLength(120) title!: string;
  /** Sanitised on the way in — see `LandingContentService.sanitize`. */
  @Field() @IsString() @MaxLength(8000) html!: string;
}

@InputType()
export class LandingEditorialTierInput {
  @Field() @IsString() @MaxLength(80) label!: string;

  @Field(() => [String])
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  values!: string[];
}

@InputType()
export class LandingEditorialFactInput {
  @Field() @IsString() @MaxLength(80) label!: string;
  @Field() @IsString() @MaxLength(120) value!: string;
}

@InputType()
export class LandingEditorialInput {
  @Field() @IsString() @MaxLength(80) eyebrow!: string;
  @Field() @IsString() @MaxLength(1200) story!: string;

  @Field(() => [LandingEditorialTierInput])
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => LandingEditorialTierInput)
  tiers!: LandingEditorialTierInput[];

  @Field(() => [LandingEditorialFactInput])
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => LandingEditorialFactInput)
  facts!: LandingEditorialFactInput[];
}

@InputType()
export class LandingFlagsInput {
  @Field() @IsBoolean() rail!: boolean;
  @Field() @IsBoolean() trust!: boolean;
  @Field() @IsBoolean() urgency!: boolean;
  @Field() @IsBoolean() reviews!: boolean;
  @Field() @IsBoolean() details!: boolean;
  @Field() @IsBoolean() stickyBar!: boolean;
  @Field() @IsBoolean() tapToForm!: boolean;
  @Field() @IsBoolean() formFirst!: boolean;
}

@InputType()
export class LandingCopyInput {
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(80) orderTitle?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) orderPill?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(60) urgencyLabel?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) submit?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(60) tapHint?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) barCta?: string;
}

@InputType()
export class LandingPixelInput {
  @Field(() => PixelPlatformGql)
  @IsEnum(PixelPlatformGql)
  platform!: PixelPlatformGql;

  /**
   * Format-checked per platform in `landing.pixels.ts`. The character class
   * here is the outer wall: this value is interpolated into a `<script>` on a
   * public page, so nothing that could close a string literal gets as far as
   * the platform check.
   */
  @Field()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'A pixel id has no spaces or punctuation.' })
  id!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'A conversion label has no spaces or punctuation.' })
  label?: string;
}

@InputType()
export class LandingSkuPriceInput {
  @Field() @IsNumberString() skuId!: string;
  /** Decimal as a string, never a float — the money rule, everywhere. */
  @Field() @IsNumberString({ no_symbols: false }) price!: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() compareAtPrice?: string;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(0) @Max(60) imageIndex?: number;
}

@InputType()
export class LandingOfferInput {
  @Field(() => Int) @IsInt() @Min(2) @Max(20) qty!: number;
  /** The whole bundle's price, decimal string. */
  @Field() @IsNumberString() total!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(30) label?: string;
}

@InputType('SaveLandingPageInput')
export class SaveLandingPageInput {
  /** Null = create. Present = update, which sends an approved page back to review. */
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(7)
  id?: string;

  /**
   * Staff only. A merchant's own id is taken from his session and this field is
   * ignored — never trusted, never echoed as an error.
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;

  @Field(() => LandingMarket)
  @IsEnum(LandingMarket)
  market!: LandingMarket;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  productId!: number;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  countryId!: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  feeProfileId?: number;

  @Field()
  @IsString()
  @MaxLength(160)
  slug!: string;

  @Field(() => LandingTemplateGql)
  @IsEnum(LandingTemplateGql)
  template!: LandingTemplateGql;

  @Field(() => LandingLocaleGql)
  @IsEnum(LandingLocaleGql)
  locale!: LandingLocaleGql;

  @Field() @IsString() @MinLength(3) @MaxLength(200) title!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(60) badge?: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) merchantName!: string;
  @Field() @IsString() @MinLength(1) @MaxLength(2) merchantMark!: string;

  @Field(() => LandingThemeInput)
  @ValidateNested()
  @Type(() => LandingThemeInput)
  theme!: LandingThemeInput;

  @Field(() => [LandingImageInput])
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LandingImageInput)
  images!: LandingImageInput[];

  @Field(() => [LandingTrustItemInput])
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => LandingTrustItemInput)
  trust!: LandingTrustItemInput[];

  @Field(() => [LandingPaymentInput])
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => LandingPaymentInput)
  payments!: LandingPaymentInput[];

  @Field(() => [LandingDetailBlockInput])
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => LandingDetailBlockInput)
  details!: LandingDetailBlockInput[];

  @Field(() => LandingReviewsInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => LandingReviewsInput)
  reviews?: LandingReviewsInput;

  @Field(() => LandingEditorialInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => LandingEditorialInput)
  editorial?: LandingEditorialInput;

  @Field(() => LandingFlagsInput)
  @ValidateNested()
  @Type(() => LandingFlagsInput)
  flags!: LandingFlagsInput;

  @Field(() => LandingCopyInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => LandingCopyInput)
  copy?: LandingCopyInput;

  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2000) footerHtml?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsISO8601()
  offerEndsAt?: string;

  @Field() @IsBoolean() freeShipping!: boolean;

  /** 083 — the quantity-offer ladder. Empty/absent = none. */
  @Field(() => [LandingOfferInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => LandingOfferInput)
  offers?: LandingOfferInput[];

  /** 083 — international digits; '+', spaces and dashes are stripped server-side. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(24)
  whatsapp?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  thankYouMessage?: string;

  @Field(() => [LandingPixelInput])
  @IsArray()
  @ArrayMaxSize(PIXEL_PLATFORMS.length)
  @ValidateNested({ each: true })
  @Type(() => LandingPixelInput)
  pixels!: LandingPixelInput[];

  @Field(() => [LandingSkuPriceInput])
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => LandingSkuPriceInput)
  skus!: LandingSkuPriceInput[];

  /**
   * `true` = publish straight to `approved`. Requires `landing-pages.publish`;
   * the resolver refuses it for anyone else rather than silently downgrading,
   * because a seller who believes he published and did not is a seller running
   * ads at a 404.
   */
  @Field({ defaultValue: false })
  @IsBoolean()
  publish: boolean = false;
}

/* ══════════════════════════════════════════════════════════════════════════
 * THE WIZARD'S PICKERS
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * Step 2's product card.
 *
 * Deliberately the SAME shape the catalogue's card renders from, plus the two
 * fields this screen adds: the price the seller would sell at, and — for
 * drop-shipping only — what he keeps. Reusing the shape is what lets the wizard
 * render the storefront's card component rather than a second one that drifts.
 */
@ObjectType('LandingProductCard')
export class LandingPickerOptionModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
}

@ObjectType()
export class LandingPickerFiltersModel {
  @Field(() => [LandingPickerOptionModel]) countries!: LandingPickerOptionModel[];
  @Field(() => [LandingPickerOptionModel]) categories!: LandingPickerOptionModel[];
}

@ObjectType()
export class LandingProductCardModel {
  @Field(() => Int) id!: number;
  @Field() slug!: string;
  @Field() title!: string;
  @Field(() => String, { nullable: true }) thumbnail?: string | null;
  @Field(() => String, { nullable: true }) badge?: string | null;
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  @Field() countryName!: string;
  @Field(() => String, { nullable: true }) flagSvg?: string | null;
  @Field(() => Int) skuCount!: number;
  @Field() inStock!: boolean;
  /** What the SELLER pays us. Never leaves the dashboard. */
  @Field(() => MoneyModel, { nullable: true }) traderPrice?: MoneyModel | null;
  /** Suggested resale, the midpoint of the published band. */
  @Field(() => MoneyModel, { nullable: true }) suggestedPrice?: MoneyModel | null;
  /**
   * Suggested price minus cost to door — what the seller keeps per unit at the
   * suggested price. Drop-shipping only; on wholesale the goods are already his
   * and there is no commission to state.
   */
  @Field(() => MoneyModel, { nullable: true }) commission?: MoneyModel | null;
  /** True when the platform publishes no price for this product (017). */
  @Field() priceOnRequest!: boolean;
  /** Another picker page exists after this one. */
  @Field() hasMore!: boolean;
}

@ArgsType()
export class LandingProductSearchArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  /** Null / 0 = every country the seller may sell into. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  countryId?: number;

  /** Null / 0 = every category. Uses `idx_products_category_id`. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  categoryId?: number;

  @Field(() => LandingMarket)
  @IsEnum(LandingMarket)
  market!: LandingMarket;

  /** 1-based. Omitted = one unpaged list. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;

  /** Staff only, same rule as `LandingListArgs.userId`. */
  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
}

@ArgsType()
export class LandingSeedArgs {
  @Field(() => Int) @IsInt() @Min(1) productId!: number;
  @Field(() => Int) @IsInt() @Min(1) countryId!: number;
  @Field(() => LandingMarket) @IsEnum(LandingMarket) market!: LandingMarket;
  @Field(() => LandingLocaleGql) @IsEnum(LandingLocaleGql) locale!: LandingLocaleGql;
  @Field(() => LandingTemplateGql) @IsEnum(LandingTemplateGql) template!: LandingTemplateGql;

  @Field({ nullable: true })
  @IsOptional()
  @IsNumberString()
  merchantId?: string;
}

/**
 * Step 4's starting point: the whole page, pre-filled from the product, ready
 * for the seller to edit. A QUERY and not a client-side assembly, because the
 * seed reads trader prices, floors and fee profiles that must never be sent to
 * a browser as raw catalogue data and then re-derived there.
 */
@ObjectType('LandingSeed')
export class LandingSeedModel {
  @Field() slug!: string;
  @Field() title!: string;
  @Field(() => String, { nullable: true }) badge?: string | null;
  @Field() merchantName!: string;
  @Field() merchantMark!: string;
  @Field(() => LandingThemeModel) theme!: LandingThemeModel;
  @Field(() => [LandingImageModel]) images!: LandingImageModel[];
  @Field(() => [LandingTrustItemModel]) trust!: LandingTrustItemModel[];
  @Field(() => [LandingPaymentModel]) payments!: LandingPaymentModel[];
  @Field(() => [LandingDetailBlockModel]) details!: LandingDetailBlockModel[];
  @Field(() => LandingEditorialModel, { nullable: true })
  editorial?: LandingEditorialModel | null;
  @Field(() => LandingFlagsModel) flags!: LandingFlagsModel;
  @Field() footerHtml!: string;
  @Field() freeShipping!: boolean;
  @Field() currencyCode!: string;
  @Field(() => String, { nullable: true }) currencySymbol?: string | null;
  @Field(() => Int, { nullable: true }) feeProfileId?: number | null;
  @Field(() => [LandingEditorSkuModel]) skus!: LandingEditorSkuModel[];
  @Field(() => [VarietyGroupModel]) varieties!: VarietyGroupModel[];
  /** Countries this product is actually offered into — step 4's picker. */
  @Field(() => [LandingCountryOptionModel]) countries!: LandingCountryOptionModel[];
}

@ObjectType('LandingCountryOption')
export class LandingCountryOptionModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field() code!: string;
  @Field(() => String, { nullable: true }) flagSvg?: string | null;
  @Field() currencyCode!: string;
}

@InputType('ReviewLandingPageInput')
export class ReviewLandingPageInput {
  @Field(() => ID)
  @IsString()
  @MaxLength(7)
  id!: string;

  @Field(() => LandingStatusGql)
  @IsEnum(LandingStatusGql)
  status!: LandingStatusGql;

  /** Required when rejecting — `ck_lp_rejected` refuses the row without one. */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/* ══════════════════════════════════════════════════════════════════════════
 * 083 — ABANDONED CHECKOUTS (the dashboard side)
 * ══════════════════════════════════════════════════════════════════════════ */

export enum LandingLeadStatusGql {
  open = 'open',
  converted = 'converted',
  dismissed = 'dismissed',
}
registerEnumType(LandingLeadStatusGql, { name: 'LandingLeadStatus' });

@ObjectType('LandingLead')
export class LandingLeadModel {
  @Field(() => ID) id!: string;
  @Field() landingPageId!: string;
  @Field() pageTitle!: string;
  @Field() pageSlug!: string;
  @Field(() => String, { nullable: true }) fullName?: string | null;
  /** Display form: "+966 501234567". */
  @Field() phone!: string;
  @Field(() => String, { nullable: true }) city?: string | null;
  @Field(() => String, { nullable: true }) address?: string | null;
  @Field(() => Int) quantity!: number;
  @Field(() => String, { nullable: true }) varietyCode?: string | null;
  @Field(() => LandingLeadStatusGql) status!: LandingLeadStatusGql;
  @Field(() => String, { nullable: true }) orderId?: string | null;
  @Field(() => String, { nullable: true }) merchantName?: string | null;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

@ObjectType('LandingLeadList')
export class LandingLeadListModel {
  @Field(() => [LandingLeadModel]) rows!: LandingLeadModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class LandingLeadArgs {
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) @Max(10_000) page: number = 1;
  @Field(() => Int, { defaultValue: 25 }) @IsInt() @Min(1) @Max(100) perPage: number = 25;

  @Field(() => LandingLeadStatusGql, { nullable: true })
  @IsOptional()
  @IsEnum(LandingLeadStatusGql)
  status?: LandingLeadStatusGql;

  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(7) landingPageId?: string;

  /** 085 — staff only (ignored for a merchant, who always sees his own). */
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
}

@ObjectType('LandingLeadConvert')
export class LandingLeadConvertModel {
  @Field() orderId!: string;
}
