"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeoResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const geo_service_1 = require("./geo.service");
const geo_models_1 = require("./geo.models");
let GeoResolver = class GeoResolver {
    geo;
    constructor(geo) {
        this.geo = geo;
    }
    async countries() {
        const rows = await this.geo.countries();
        return rows.map((c) => ({
            id: c.id,
            code: c.code,
            nameEn: c.nameEn,
            nameAr: c.nameAr,
            flagSvg: c.flagSvg ?? null,
        }));
    }
    async allCountries() {
        const rows = await this.geo.allCountries();
        return rows.map((c) => ({
            id: c.id,
            code: c.code,
            nameEn: c.nameEn,
            nameAr: c.nameAr,
            flagSvg: c.flagSvg ?? null,
        }));
    }
    async cities(countryId) {
        const rows = await this.geo.cities(countryId);
        return rows.map((c) => ({
            id: c.id.toString(),
            countryId: c.countryId,
            nameEn: c.nameEn,
            nameAr: c.nameAr,
        }));
    }
    async areas(cityId) {
        const rows = await this.geo.areas(BigInt(cityId));
        return rows.map((a) => ({
            id: a.id.toString(),
            cityId: a.cityId.toString(),
            nameEn: a.nameEn,
            nameAr: a.nameAr,
        }));
    }
    async dialCodes() {
        const rows = await this.geo.dialCodes();
        return rows.map((c) => ({
            countryId: c.id,
            code: c.code,
            phoneCode: c.phoneCode,
            nameEn: c.nameEn,
            nameAr: c.nameAr,
            flagSvg: c.flagSvg ?? null,
        }));
    }
};
exports.GeoResolver = GeoResolver;
__decorate([
    (0, graphql_1.Query)(() => [geo_models_1.CountryModel], {
        description: 'Every country we operate in — the market picker for any dashboard ' +
            'form (integrations, landing pages). Authenticated, not permission-' +
            'gated: same class of reference data as the city list. Cached 30 days.',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], GeoResolver.prototype, "countries", null);
__decorate([
    (0, graphql_1.Query)(() => [geo_models_1.CountryModel], {
        description: 'Every country that exists, active market or not — for pickers that ' +
            'are not scoped to where we currently ship (e.g. bank account ' +
            'country). Authenticated, not permission-gated. Cached 30 days.',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], GeoResolver.prototype, "allCountries", null);
__decorate([
    (0, graphql_1.Query)(() => [geo_models_1.CityModel], {
        description: 'Cities of one country, for the address picker. Reference tier — cached 30 days.',
    }),
    __param(0, (0, graphql_1.Args)('countryId', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], GeoResolver.prototype, "cities", null);
__decorate([
    (0, graphql_1.Query)(() => [geo_models_1.AreaModel], {
        description: 'Areas of one city. Requested only after a city is chosen — there is deliberately no "all areas" query.',
    }),
    __param(0, (0, graphql_1.Args)('cityId', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], GeoResolver.prototype, "areas", null);
__decorate([
    (0, graphql_1.Query)(() => [geo_models_1.DialCodeModel], {
        description: 'Countries we operate in, with their dial prefix. The phone field’s country picker.',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], GeoResolver.prototype, "dialCodes", null);
exports.GeoResolver = GeoResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __metadata("design:paramtypes", [geo_service_1.GeoService])
], GeoResolver);
//# sourceMappingURL=geo.resolver.js.map