"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pickLocale = pickLocale;
exports.roundCount = roundCount;
exports.toProductCard = toProductCard;
exports.toCategoryTile = toCategoryTile;
exports.toCountryTile = toCountryTile;
exports.toCollectionTile = toCollectionTile;
exports.toBanner = toBanner;
const public_urls_1 = require("../common/public-urls");
function pickLocale(locale, values) {
    const ordered = [values[locale], values.en, values.ar, values.ru];
    for (const v of ordered) {
        if (typeof v === 'string' && v.trim() !== '')
            return v;
    }
    return '';
}
function pickLocaleOptional(locale, values) {
    const v = pickLocale(locale, values);
    return v === '' ? undefined : v;
}
function roundCount(n) {
    if (n < 100)
        return n;
    return Math.round(n / 100) * 100;
}
function money(amount, currencyCode, currencySymbol) {
    return {
        amount: amount.toFixed(2),
        currencyCode,
        currencySymbol: currencySymbol ?? undefined,
    };
}
function toProductCard(row, locale) {
    const country = row.offers[0]?.country ?? null;
    const currencyCode = country?.currencyCode ?? 'USD';
    const currencySymbol = country?.currencySymbol ?? null;
    const priceIsShowable = row.showPrice &&
        row.isDropshipping &&
        row.price != null &&
        row.price.greaterThan(0);
    const price = priceIsShowable
        ? money(row.price, currencyCode, currencySymbol)
        : undefined;
    const hasRealDiscount = priceIsShowable &&
        row.compareAtPrice != null &&
        row.price != null &&
        row.compareAtPrice.greaterThan(row.price);
    const compareAtPrice = hasRealDiscount && row.compareAtPrice
        ? money(row.compareAtPrice, currencyCode, currencySymbol)
        : undefined;
    let discountPercent;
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
        thumbnail: (0, public_urls_1.absoluteUploadUrl)(row.thumbnail),
        badge: row.badge ?? undefined,
        badgeColor: row.badgeColor ?? undefined,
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
function toCategoryTile(row, locale) {
    return {
        id: String(row.id),
        slug: row.slug,
        name: pickLocale(locale, {
            ar: row.nameAr,
            en: row.nameEn,
            ru: row.nameRu,
        }),
        image: (0, public_urls_1.absoluteUploadUrl)(row.image),
        icon: row.icon ?? undefined,
        productsCount: row.productsCount,
        productsCountRounded: roundCount(row.productsCount),
    };
}
function toCountryTile(row, locale) {
    return {
        id: String(row.id),
        code: row.code,
        name: pickLocale(locale, {
            ar: row.nameAr,
            en: row.nameEn,
            ru: row.nameRu,
        }),
        image: (0, public_urls_1.absoluteUploadUrl)(row.image),
        flagSvg: row.flagSvg || undefined,
        productsCount: row.productsCount,
        productsCountRounded: roundCount(row.productsCount),
    };
}
function toCollectionTile(row, locale) {
    return {
        id: String(row.id),
        slug: row.slug,
        name: pickLocale(locale, {
            ar: row.nameAr,
            en: row.nameEn,
            ru: row.nameRu,
        }),
        image: (0, public_urls_1.absoluteUploadUrl)(row.image),
        productsCount: row.productsCount,
        productsCountRounded: roundCount(row.productsCount),
    };
}
function toBanner(row, locale) {
    return {
        id: String(row.id),
        alt: pickLocaleOptional(locale, {
            ar: row.altAr,
            en: row.altEn,
            ru: row.altRu,
        }),
        image: (0, public_urls_1.absoluteUploadUrl)(pickLocaleOptional(locale, {
            ar: row.imageAr,
            en: row.imageEn,
            ru: row.imageRu,
        })),
        imageMobile: (0, public_urls_1.absoluteUploadUrl)(pickLocaleOptional(locale, {
            ar: row.imageMobileAr,
            en: row.imageMobileEn,
            ru: row.imageMobileRu,
        })),
        href: row.href ?? undefined,
        isExternal: row.isExternal,
    };
}
//# sourceMappingURL=catalog.mappers.js.map