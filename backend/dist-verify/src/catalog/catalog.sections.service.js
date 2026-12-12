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
var CatalogSectionsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogSectionsService = exports.CATALOG_SECTIONS_KEY = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const catalog_mappers_1 = require("./catalog.mappers");
exports.CATALOG_SECTIONS_KEY = 'catalog.sections';
const DEFAULT_SECTIONS = [
    {
        key: 'top_selling',
        badge: 'top_selling',
        titleAr: 'الأكثر مبيعاً',
        titleEn: 'Top Selling',
        titleRu: 'Хиты продаж',
        limit: 20,
    },
    {
        key: 'limited',
        badge: 'limited',
        titleAr: 'كميات محدودة',
        titleEn: 'Limited',
        titleRu: 'Ограниченная серия',
        limit: 10,
    },
];
let CatalogSectionsService = class CatalogSectionsService {
    static { CatalogSectionsService_1 = this; }
    prisma;
    cache;
    logger = new common_1.Logger(CatalogSectionsService_1.name);
    static TTL = 2_592_000;
    constructor(prisma, cache) {
        this.prisma = prisma;
        this.cache = cache;
    }
    async list() {
        return this.cache.getOrLoad('catalog:sections', CatalogSectionsService_1.TTL, () => this.load());
    }
    async resolved(locale) {
        const sections = await this.list();
        return sections.map((s) => ({
            ...s,
            title: (0, catalog_mappers_1.pickLocale)(locale, {
                ar: s.titleAr,
                en: s.titleEn,
                ru: s.titleRu,
            }),
        }));
    }
    async load() {
        const row = await this.prisma.appSetting.findUnique({
            where: { key: exports.CATALOG_SECTIONS_KEY },
            select: { value: true },
        });
        if (!row)
            return DEFAULT_SECTIONS;
        const parsed = this.validate(row.value);
        if (!parsed) {
            this.logger.error(`AppSetting "${exports.CATALOG_SECTIONS_KEY}" is malformed — falling back to defaults`);
            return DEFAULT_SECTIONS;
        }
        return parsed;
    }
    validate(value) {
        if (!Array.isArray(value))
            return null;
        const out = [];
        for (const raw of value) {
            if (typeof raw !== 'object' || raw === null)
                return null;
            const r = raw;
            if (typeof r.key !== 'string' ||
                typeof r.badge !== 'string' ||
                typeof r.titleAr !== 'string' ||
                typeof r.titleEn !== 'string' ||
                typeof r.titleRu !== 'string') {
                return null;
            }
            const limit = typeof r.limit === 'number' && r.limit > 0 && r.limit <= 40
                ? Math.floor(r.limit)
                : 20;
            out.push({
                key: r.key,
                badge: r.badge,
                titleAr: r.titleAr,
                titleEn: r.titleEn,
                titleRu: r.titleRu,
                limit,
            });
        }
        return out;
    }
    async ensureSeeded() {
        await this.prisma.appSetting.upsert({
            where: { key: exports.CATALOG_SECTIONS_KEY },
            update: {},
            create: {
                key: exports.CATALOG_SECTIONS_KEY,
                value: DEFAULT_SECTIONS,
                description: 'Homepage product rails. Each entry maps a products.badge value to a localized section title.',
            },
        });
    }
};
exports.CatalogSectionsService = CatalogSectionsService;
exports.CatalogSectionsService = CatalogSectionsService = CatalogSectionsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService])
], CatalogSectionsService);
//# sourceMappingURL=catalog.sections.service.js.map