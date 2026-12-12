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
var LandingStoreDomainService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingStoreDomainService = void 0;
const common_1 = require("@nestjs/common");
const promises_1 = require("node:dns/promises");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const authz_service_1 = require("../authz/authz.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const app_exception_1 = require("../common/errors/app.exception");
const landing_service_1 = require("./landing.service");
const store_domain_provisioner_1 = require("./store-domain.provisioner");
const store_domain_cloudflare_1 = require("./store-domain.cloudflare");
const store_domain_host_1 = require("./store-domain.host");
let LandingStoreDomainService = class LandingStoreDomainService {
    static { LandingStoreDomainService_1 = this; }
    db;
    cache;
    authz;
    activity;
    storefront;
    landing;
    cf;
    provisioner;
    logger = new common_1.Logger(LandingStoreDomainService_1.name);
    static NS = 'lp';
    static TTL = 6 * 60 * 60;
    static TICK_MS = 5 * 60_000;
    static PENDING_MAX_MS = 3 * 86_400_000;
    static CHECK_COOLDOWN_MS = 10_000;
    timer;
    running = false;
    dns = new promises_1.Resolver({ timeout: 3000, tries: 2 });
    constructor(db, cache, authz, activity, storefront, landing, cf, provisioner) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
        this.activity = activity;
        this.storefront = storefront;
        this.landing = landing;
        this.cf = cf;
        this.provisioner = provisioner;
        this.dns.setServers(['1.1.1.1', '8.8.8.8']);
    }
    onModuleInit() {
        if (!(0, store_domain_host_1.domainsEnabled)())
            return;
        this.timer = setInterval(() => void this.tick(), LandingStoreDomainService_1.TICK_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async resolveHost(raw) {
        const host = (0, store_domain_host_1.normaliseHost)(raw);
        if (!host || !(0, store_domain_host_1.domainsEnabled)())
            return null;
        const v = await this.cache.version(LandingStoreDomainService_1.NS);
        return this.cache.getOrLoad(`cat:lp:v${v}:host:${host}`, LandingStoreDomainService_1.TTL, () => this.loadHost(host));
    }
    async loadHost(host) {
        const sub = (0, store_domain_host_1.slugFromSubdomain)(host);
        if (sub) {
            const store = await this.db.merchantStore.findFirst({
                where: { slug: sub, active: true },
                select: { slug: true, domain: { select: { hostname: true, status: true } } },
            });
            if (!store)
                return null;
            return { slug: store.slug, homeUrl: (0, store_domain_host_1.storeHomeUrl)(store.slug, store.domain) };
        }
        const row = await this.db.storeDomain.findUnique({
            where: { hostname: host },
            select: {
                status: true,
                hostname: true,
                verifiedAt: true,
                store: { select: { slug: true, active: true } },
            },
        });
        if (!row || row.status === 'failed' || !row.verifiedAt || !row.store.active)
            return null;
        return { slug: row.store.slug, homeUrl: (0, store_domain_host_1.storeHomeUrl)(row.store.slug, row) };
    }
    async info(actorId, merchantId, storeId) {
        const owner = await this.scopeFor(actorId, merchantId);
        const store = await this.db.merchantStore.findFirst({
            where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
            orderBy: { id: 'asc' },
            select: { slug: true, domain: true },
        });
        return this.toInfo(store?.slug ?? null, store?.domain ?? null);
    }
    async connect(rawHost, actorId, merchantId, storeId) {
        this.assertEnabled();
        const owner = await this.landing.ownerFor(actorId, merchantId);
        let host;
        try {
            host = (0, store_domain_host_1.assertCustomHost)(rawHost);
        }
        catch (e) {
            if (e instanceof store_domain_host_1.HostError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        const store = await this.db.merchantStore.findFirst({
            where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
            orderBy: { id: 'asc' },
            select: { id: true, slug: true, domain: true },
        });
        if (!store)
            throw app_exception_1.AppException.validation('Set up your store first.');
        if (store.domain) {
            if (store.domain.hostname === host)
                return this.check(actorId, merchantId, true, storeId);
            throw app_exception_1.AppException.conflict('Remove your current domain before connecting another one.');
        }
        const token = (0, store_domain_host_1.ownershipToken)(store.id, host);
        const create = () => this.db.storeDomain.create({
            data: { storeId: store.id, hostname: host, verifyToken: token },
        });
        try {
            await create();
        }
        catch (e) {
            if (e.code !== 'P2002')
                throw e;
            await this.takeOverUnproven(host, store.id, token);
            await create();
        }
        await this.afterWrite();
        this.activity.record({
            action: 'store.domain.connected',
            entityType: 'store',
            entityId: String(owner),
            entityLabel: host,
            summary: `Connected domain ${host} to store ${store.slug}`,
            actorId,
        });
        return this.check(actorId, merchantId, true, storeId);
    }
    async check(actorId, merchantId, force = false, storeId) {
        const owner = await this.landing.ownerFor(actorId, merchantId);
        const store = await this.db.merchantStore.findFirst({
            where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
            orderBy: { id: 'asc' },
            select: { slug: true, domain: true },
        });
        if (!store?.domain)
            throw app_exception_1.AppException.validation('Connect a domain first.');
        let row = store.domain;
        const fresh = row.checkedAt && Date.now() - row.checkedAt.getTime() < LandingStoreDomainService_1.CHECK_COOLDOWN_MS;
        if (!fresh || force)
            row = await this.refresh(row);
        return this.toInfo(store.slug, row);
    }
    async remove(actorId, merchantId, storeId) {
        const owner = await this.landing.ownerFor(actorId, merchantId);
        const store = await this.db.merchantStore.findFirst({
            where: { merchantId: owner, ...(storeId ? { id: BigInt(storeId) } : {}) },
            orderBy: { id: 'asc' },
            select: { slug: true, domain: true },
        });
        if (!store?.domain)
            return this.toInfo(store?.slug ?? null, null);
        const row = store.domain;
        if (row.cfId && this.cf.enabled) {
            try {
                await this.cf.remove(row.cfId);
            }
            catch (e) {
                this.logger.error(`remove ${row.hostname}: ${e.message}`);
                throw app_exception_1.AppException.validation('We could not disconnect the domain right now. Please try again in a minute.');
            }
        }
        await this.db.storeDomain.deleteMany({ where: { id: row.id } });
        void this.provisioner.deprovision(row.hostname);
        await this.afterWrite();
        this.activity.record({
            action: 'store.domain.removed',
            entityType: 'store',
            entityId: String(owner),
            entityLabel: row.hostname,
            summary: `Removed domain ${row.hostname} from store ${store.slug}`,
            actorId,
        });
        return this.toInfo(store.slug, null);
    }
    async takeOverUnproven(host, storeId, token) {
        const held = (await this.db.storeDomain.findUnique({ where: { hostname: host } }));
        if (!held)
            return;
        if (held.verifiedAt) {
            throw app_exception_1.AppException.conflict('That domain is already connected to another store.');
        }
        if (!(await this.txtProven(host, token))) {
            throw app_exception_1.AppException.conflict(`Another store has started connecting this domain but has not proven it owns it. ` +
                `If it is yours, add a TXT record named ${(0, store_domain_host_1.ownershipTxtName)(host)} with the value ${token}, then press Connect again.`);
        }
        if (held.cfId && this.cf.enabled) {
            await this.cf.remove(held.cfId).catch((e) => this.logger.warn(`takeover ${host}: CF remove failed: ${e.message}`));
        }
        await this.db.storeDomain.deleteMany({ where: { id: held.id, verifiedAt: null } });
        this.logger.warn(`Domain ${host} taken over from store ${held.storeId} by proven owner store ${storeId}`);
    }
    async txtProven(host, token) {
        try {
            const records = await this.dns.resolveTxt((0, store_domain_host_1.ownershipTxtName)(host));
            return records.some((chunks) => chunks.join('').trim() === token);
        }
        catch {
            return false;
        }
    }
    async refresh(row) {
        if (!row.verifiedAt) {
            const token = row.verifyToken ?? (0, store_domain_host_1.ownershipToken)(row.storeId, row.hostname);
            if (!(await this.txtProven(row.hostname, token))) {
                const status = this.pendingOrFailed(row);
                const updated = (await this.db.storeDomain.update({
                    where: { id: row.id },
                    data: {
                        status,
                        verifyToken: token,
                        checkedAt: new Date(),
                        lastError: `Add a TXT record named ${(0, store_domain_host_1.ownershipTxtName)(row.hostname)} with the value ${token} to prove you own this domain.`.slice(0, 300),
                    },
                }));
                if (status !== row.status)
                    await this.afterWrite();
                return updated;
            }
            row = (await this.db.storeDomain.update({
                where: { id: row.id },
                data: { verifiedAt: new Date(), verifyToken: token },
            }));
            await this.afterWrite();
        }
        const dns = await this.dnsCheck(row.hostname);
        let status = row.status;
        let sslStatus = row.sslStatus;
        let lastError = null;
        let cfId = row.cfId;
        if (this.cf.enabled) {
            try {
                let cf = cfId ? await this.cf.get(cfId) : null;
                if (!cf) {
                    cf = await this.cfCreateOrAdopt(row.hostname);
                    cfId = cf.id;
                }
                sslStatus = cf.ssl?.status ?? null;
                const live = cf.status === 'active' && sslStatus === 'active';
                status = live ? 'active' : this.pendingOrFailed(row);
                if (!live) {
                    lastError =
                        dns.error ??
                            cf.verification_errors?.[0] ??
                            cf.ssl?.validation_errors?.[0]?.message ??
                            'DNS found — waiting for the SSL certificate (usually under 15 minutes).';
                }
            }
            catch (e) {
                lastError = this.cfFriendly(e);
            }
        }
        else {
            let ok = dns.ok;
            lastError = dns.ok ? null : dns.error;
            if (dns.ok && this.provisioner.enabled) {
                const p = await this.provisioner.provision(row.hostname);
                ok = p.ok;
                lastError = p.error;
            }
            status = ok ? 'active' : this.pendingOrFailed(row);
        }
        const updated = (await this.db.storeDomain.update({
            where: { id: row.id },
            data: {
                status,
                sslStatus,
                cfId,
                lastError: lastError?.slice(0, 300) ?? null,
                checkedAt: new Date(),
            },
        }));
        if (status !== row.status)
            await this.afterWrite();
        return updated;
    }
    pendingOrFailed(row) {
        if (row.status === 'active')
            return 'pending';
        const age = Date.now() - row.createdAt.getTime();
        return row.status === 'pending' && age > LandingStoreDomainService_1.PENDING_MAX_MS ? 'failed' : 'pending';
    }
    async dnsCheck(host) {
        const target = (0, store_domain_host_1.storeCnameTarget)() ?? '';
        try {
            const cnames = await this.dns.resolveCname(host).catch(() => []);
            if (cnames.some((c) => c.toLowerCase().replace(/\.$/, '') === target))
                return { ok: true, error: null };
            if (cnames.length) {
                return {
                    ok: false,
                    error: `Your CNAME points to ${cnames[0]} — change it to ${target}.`,
                };
            }
            const [mine, theirs] = await Promise.all([
                this.dns.resolve4(host).catch(() => []),
                this.dns.resolve4(target).catch(() => []),
            ]);
            if (mine.length && mine.some((ip) => theirs.includes(ip)))
                return { ok: true, error: null };
            if (mine.length) {
                return {
                    ok: false,
                    error: `We still see an A record on ${host}. If you just added the CNAME to ${target}, DNS may still be updating — check again in a few minutes. Otherwise delete the A record and add the CNAME.`,
                };
            }
            return { ok: false, error: `No DNS record found yet for ${host}. Changes can take up to an hour to appear.` };
        }
        catch (e) {
            this.logger.warn(`dns check ${host}: ${e.message}`);
            return { ok: false, error: 'We could not look up your DNS right now. Try again in a minute.' };
        }
    }
    async cfCreateOrAdopt(host) {
        try {
            return await this.cf.create(host);
        }
        catch (e) {
            if (e instanceof store_domain_cloudflare_1.CloudflareError && e.cfCodes.includes(1406)) {
                const existing = await this.cf.find(host);
                if (existing)
                    return existing;
            }
            throw e;
        }
    }
    cfFriendly(e) {
        if (e instanceof store_domain_cloudflare_1.CloudflareError && e.cfCodes.includes(1406)) {
            return 'That domain is already registered with our network. Contact support.';
        }
        return 'Our domain service is not responding right now. Please try again in a minute.';
    }
    async tick() {
        if (this.running)
            return;
        this.running = true;
        try {
            const now = Date.now();
            const due = (await this.db.storeDomain.findMany({
                where: {
                    OR: [
                        { status: 'pending', OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now - 4 * 60_000) } }] },
                        { status: 'active', OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(now - 86_400_000) } }] },
                    ],
                },
                orderBy: { checkedAt: 'asc' },
                take: 50,
            }));
            for (const row of due) {
                const claimed = await this.db.storeDomain.updateMany({
                    where: { id: row.id, checkedAt: row.checkedAt },
                    data: { checkedAt: new Date() },
                });
                if (!claimed.count)
                    continue;
                try {
                    await this.refresh(row);
                }
                catch (e) {
                    this.logger.error(`domain re-check ${row.hostname} crashed: ${e.message}`);
                }
            }
        }
        catch (e) {
            this.logger.error(`domain cron tick failed: ${e.message}`);
        }
        finally {
            this.running = false;
        }
    }
    toInfo(slug, row) {
        return {
            enabled: (0, store_domain_host_1.domainsEnabled)(),
            subdomainUrl: slug ? (0, store_domain_host_1.subdomainUrl)(slug) : null,
            cnameTarget: (0, store_domain_host_1.storeCnameTarget)(),
            homeUrl: slug ? (0, store_domain_host_1.storeHomeUrl)(slug, row) : null,
            domain: row
                ? {
                    hostname: row.hostname,
                    status: row.status,
                    sslStatus: row.sslStatus,
                    lastError: row.lastError,
                    checkedAt: row.checkedAt?.toISOString() ?? null,
                    verifiedAt: row.verifiedAt?.toISOString() ?? null,
                    txtName: (0, store_domain_host_1.ownershipTxtName)(row.hostname),
                    txtValue: row.verifyToken ?? (0, store_domain_host_1.ownershipToken)(row.storeId, row.hostname),
                    recordName: (0, store_domain_host_1.cnameName)(row.hostname),
                    apex: (0, store_domain_host_1.looksLikeApex)(row.hostname),
                }
                : null,
        };
    }
    assertEnabled() {
        if (!(0, store_domain_host_1.domainsEnabled)()) {
            throw app_exception_1.AppException.validation('Custom domains are not available yet.');
        }
    }
    async scopeFor(actorId, requested) {
        if (!requested)
            return actorId;
        if (!(await this.authz.hasAny(actorId, ['landing-pages.viewAll'])))
            return actorId;
        return this.landing.ownerFor(actorId, requested);
    }
    async afterWrite() {
        await this.cache.bumpVersion(LandingStoreDomainService_1.NS);
        this.storefront.publish(['landing:page']);
    }
};
exports.LandingStoreDomainService = LandingStoreDomainService;
exports.LandingStoreDomainService = LandingStoreDomainService = LandingStoreDomainService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        activity_service_1.ActivityService,
        storefront_publisher_service_1.StorefrontPublisherService,
        landing_service_1.LandingService,
        store_domain_cloudflare_1.StoreDomainCloudflare,
        store_domain_provisioner_1.StoreDomainProvisioner])
], LandingStoreDomainService);
//# sourceMappingURL=landing.store-domain.service.js.map