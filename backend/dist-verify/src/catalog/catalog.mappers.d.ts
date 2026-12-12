import { Prisma, type $Enums } from '../prisma/catalog/generated';
import { BannerModel, CategoryTileModel, CollectionTileModel, CountryTileModel, Locale, ProductCardModel } from './catalog.models';
export declare function pickLocale(locale: Locale, values: {
    ar?: string | null;
    en?: string | null;
    ru?: string | null;
}): string;
export declare function roundCount(n: number): number;
export interface ProductRowForCard {
    id: number;
    slug: string;
    titleAr: string;
    titleEn: string;
    titleRu: string;
    thumbnail: string | null;
    badge: string | null;
    badgeColor: $Enums.BadgeColor | null;
    price: Prisma.Decimal | null;
    compareAtPrice: Prisma.Decimal | null;
    showPrice: boolean;
    isDropshipping: boolean;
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
export declare function toProductCard(row: ProductRowForCard, locale: Locale): ProductCardModel;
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
export declare function toCategoryTile(row: CategoryRow, locale: Locale): CategoryTileModel;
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
export declare function toCountryTile(row: CountryRow, locale: Locale): CountryTileModel;
export interface CollectionRow {
    id: number;
    slug: string;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    image: string | null;
    productsCount: number;
}
export declare function toCollectionTile(row: CollectionRow, locale: Locale): CollectionTileModel;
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
export declare function toBanner(row: BannerRow, locale: Locale): BannerModel;
