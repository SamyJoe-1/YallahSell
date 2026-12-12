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
var AdminRateSyncService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminRateSyncService = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const admin_mutations_service_1 = require("./admin.mutations.service");
let AdminRateSyncService = class AdminRateSyncService {
    static { AdminRateSyncService_1 = this; }
    db;
    prisma;
    cache;
    writes;
    logger = new common_1.Logger(AdminRateSyncService_1.name);
    static TICK_MS = 15 * 60_000;
    static SLOT_KEY = 'fx:sync:slot';
    static SLOT_TTL_S = 12 * 3600;
    static HOLD_PCT = 25;
    static FETCH_TIMEOUT_MS = 10_000;
    timer;
    running = false;
    constructor(db, prisma, cache, writes) {
        this.db = db;
        this.prisma = prisma;
        this.cache = cache;
        this.writes = writes;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.tick(), AdminRateSyncService_1.TICK_MS);
        this.timer.unref();
        setTimeout(() => void this.tick(), 30_000).unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async tick() {
        try {
            const got = await this.cache.setNx(AdminRateSyncService_1.SLOT_KEY, new Date().toISOString(), AdminRateSyncService_1.SLOT_TTL_S);
            if (!got)
                return;
            const res = await this.run('auto', null);
            if (!res.ok) {
                await this.cache.del(AdminRateSyncService_1.SLOT_KEY).catch(() => undefined);
            }
        }
        catch (e) {
            this.logger.warn(`Rate sync tick skipped: ${e.message}`);
        }
    }
    async run(source, actorId) {
        if (this.running) {
            return {
                ok: false,
                updated: 0,
                unchanged: 0,
                notes: [],
                message: 'A sync is already running.',
            };
        }
        this.running = true;
        try {
            return await this.runInner(source, actorId);
        }
        finally {
            this.running = false;
        }
    }
    async runInner(source, actorId) {
        const countries = await this.db.country.findMany({
            where: { deletedAt: null },
            select: { id: true, nameEn: true, currencyCode: true, exchangeRate: true },
        });
        const feed = await this.fetchFeed(countries.map((c) => c.currencyCode.toUpperCase()));
        if (!feed) {
            this.logger.error('Rate sync: no feed answered.');
            return {
                ok: false,
                updated: 0,
                unchanged: 0,
                notes: [],
                message: 'Could not reach any rate feed. Nothing was changed.',
            };
        }
        const notes = [];
        const changes = [];
        let unchanged = 0;
        for (const c of countries) {
            const code = c.currencyCode.toUpperCase();
            const raw = feed.rates.get(code);
            if (raw === undefined || !Number.isFinite(raw) || raw <= 0) {
                notes.push(`${c.nameEn} (${code}): not offered by ${feed.name} — left as is.`);
                continue;
            }
            const next = new generated_1.Prisma.Decimal(raw).toDecimalPlaces(6);
            if (next.lessThanOrEqualTo(0)) {
                notes.push(`${c.nameEn} (${code}): rate rounds to zero — left as is.`);
                continue;
            }
            if (next.equals(c.exchangeRate)) {
                unchanged++;
                continue;
            }
            changes.push({ countryId: c.id, currencyCode: code, newRate: next });
        }
        const applied = await this.writes.applyRateChanges(changes, source, feed.name, actorId);
        unchanged += changes.length - applied.length;
        const message = applied.length > 0
            ? `Updated ${applied.length} rate${applied.length === 1 ? '' : 's'} from ${feed.name}.`
            : `Rates already current (checked against ${feed.name}).`;
        this.logger.log(`Rate sync (${source}): ${message} ${notes.length} note(s).`);
        return {
            ok: true,
            provider: feed.name,
            updated: applied.length,
            unchanged,
            notes,
            message,
        };
    }
    async fetchFeed(codes) {
        const need = codes.filter((c) => c !== 'USD');
        const feeds = [
            () => this.fromErApi(),
            () => this.fromFawaz(),
        ];
        let partial = null;
        for (const load of feeds) {
            try {
                const f = await load();
                if (need.every((c) => f.rates.has(c)))
                    return f;
                partial ??= f;
            }
            catch (e) {
                this.logger.warn(`Rate feed failed: ${e.message}`);
            }
        }
        return partial;
    }
    async getJson(url) {
        const res = await fetch(url, {
            signal: AbortSignal.timeout(AdminRateSyncService_1.FETCH_TIMEOUT_MS),
            headers: { accept: 'application/json' },
        });
        if (!res.ok)
            throw new Error(`${url} → HTTP ${res.status}`);
        return res.json();
    }
    async fromErApi() {
        const body = (await this.getJson('https://open.er-api.com/v6/latest/USD'));
        if (body.result !== 'success' || !body.rates) {
            throw new Error('open.er-api.com: unexpected payload');
        }
        return {
            name: 'open.er-api.com',
            rates: new Map(Object.entries(body.rates).map(([k, v]) => [k.toUpperCase(), Number(v)])),
        };
    }
    async fromFawaz() {
        const body = (await this.getJson('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json'));
        if (!body.usd)
            throw new Error('currency-api: unexpected payload');
        return {
            name: 'fawazahmed0/currency-api',
            rates: new Map(Object.entries(body.usd).map(([k, v]) => [k.toUpperCase(), Number(v)])),
        };
    }
    async history(countryId, limit) {
        const take = Math.min(Math.max(limit ?? 100, 1), 500);
        const rows = await this.db.exchangeRateHistory.findMany({
            where: countryId ? { countryId } : undefined,
            orderBy: [{ changedAt: 'desc' }, { id: 'desc' }],
            take,
        });
        if (rows.length === 0)
            return [];
        const cids = [...new Set(rows.map((r) => r.countryId))];
        const uids = [
            ...new Set(rows.map((r) => r.changedBy).filter((v) => v !== null)),
        ];
        const [countries, users] = await Promise.all([
            this.db.country.findMany({
                where: { id: { in: cids } },
                select: { id: true, nameEn: true, code: true },
            }),
            uids.length
                ? this.prisma.user.findMany({
                    where: { id: { in: uids } },
                    select: { id: true, firstName: true, lastName: true },
                })
                : Promise.resolve([]),
        ]);
        const cBy = new Map(countries.map((c) => [c.id, c]));
        const uBy = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
        return rows.map((r) => ({
            id: String(r.id),
            countryId: r.countryId,
            countryName: cBy.get(r.countryId)?.nameEn ?? `#${r.countryId}`,
            countryCode: (cBy.get(r.countryId)?.code ?? '').toUpperCase(),
            currencyCode: r.currencyCode,
            oldRate: r.oldRate.toFixed(6),
            newRate: r.newRate.toFixed(6),
            source: r.source,
            provider: r.provider ?? undefined,
            changedByName: r.changedBy !== null ? uBy.get(r.changedBy) : undefined,
            changedAt: r.changedAt.toISOString(),
        }));
    }
};
exports.AdminRateSyncService = AdminRateSyncService;
exports.AdminRateSyncService = AdminRateSyncService = AdminRateSyncService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        admin_mutations_service_1.AdminMutationsService])
], AdminRateSyncService);
//# sourceMappingURL=admin.rate-sync.service.js.map