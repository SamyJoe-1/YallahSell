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
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsHexColor,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';
import { MoneyModel } from '../catalog/catalog.models';
import { PageInfoModel } from '../admin/admin.models';
import {
  LandingImageModel,
  LandingLocaleGql,
  LandingPixelInput,
  LandingPixelModel,
  LandingStatusGql,
} from './landing.models';
import { PIXEL_PLATFORMS } from './landing.pixels';
import { STORE_THEMES } from './landing.store.themes';

/**
 * 083 — the merchant STORE: one storefront per seller at `/s/<slug>`, whose
 * products are his live landing pages.
 *
 * Same split as the landing pages themselves: `StorePublicModel` is what a
 * stranger receives and carries no merchant id, no status, no economics;
 * `StoreSettingsModel` is the seller's editor.
 */

/* ── Public ──────────────────────────────────────────────────────────────── */

@ObjectType('StoreProduct')
export class StoreProductModel {
  /** The landing page's slug — the card opens `/lp/<slug>`. */
  @Field() slug!: string;
  @Field() title!: string;
  @Field(() => String, { nullable: true }) badge?: string | null;
  @Field(() => LandingImageModel, { nullable: true }) image?: LandingImageModel | null;
  /** The cheapest live variety. */
  @Field(() => MoneyModel) price!: MoneyModel;
  @Field(() => MoneyModel, { nullable: true }) compareAtPrice?: MoneyModel | null;
  @Field() inStock!: boolean;
  @Field() countryCode!: string;
  /** The best rung of the page's quantity ladder, e.g. qty 3 for 449. */
  @Field(() => Int, { nullable: true }) offerQty?: number | null;
  @Field(() => MoneyModel, { nullable: true }) offerTotal?: MoneyModel | null;
  @Field() freeShipping!: boolean;

  // ── 084: what a real store's card and cart need ──────────────────────────
  /** The landing page id — the cart's line identity and the checkout's key. */
  @Field() pageId!: string;
  /** Second photo, swapped in on hover like any store card. */
  @Field(() => LandingImageModel, { nullable: true }) hoverImage?: LandingImageModel | null;
  @Field(() => Int, { nullable: true }) categoryId?: number | null;
  /** Sellable varieties. 1 = the card can add to cart directly. */
  @Field(() => Int) skuCount!: number;
  /** Set only when exactly one variety is sellable. Carried, never shown. */
  @Field(() => String, { nullable: true }) defaultSkuCode?: string | null;
  /** The page's own order counter — what "best sellers" sorts by. */
  @Field(() => Int) ordersCount!: number;
  @Field() createdAt!: string;
  /** The page's quantity ladder, so the cart prices bundles like the page. */
  @Field(() => [StoreOfferModel]) offers!: StoreOfferModel[];
}

@ObjectType('StoreOffer')
export class StoreOfferModel {
  @Field(() => Int) qty!: number;
  @Field() total!: string;
  @Field(() => String, { nullable: true }) label?: string | null;
}

/** A catalogue category that at least one of this store's products is in. */
@ObjectType('StoreCategory')
export class StoreCategoryModel {
  @Field(() => Int) id!: number;
  @Field() slug!: string;
  /** The name shoppers see: the seller's own if set, else the original. */
  @Field() name!: string;
  /** 105 — the catalogue's name (what "reset" returns to). */
  @Field() originalName!: string;
  /** 105 — the seller's own name, null when he has not set one. */
  @Field(() => String, { nullable: true }) customName?: string | null;
  @Field(() => String, { nullable: true }) image?: string | null;
  @Field(() => Int) count!: number;
  /** 085 — shown on the store. Always true in the public payload. */
  @Field({ defaultValue: true }) visible!: boolean;
}

/* ── 084: the home-page layout ─────────────────────────────────────────── */

export enum StoreSectionType {
  best_sellers = 'best_sellers',
  new_arrivals = 'new_arrivals',
  categories = 'categories',
  category_row = 'category_row',
  banner = 'banner',
  double_banner = 'double_banner',
  features = 'features',
  testimonials = 'testimonials',
  // 089 — the blocks the theme references carry (see `landing.store.layout.ts`).
  slider = 'slider',
  triple_banner = 'triple_banner',
  brands = 'brands',
  image_tiles = 'image_tiles',
  story = 'story',
  rich_text = 'rich_text',
  faq = 'faq',
  countdown = 'countdown',
  product_tabs = 'product_tabs',
}
registerEnumType(StoreSectionType, { name: 'StoreSectionType' });

@ObjectType('StoreSlide')
export class StoreSlideModel {
  @Field() image!: string;
  @Field(() => String, { nullable: true }) eyebrow?: string | null;
  @Field(() => String, { nullable: true }) title?: string | null;
  @Field(() => String, { nullable: true }) subtitle?: string | null;
  @Field(() => String, { nullable: true }) cta?: string | null;
  @Field(() => String, { nullable: true }) href?: string | null;
}

@ObjectType('StoreFeature')
export class StoreFeatureModel {
  @Field() icon!: string;
  @Field() title!: string;
  @Field() sub!: string;
}

@ObjectType('StoreSection')
export class StoreSectionModel {
  @Field(() => StoreSectionType) type!: StoreSectionType;
  @Field(() => String, { nullable: true }) title?: string | null;
  @Field(() => String, { nullable: true }) subtitle?: string | null;
  /** `category_row` only. */
  @Field(() => Int, { nullable: true }) categoryId?: number | null;
  /** Product rows: how many cards. */
  @Field(() => Int, { nullable: true }) limit?: number | null;
  /** Banners: one slide, two for `double_banner`, three for `triple_banner`;
   *  the slides of a `slider`, the logos of `brands`, the tiles of
   *  `image_tiles`, the picture of a `story`. */
  @Field(() => [StoreSlideModel], { nullable: true }) banners?: StoreSlideModel[] | null;
  /** 089 — paragraph of a `story` / `rich_text`. Plain text, never HTML. */
  @Field(() => String, { nullable: true }) text?: string | null;
  /** 089 — `faq` entries. */
  @Field(() => [StoreFaqModel], { nullable: true }) faq?: StoreFaqModel[] | null;
  /** 089 — `countdown` end (ISO 8601). The time left is computed in the
   *  browser, never cached: a value true when written is false when read. */
  @Field(() => String, { nullable: true }) endsAt?: string | null;
  /** 089 — the button of a `countdown` (label + in-store or https link). */
  @Field(() => String, { nullable: true }) cta?: string | null;
  @Field(() => String, { nullable: true }) href?: string | null;
}

@ObjectType('StoreFaq')
export class StoreFaqModel {
  @Field() q!: string;
  @Field() a!: string;
}

@ObjectType('StoreTestimonial')
export class StoreTestimonialModel {
  @Field() name!: string;
  @Field() text!: string;
  @Field(() => Int) rating!: number;
}

@ObjectType('StoreSocials')
export class StoreSocialsModel {
  @Field(() => String, { nullable: true }) instagram?: string | null;
  @Field(() => String, { nullable: true }) tiktok?: string | null;
  @Field(() => String, { nullable: true }) snapchat?: string | null;
  @Field(() => String, { nullable: true }) x?: string | null;
  @Field(() => String, { nullable: true }) facebook?: string | null;
  @Field(() => String, { nullable: true }) youtube?: string | null;
}

@ObjectType('StoreLayout')
export class StoreLayoutModel {
  @Field(() => String, { nullable: true }) announcement?: string | null;
  @Field(() => [StoreSlideModel]) heroSlides!: StoreSlideModel[];
  @Field(() => [StoreFeatureModel]) features!: StoreFeatureModel[];
  @Field(() => [StoreSectionModel]) sections!: StoreSectionModel[];
  @Field(() => [StoreTestimonialModel]) testimonials!: StoreTestimonialModel[];
  @Field(() => StoreSocialsModel) socials!: StoreSocialsModel;
  /** Buttons ("add to cart", "order now"). Hex. */
  @Field() buttonColor!: string;
  /** Badges, the announcement bar, highlights. Hex. */
  @Field() accentColor!: string;
  /** True when the seller has not saved a layout and this one is generated. */
  @Field() generated!: boolean;
}

@ObjectType('Store')
export class StorePublicModel {
  @Field() slug!: string;
  /** 104 — products open as standalone landing pages (no cart). */
  @Field({ defaultValue: false }) landingMode!: boolean;
  @Field() name!: string;
  @Field() mark!: string;
  @Field(() => String, { nullable: true }) tagline?: string | null;
  @Field(() => String, { nullable: true }) about?: string | null;
  @Field(() => String, { nullable: true }) logoUrl?: string | null;
  @Field(() => String, { nullable: true }) bannerUrl?: string | null;
  @Field() brandColor!: string;
  /** 087 — storefront theme key. */
  @Field() theme!: string;
  @Field(() => LandingLocaleGql) locale!: LandingLocaleGql;
  @Field(() => String, { nullable: true }) whatsapp?: string | null;
  @Field(() => [StoreProductModel]) products!: StoreProductModel[];
  /** 084 */
  @Field(() => [StoreCategoryModel]) categories!: StoreCategoryModel[];
  @Field(() => StoreLayoutModel) layout!: StoreLayoutModel;
  /** 085 — store-wide ad pixels (public by necessity, like a landing page's). */
  @Field(() => [LandingPixelModel]) pixels!: LandingPixelModel[];
  /**
   * 090 — the store's canonical home URL: the seller's own domain once it is
   * active, else `<slug>.<root>`, else `<catalog>/s/<slug>`. Absent on the
   * editor preview.
   */
  @Field(() => String, { nullable: true }) homeUrl?: string | null;
}

/** 085 — the hub's overview numbers, last 30 UTC days across all his pages. */
@ObjectType('StoreStats')
export class StoreStatsModel {
  @Field(() => Int) views30d!: number;
  @Field(() => Int) leads30d!: number;
  @Field(() => Int) orders30d!: number;
  @Field(() => Int) openLeads!: number;
  /** One entry per currency — a seller selling into two countries has two. */
  @Field(() => [MoneyModel]) revenue30d!: MoneyModel[];
  @Field(() => Int) livePages!: number;
  @Field(() => Int) pendingPages!: number;
}

/** One public URL for the storefront's sitemap. */
@ObjectType('StoreSitemapEntry')
export class StoreSitemapEntryModel {
  /** `/s/<slug>` or `/lp/<slug>`. */
  @Field() path!: string;
  @Field() updatedAt!: string;
}

/* ── Dashboard ───────────────────────────────────────────────────────────── */

@ObjectType('StorePageRow')
export class StorePageRowModel {
  @Field(() => ID) id!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field(() => LandingStatusGql) status!: LandingStatusGql;
  @Field(() => String, { nullable: true }) thumbnail?: string | null;
  @Field(() => MoneyModel, { nullable: true }) priceFrom?: MoneyModel | null;
  @Field() countryCode!: string;
  @Field() storeVisible!: boolean;
  @Field(() => Int) storeSort!: number;
}

@ObjectType('StoreRef')
export class StoreRefModel {
  @Field() id!: string;
  @Field() name!: string;
  @Field() slug!: string;
  @Field(() => String, { nullable: true }) countryName?: string | null;
}

@ObjectType('StoreCountry')
export class StoreCountryModel {
  @Field(() => Int) id!: number;
  @Field() code!: string;
  @Field() name!: string;
}

@ObjectType('StoreSettings')
export class StoreSettingsModel {
  /** 104 — store protection settings. */
  @Field({ defaultValue: false }) landingMode!: boolean;
  @Field(() => [String]) allowedCountries!: string[];
  /** 135 */
  @Field(() => String, { nullable: true }) id?: string | null;
  @Field(() => Int, { nullable: true }) countryId?: number | null;
  /** Every store of this merchant, oldest first. */
  @Field(() => [StoreRefModel]) stores!: StoreRefModel[];
  /** Countries this merchant has no store in yet. */
  @Field(() => [StoreCountryModel]) freeCountries!: StoreCountryModel[];
  /** Null until the seller saves his store the first time. */
  @Field(() => String, { nullable: true }) slug?: string | null;
  @Field(() => String, { nullable: true }) name?: string | null;
  @Field(() => String, { nullable: true }) mark?: string | null;
  @Field(() => String, { nullable: true }) tagline?: string | null;
  @Field(() => String, { nullable: true }) about?: string | null;
  @Field(() => String, { nullable: true }) logoUrl?: string | null;
  @Field(() => String, { nullable: true }) bannerUrl?: string | null;
  @Field() brandColor!: string;
  /** 087 */
  @Field() theme!: string;
  @Field(() => LandingLocaleGql) locale!: LandingLocaleGql;
  @Field(() => String, { nullable: true }) whatsapp?: string | null;
  @Field() active!: boolean;
  /** 114 — full access: saves publish without review. */
  @Field({ defaultValue: false }) trusted!: boolean;
  @Field() exists!: boolean;
  /** Absolute `/s/<slug>` on the storefront origin, once it exists and is on. */
  @Field(() => String, { nullable: true }) publicUrl?: string | null;
  /** 084 — the effective layout (saved, or generated when none is). */
  @Field(() => StoreLayoutModel) layout!: StoreLayoutModel;
  /** 085 */
  @Field(() => [LandingPixelModel]) pixels!: LandingPixelModel[];
  @Field(() => StoreStatsModel) stats!: StoreStatsModel;
  /** 084 — categories his live pages are in, for the builder's pickers. */
  @Field(() => [StoreCategoryModel]) categories!: StoreCategoryModel[];
  /** Every page of this seller, in store order. Only `approved` ones show. */
  @Field(() => [StorePageRowModel]) pages!: StorePageRowModel[];
}

@ArgsType()
export class StoreSettingsArgs {
  /** 135 — which of the merchant's stores. Absent = the oldest. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^(\d{1,19}|new)$/) storeId?: string;
  /** Staff only (`landing-pages.viewAll`); ignored for a merchant. */
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
}

@InputType()
export class StorePageOrderInput {
  @Field(() => ID) @IsString() @MaxLength(7) id!: string;
  @Field() @IsBoolean() visible!: boolean;
}

/* ══════════════════════════════════════════════════════════════════════════
 * 084 — layout INPUTS (the dashboard's home-page builder)
 * ══════════════════════════════════════════════════════════════════════════ */

@InputType()
export class StoreSlideInput {
  @Field() @IsString() @MaxLength(500) image!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(60) eyebrow?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) title?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) subtitle?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) cta?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(300) href?: string;
}

@InputType()
export class StoreFeatureInput {
  @Field() @IsString() @MaxLength(20) icon!: string;
  @Field() @IsString() @MaxLength(60) title!: string;
  @Field() @IsString() @MaxLength(100) sub!: string;
}

@InputType()
export class StoreFaqInput {
  @Field() @IsString() @MaxLength(200) q!: string;
  @Field() @IsString() @MaxLength(1000) a!: string;
}

@InputType()
export class StoreSectionInput {
  @Field(() => StoreSectionType) @IsEnum(StoreSectionType) type!: StoreSectionType;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(80) title?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) subtitle?: string;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) categoryId?: number;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(2) @Max(24) limit?: number;

  @Field(() => [StoreSlideInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => StoreSlideInput)
  banners?: StoreSlideInput[];

  /** 089 */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2000) text?: string;

  @Field(() => [StoreFaqInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => StoreFaqInput)
  faq?: StoreFaqInput[];

  @Field({ nullable: true }) @IsOptional() @IsISO8601() endsAt?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) cta?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(300) href?: string;
}

@InputType()
export class StoreTestimonialInput {
  @Field() @IsString() @MaxLength(80) name!: string;
  @Field() @IsString() @MaxLength(400) text!: string;
  @Field(() => Int) @IsInt() @Min(1) @Max(5) rating!: number;
}

@InputType()
export class StoreSocialsInput {
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) instagram?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) tiktok?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) snapchat?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) x?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) facebook?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) youtube?: string;
}

@InputType('StoreLayoutInput')
export class StoreLayoutInput {
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) announcement?: string;

  @Field(() => [StoreSlideInput])
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => StoreSlideInput)
  heroSlides!: StoreSlideInput[];

  @Field(() => [StoreFeatureInput])
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => StoreFeatureInput)
  features!: StoreFeatureInput[];

  @Field(() => [StoreSectionInput])
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => StoreSectionInput)
  sections!: StoreSectionInput[];

  @Field(() => [StoreTestimonialInput])
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => StoreTestimonialInput)
  testimonials!: StoreTestimonialInput[];

  @Field(() => StoreSocialsInput)
  @ValidateNested()
  @Type(() => StoreSocialsInput)
  socials!: StoreSocialsInput;

  @Field() @IsString() @IsHexColor() buttonColor!: string;
  @Field() @IsString() @IsHexColor() accentColor!: string;
}

@InputType('SaveStoreInput')
export class SaveStoreInput {
  /** 135 — required to create a store; ignored once the store has one. */
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) countryId?: number;
  /** 135 — which of the merchant's stores. Absent = the oldest. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^(\d{1,19}|new)$/) storeId?: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
  @Field() @IsString() @MinLength(3) @MaxLength(60) slug!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2) mark?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(200) tagline?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2000) about?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(500) bannerUrl?: string;
  /** Written into a `<style>` on a public page — hex only, never free text. */
  @Field() @IsString() @IsHexColor() brandColor!: string;
  /** 087 — absent = keep the saved theme. */
  @Field({ nullable: true }) @IsOptional() @IsIn(STORE_THEMES) theme?: string;
  @Field(() => LandingLocaleGql) @IsEnum(LandingLocaleGql) locale!: LandingLocaleGql;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(24) whatsapp?: string;

  /** 084 — the home-page builder. Absent = keep the saved one; send
   *  `resetLayout: true` to go back to the generated default. */
  @Field(() => StoreLayoutInput, { nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => StoreLayoutInput)
  layout?: StoreLayoutInput;

  @Field({ defaultValue: false }) @IsBoolean() resetLayout: boolean = false;

  /** Products open as one-page landing pages. Absent = keep the saved value (a NEW store starts ON). */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() landingMode?: boolean;

  /** 085 — store-wide pixels. Absent = keep the saved ones. */
  @Field(() => [LandingPixelInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PIXEL_PLATFORMS.length)
  @ValidateNested({ each: true })
  @Type(() => LandingPixelInput)
  pixels?: LandingPixelInput[];

  /** The seller's pages in the order he wants them shown, with visibility. */
  @Field(() => [StorePageOrderInput])
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StorePageOrderInput)
  pages!: StorePageOrderInput[];
}

/* ══════════════════════════════════════════════════════════════════════════
 * 084 — the cart checkout
 * ══════════════════════════════════════════════════════════════════════════ */

@InputType()
export class StoreOrderItemInput {
  @Field() @IsString() @MaxLength(7) landingPageId!: string;
  @Field() @IsString() @MaxLength(64) skuCode!: string;
  @Field(() => Int) @IsInt() @Min(1) @Max(20) quantity!: number;
}

@InputType()
export class StoreUtmInput {
  @Field() @IsString() @MaxLength(40) key!: string;
  @Field() @IsString() @MaxLength(200) value!: string;
}

@InputType('StoreOrderInput')
export class StoreOrderInput {
  @Field() @IsString() @MaxLength(60) storeSlug!: string;
  /** Minted once per checkout form; see `landing_order_keys`. */
  @Field() @IsUUID('4') idempotencyKey!: string;
  /** 103 — Cloudflare Turnstile token; required when the challenge is on. */
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(2048) captchaToken?: string;
  /** 104 — browser identity from our storefront (abuse engine). */
  @Field({ nullable: true }) @IsOptional() @Matches(/^[A-Za-z0-9-]{16,64}$/) deviceId?: string;
  @Field({ nullable: true }) @IsOptional() @Matches(/^[a-f0-9]{16,64}$/) fingerprint?: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) fullName!: string;
  @Field() @IsString() @MaxLength(6) phoneCode!: string;
  @Field() @IsString() @MaxLength(32) phone!: string;
  @Field() @IsString() @MaxLength(120) city!: string;
  @Field() @IsString() @MinLength(3) @MaxLength(500) address!: string;

  @Field(() => [StoreOrderItemInput])
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => StoreOrderItemInput)
  items!: StoreOrderItemInput[];

  @Field(() => [StoreUtmInput], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => StoreUtmInput)
  utm?: StoreUtmInput[];
}

@ObjectType('StoreOrderResult')
export class StoreOrderResultModel {
  /** Usually one. Two when a cart mixes platform stock and the seller's own
   *  goods — those are different order types by construction. */
  @Field(() => [String]) orderIds!: string[];
  @Field() total!: string;
  @Field() currencyCode!: string;
  @Field() duplicate!: boolean;
}

/* ══════════════════════════════════════════════════════════════════════════
 * 085 — the hub's one-click edits (no full-form save for a toggle)
 * ══════════════════════════════════════════════════════════════════════════ */

@InputType('StorePagesInput')
export class StorePagesInput {
  /** 135 — which of the merchant's stores. Absent = the oldest. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^(\d{1,19}|new)$/) storeId?: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;

  @Field(() => [StorePageOrderInput])
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => StorePageOrderInput)
  pages!: StorePageOrderInput[];
}

@InputType()
export class StoreCategoryPrefInput {
  @Field(() => Int) @IsInt() @Min(1) id!: number;
  @Field() @IsBoolean() visible!: boolean;
  /** 105 — this store's own display name; empty/null = the original. */
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(60) name?: string | null;
}

@InputType('StoreCategoriesInput')
export class StoreCategoriesInput {
  /** 135 — which of the merchant's stores. Absent = the oldest. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^(\d{1,19}|new)$/) storeId?: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;

  @Field(() => [StoreCategoryPrefInput])
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => StoreCategoryPrefInput)
  categories!: StoreCategoryPrefInput[];
}

/* ══════════════════════════════════════════════════════════════════════════
 * 086 — staff: every merchant's store, as a paged table
 * ══════════════════════════════════════════════════════════════════════════ */

@ObjectType('StoreRow')
export class StoreRowModel {
  @Field() id!: string;
  @Field(() => String, { nullable: true }) countryName?: string | null;
  @Field() merchantId!: string;
  @Field(() => String, { nullable: true }) merchantName?: string | null;
  @Field() slug!: string;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) logoUrl?: string | null;
  @Field() brandColor!: string;
  @Field() active!: boolean;
  @Field({ defaultValue: false }) trusted!: boolean;
  @Field(() => String, { nullable: true }) publicUrl?: string | null;
  @Field(() => Int) livePages!: number;
  @Field(() => Int) pendingPages!: number;
  @Field() createdAt!: string;
}

@ObjectType('StoreList')
export class StoreListModel {
  @Field(() => [StoreRowModel]) rows!: StoreRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class StoreListArgs {
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) @Max(10_000) page: number = 1;
  @Field(() => Int, { defaultValue: 25 }) @IsInt() @Min(1) @Max(100) perPage: number = 25;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) search?: string;
  @Field({ nullable: true }) @IsOptional() @IsBoolean() active?: boolean;
}

/* ── 090 — custom domains ────────────────────────────────────────────────── */

/** Public: which store a Host header serves. */
@ObjectType('StoreHost')
export class StoreHostModel {
  @Field() slug!: string;
  /** Canonical home (see `Store.homeUrl`). The proxy 308s other hosts here. */
  @Field() homeUrl!: string;
}

@ObjectType('StoreDomain')
export class StoreDomainModel {
  @Field() hostname!: string;
  /** `pending` | `active` | `failed` */
  @Field() status!: string;
  @Field(() => String, { nullable: true }) sslStatus?: string | null;
  /** A sentence for the seller (what is missing), when not active. */
  @Field(() => String, { nullable: true }) lastError?: string | null;
  @Field(() => String, { nullable: true }) checkedAt?: string | null;
  /** 103 — when DNS TXT ownership was proven. Null = not proven yet. */
  @Field(() => String, { nullable: true }) verifiedAt?: string | null;
  /** 103 — the ownership TXT record to add: full name + value. */
  @Field() txtName!: string;
  @Field() txtValue!: string;
  /** The CNAME record's Name, as typed at his DNS provider (`www`, `shop`, `@`). */
  @Field() recordName!: string;
  /** Root domain — most registrars refuse a CNAME there; the UI says so. */
  @Field() apex!: boolean;
}

@ObjectType('StoreDomainInfo')
export class StoreDomainInfoModel {
  /** False when the platform has no store root domain configured. */
  @Field() enabled!: boolean;
  /** `https://<slug>.yallahsell.app` — every store has one for free. */
  @Field(() => String, { nullable: true }) subdomainUrl?: string | null;
  /** What the seller CNAMEs to. */
  @Field(() => String, { nullable: true }) cnameTarget?: string | null;
  /** Where the store lives right now (custom domain once active). */
  @Field(() => String, { nullable: true }) homeUrl?: string | null;
  @Field(() => StoreDomainModel, { nullable: true }) domain?: StoreDomainModel | null;
}

@InputType()
export class ConnectStoreDomainInput {
  /** 135 — which of the merchant's stores. Absent = the oldest. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^(\d{1,19}|new)$/) storeId?: string;
  @Field() @IsString() @MaxLength(300) hostname!: string;
  /** Staff only — same scoping as `SaveStoreInput.merchantId`. */
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
}


/* ── 104 — store protection: landing mode + country lock ─────────────────── */
@InputType('StoreProtectionInput')
export class StoreProtectionInput {
  /** 135 — which of the merchant's stores. Absent = the oldest. */
  @Field({ nullable: true }) @IsOptional() @Matches(/^(\d{1,19}|new)$/) storeId?: string;
  @Field({ nullable: true }) @IsOptional() @IsNumberString() merchantId?: string;
  @Field() @IsBoolean() landingMode!: boolean;
  /** ISO alpha-2 codes. Empty = open to every country. */
  @Field(() => [String])
  @IsArray()
  @ArrayMaxSize(250)
  @Matches(/^[A-Za-z]{2}$/, { each: true })
  allowedCountries!: string[];
}

/** Public: which visitor countries may see a store / a landing page. */
@ObjectType('StorefrontAccess')
export class StorefrontAccessModel {
  /** Empty = everyone. */
  @Field(() => [String]) countries!: string[];
}
