export declare class CityModel {
    id: string;
    countryId: number;
    nameEn: string;
    nameAr: string;
}
export declare class CountryModel {
    id: number;
    code: string;
    nameEn: string;
    nameAr: string;
    flagSvg: string | null;
}
export declare class AreaModel {
    id: string;
    cityId: string;
    nameEn: string;
    nameAr: string;
}
export declare class DialCodeModel {
    countryId: number;
    code: string;
    phoneCode: string;
    nameEn: string;
    nameAr: string;
    flagSvg: string | null;
}
