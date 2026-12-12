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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgencyPublicService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const CODE_RE = /^[A-Za-z0-9]{3,32}$/;
const TTL_SEC = 30 * 86_400;
let AgencyPublicService = class AgencyPublicService {
    prisma;
    cache;
    scope;
    constructor(prisma, cache, scope) {
        this.prisma = prisma;
        this.cache = cache;
        this.scope = scope;
    }
    async branding(rawCode) {
        const code = rawCode.trim();
        if (!CODE_RE.test(code))
            return null;
        const ver = await this.scope.version();
        const key = `agency:brand:v${ver}:${code.toLowerCase()}`;
        const hit = await this.cache.get(key);
        if (hit)
            return hit;
        const ref = await this.prisma.referralCode.findUnique({
            where: { code },
            select: { ownerUserId: true },
        });
        if (!ref)
            return null;
        const [agency, user] = await Promise.all([
            this.prisma.agency.findUnique({
                where: { userId: ref.ownerUserId },
                select: { active: true, logoPath: true },
            }),
            this.prisma.user.findUnique({
                where: { id: ref.ownerUserId },
                select: { firstName: true, lastName: true, deletedAt: true },
            }),
        ]);
        if (!user || user.deletedAt)
            return null;
        const out = {
            name: `${user.firstName} ${user.lastName}`.trim(),
            logoUrl: agency?.active ? (agency.logoPath ?? null) : null,
        };
        await this.cache.set(key, out, TTL_SEC);
        return out;
    }
    async contactFor(userId) {
        const me = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { agencyId: true },
        });
        const agencyId = me?.agencyId;
        if (!agencyId)
            return null;
        const ver = await this.scope.version();
        return this.cache.getOrLoad(`agency:contact:v${ver}:${agencyId}`, TTL_SEC, async () => {
            const [a, u] = await Promise.all([
                this.prisma.agency.findUnique({ where: { userId: agencyId } }),
                this.prisma.user.findUnique({
                    where: { id: agencyId },
                    select: { firstName: true, lastName: true },
                }),
            ]);
            if (!a || !a.active || !a.contactPhone || !u)
                return null;
            return {
                name: `${u.firstName} ${u.lastName}`.trim(),
                dial: a.contactDial,
                phone: a.contactPhone,
            };
        });
    }
};
exports.AgencyPublicService = AgencyPublicService;
exports.AgencyPublicService = AgencyPublicService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        merchant_scope_service_1.MerchantScopeService])
], AgencyPublicService);
//# sourceMappingURL=agency-public.service.js.map