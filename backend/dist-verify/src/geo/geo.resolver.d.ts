import { GeoService } from './geo.service';
import { AreaModel, CityModel, CountryModel, DialCodeModel } from './geo.models';
export declare class GeoResolver {
    private readonly geo;
    constructor(geo: GeoService);
    countries(): Promise<CountryModel[]>;
    allCountries(): Promise<CountryModel[]>;
    cities(countryId: number): Promise<CityModel[]>;
    areas(cityId: string): Promise<AreaModel[]>;
    dialCodes(): Promise<DialCodeModel[]>;
}
