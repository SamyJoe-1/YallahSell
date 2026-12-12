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
var GeoService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GeoService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
let GeoService = class GeoService {
    static { GeoService_1 = this; }
    db;
    cache;
    static TTL = 30 * 24 * 60 * 60;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    static cityKey = (countryId) => `geo:cities:${countryId}`;
    static areaKey = (cityId) => `geo:areas:${cityId}`;
    static DIAL_KEY = 'geo:dialcodes';
    static COUNTRIES_KEY = 'geo:countries';
    static ALL_COUNTRIES_KEY = 'geo:countries:all';
    async cities(countryId) {
        return this.cache.getOrLoad(GeoService_1.cityKey(countryId), GeoService_1.TTL, () => this.db.city.findMany({
            where: { countryId, active: true, deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
            select: { id: true, countryId: true, nameEn: true, nameAr: true },
        }));
    }
    async areas(cityId) {
        return this.cache.getOrLoad(GeoService_1.areaKey(cityId), GeoService_1.TTL, () => this.db.area.findMany({
            where: { cityId, active: true, deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
            select: { id: true, cityId: true, nameEn: true, nameAr: true },
        }));
    }
    async countries() {
        return this.cache.getOrLoad(GeoService_1.COUNTRIES_KEY, GeoService_1.TTL, () => this.db.country.findMany({
            where: { active: true, deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
            select: {
                id: true,
                code: true,
                nameEn: true,
                nameAr: true,
                flagSvg: true,
            },
        }));
    }
    async allCountries() {
        return this.cache.getOrLoad(GeoService_1.ALL_COUNTRIES_KEY, GeoService_1.TTL, () => this.db.country.findMany({
            where: { deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
            select: {
                id: true,
                code: true,
                nameEn: true,
                nameAr: true,
                flagSvg: true,
            },
        }));
    }
    async dialCodes() {
        return this.cache.getOrLoad(GeoService_1.DIAL_KEY, GeoService_1.TTL, () => this.db.country.findMany({
            where: { active: true, deletedAt: null, phoneCode: { not: null } },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
            select: {
                id: true,
                code: true,
                phoneCode: true,
                nameEn: true,
                nameAr: true,
                flagSvg: true,
            },
        }));
    }
    async knownDialCodes() {
        const rows = await this.dialCodes();
        return rows.map((r) => r.phoneCode).filter(Boolean);
    }
    async dialCodeFor(countryId) {
        const rows = await this.dialCodes();
        return rows.find((r) => r.id === countryId)?.phoneCode ?? '';
    }
    async invalidateCity(countryId) {
        await this.cache.del(GeoService_1.cityKey(countryId));
    }
    async invalidateArea(cityId) {
        await this.cache.del(GeoService_1.areaKey(cityId));
    }
    async invalidateDialCodes() {
        await this.cache.del(GeoService_1.DIAL_KEY);
    }
    async invalidateCountries() {
        await this.cache.del(GeoService_1.COUNTRIES_KEY);
        await this.cache.del(GeoService_1.ALL_COUNTRIES_KEY);
    }
};
exports.GeoService = GeoService;
exports.GeoService = GeoService = GeoService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], GeoService);
//# sourceMappingURL=geo.service.js.map