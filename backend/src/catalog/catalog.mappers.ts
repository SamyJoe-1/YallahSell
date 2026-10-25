import { Prisma, type $Enums } from '../prisma/catalog/generated';
import { absoluteUploadUrl } from '../common/public-urls';
import {
  BadgeColor,
  BannerModel,
  CategoryTileModel,
  CollectionTileModel,
  CountryTileModel,
  Locale,
  MoneyModel,
  ProductCardModel,
} from './catalog.models';

/**
 * Pick the value for a locale, falling back to English and then to the first
 * non-empty option.
 *
 * The fallback chain matters: the catalog database has NOT NULL trilingual
 * columns, but "NOT NULL" and "actually translated" are different claims, and
 * an empty string would render as a blank product title. Falling through to a
 * language the visitor may not read is strictly better than showing nothing.
 */
export function pickLocale(
  locale: Locale,
  values: { ar?: string | null; en?: string | null; ru?: string | null },
): string {
  const ordered = [values[locale], values.en, values.ar, values.ru];
  for (const v of ordered) {
    if (typeof v === 'string' && v.trim() !== '') return v;
  }
  return '';
}

function pickLocaleOptional(
  locale: Locale,
  values: { ar?: string | null; en?: string | null; ru?: string | null },
): string | undefined {
  const v = pickLocale(locale, values);
  return v === '' ? undefined : v;
}

/**
 * Marketing count rounding, exactly as specified: round to the nearest 100 and
 * render as "+N" (360 → 400, 1210 → 1200, 1200 → 1200).
 *
 * Below 100 the rounding is suppressed and the exact figure is returned —
 * rounding 40 to the nearest 100 gives 0, and "+0 products" on a country tile
 * reads as broken rather than approximate.
 */
export function roundCount(n: number): number {
  if (n < 100) return n;
  return Math.round(n / 100) * 100;
}

/**
 * Decimal → string, never number.
 *
 * Prisma returns Decimal objects precisely so that money survives the trip.
 * Calling .toNumber() here would push 12,2 decimals through an IEEE-754 double
 * and reintroduce exactly the rounding error the DECIMAL column exists to
 * prevent. The client receives a string and formats it with Intl.NumberFormat.
 */
function money(
  amount: Prisma.Decimal,
  currencyCode: string,
  currencySymbol: string | null,
): MoneyModel {
  return {
    amount: amount.toFixed(2),
    currencyCode,
    currencySymbol: currencySymbol ?? undefined,
  };
}

/** Row shape the card mapper needs — a product plus its joined lookups. */
export interface ProductRowForCard {
  id: number;
  slug: string;
  titleAr: string;
  titleEn: string;
  titleRu: string;
  thumbnail: string | null;
  badge: string | null;
  /**
   * Prisma generates a string-union type; the GraphQL layer needs a TS enum.
   * The two have identical members (accent | brand | danger) and both are
   * pinned to the same MySQL ENUM, so the widening cast in toProductCard is
   * safe — and it is written once, here, rather than at each call site.
   */
  badgeColor: $Enums.BadgeColor | null;
  price: Prisma.Decimal | null;
  compareAtPrice: Prisma.Decimal | null;
  /** 017 show-price gate. False ⇒ the card must print no money at all. */
  showPrice: boolean;
  /** `false` ⇒ a Services product — the card must print no money at all. */
  isDropshipping: boolean;
  /**
   * Since 005 a product has no country — it has selling countries, via offers.
   * The card reads the PRIMARY offer only (CARD_SELECT takes exactly one), so
   * this is a 0-or-1 element array, not a list to iterate.
   */
  offers: {
    country: {
      code: string;
      nameAr: string;
      nameEn: string;
      nameRu: string;
      currencyCode: string;
      currencySymbol: string | null;
    } | null;
  }[];
  category: {
    slug: string;
    nameAr: string;
    nameEn: string;
    nameRu: string;
  } | null;
}

export function toProductCard(
  row: ProductRowForCard,
  locale: Locale,
): ProductCardModel {
  // Primary offer's country. Null only for a product with no active offer at
  // all, which cannot appear in a public listing — the USD fallback below is a
  // last-resort guard, not a code path that runs.
  const country = row.offers[0]?.country ?? null;

  const currencyCode = country?.currencyCode ?? 'USD';
  const currencySymbol = country?.currencySymbol ?? null;

  // ── Whether this card may print money AT ALL. ──────────────────────────────
  //
  // Three independent reasons to withhold it, all ending in the same card:
  //
  //   showPrice === false      the 017 gate — "contact Account Managers", a
  //                            deliberate commercial decision.
  //   isDropshipping === false a Services product — never a stock number we
  //                            quote, regardless of the 017 gate.
  //   price is 0 / null        there is no sell price to show. Rendering "0"
  //                            reads as free and is the single worst number
  //                            to leak onto a storefront.
  //
  // Decided HERE, in the backend, not in the card component: a price the
  // visitor must not see is one that must never reach the browser. Sending it
  // and hiding it in CSS leaves it in the HTML source and in the JSON payload.
  const priceIsShowable =
    row.showPrice &&
    row.isDropshipping &&
    row.price != null &&
    row.price.greaterThan(0);

  const price = priceIsShowable
    ? money(row.price!, currencyCode, currencySymbol)
    : undefined;

  // The strikethrough is driven by PRESENCE of compareAtPrice on the client, so
  // the guard belongs here: a compare-at price equal to or below the real price
  // is stale data, and surfacing it would render a discount that does not exist.
  // Gated on `priceIsShowable` too: a strikethrough "was" price with no "now"
  // price beside it discloses the very number the gate is withholding.
  const hasRealDiscount =
    priceIsShowable &&
    row.compareAtPrice != null &&
    row.price != null &&
    row.compareAtPrice.greaterThan(row.price);

  const compareAtPrice =
    hasRealDiscount && row.compareAtPrice
      ? money(row.compareAtPrice, currencyCode, currencySymbol)
      : undefined;

  let discountPercent: number | undefined;
  if (hasRealDiscount && row.compareAtPrice && row.price) {
    const before = row.compareAtPrice;
    const off = before.minus(row.price).dividedBy(before).times(100);
    discountPercent = Math.round(off.toNumber());
  }

  return {
    id: String(row.id),
    slug: row.slug,
    title: pickLocale(locale, {
      ar: row.titleAr,
      en: row.titleEn,
      ru: row.titleRu,
    }),
    thumbnail: absoluteUploadUrl(row.thumbnail),
    badge: row.badge ?? undefined,
    badgeColor: (row.badgeColor as BadgeColor | null) ?? undefined,
    price,
    compareAtPrice,
    discountPercent,
    countryCode: country?.code,
    countryName: country
      ? pickLocale(locale, {
          ar: country.nameAr,
          en: country.nameEn,
          ru: country.nameRu,
        })
      : undefined,
    categorySlug: row.category?.slug,
    categoryName: row.category
      ? pickLocale(locale, {
          ar: row.category.nameAr,
          en: row.category.nameEn,
          ru: row.category.nameRu,
        })
      : undefined,
  };
}

export interface CategoryRow {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  image: string | null;
  icon: string | null;
  productsCount: number;
}

export function toCategoryTile(
  row: CategoryRow,
  locale: Locale,
): CategoryTileModel {
  return {
    id: String(row.id),
    slug: row.slug,
    name: pickLocale(locale, {
      ar: row.nameAr,
      en: row.nameEn,
      ru: row.nameRu,
    }),
    image: absoluteUploadUrl(row.image),
    icon: row.icon ?? undefined,
    productsCount: row.productsCount,
    productsCountRounded: roundCount(row.productsCount),
  };
}

export interface CountryRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  image: string | null;
  flagSvg: string;
  productsCount: number;
}

export function toCountryTile(
  row: CountryRow,
  locale: Locale,
): CountryTileModel {
  return {
    id: String(row.id),
    code: row.code,
    name: pickLocale(locale, {
      ar: row.nameAr,
      en: row.nameEn,
      ru: row.nameRu,
    }),
    image: absoluteUploadUrl(row.image),
    flagSvg: row.flagSvg || undefined,
    productsCount: row.productsCount,
    productsCountRounded: roundCount(row.productsCount),
  };
}

export interface CollectionRow {
  id: number;
  slug: string;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  image: string | null;
  productsCount: number;
}

export function toCollectionTile(
  row: CollectionRow,
  locale: Locale,
): CollectionTileModel {
  return {
    id: String(row.id),
    slug: row.slug,
    name: pickLocale(locale, {
      ar: row.nameAr,
      en: row.nameEn,
      ru: row.nameRu,
    }),
    image: absoluteUploadUrl(row.image),
    productsCount: row.productsCount,
    productsCountRounded: roundCount(row.productsCount),
  };
}

export interface BannerRow {
  id: number;
  altAr: string | null;
  altEn: string | null;
  altRu: string | null;
  imageAr: string | null;
  imageEn: string | null;
  imageRu: string | null;
  imageMobileAr: string | null;
  imageMobileEn: string | null;
  imageMobileRu: string | null;
  href: string | null;
  isExternal: boolean;
}

export function toBanner(row: BannerRow, locale: Locale): BannerModel {
  return {
    id: String(row.id),
    alt: pickLocaleOptional(locale, {
      ar: row.altAr,
      en: row.altEn,
      ru: row.altRu,
    }),
    image: absoluteUploadUrl(
      pickLocaleOptional(locale, {
        ar: row.imageAr,
        en: row.imageEn,
        ru: row.imageRu,
      }),
    ),
    imageMobile: absoluteUploadUrl(
      pickLocaleOptional(locale, {
        ar: row.imageMobileAr,
        en: row.imageMobileEn,
        ru: row.imageMobileRu,
      }),
    ),
    href: row.href ?? undefined,
    isExternal: row.isExternal,
  };
}
