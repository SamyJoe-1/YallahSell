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
var IntegrationsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegrationsService = exports.SHOPIFY_SECRET_RE = exports.TYPE_TO_URL = exports.TYPE_FROM_URL = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const orders_cache_1 = require("../orders/orders.cache");
const webhook_shield_1 = require("./webhook.shield");
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const secret_box_1 = require("../common/crypto/secret-box");
const config_1 = require("@nestjs/config");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const authz_service_1 = require("../authz/authz.service");
const google_oauth_service_1 = require("./google-oauth.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_ref_1 = require("../common/merchant-ref");
const integration_keys_1 = require("./integration-keys");
const integrations_models_1 = require("./integrations.models");
function normalizeSpreadsheetId(raw, google) {
    const trimmed = (raw ?? '').trim();
    if (!trimmed)
        return null;
    const id = google.extractSpreadsheetId(trimmed);
    if (!id) {
        throw app_exception_1.AppException.validation('That does not look like a Google Sheets link. Paste the full URL from your browser.');
    }
    return id;
}
const TYPE_TO_URL = {
    [integrations_models_1.IntegrationTypeGql.google_sheet]: 'google-sheet',
    [integrations_models_1.IntegrationTypeGql.shopify]: 'shopify',
    [integrations_models_1.IntegrationTypeGql.easy_order]: 'easy-order',
    [integrations_models_1.IntegrationTypeGql.custom]: 'custom',
    [integrations_models_1.IntegrationTypeGql.salla]: 'salla',
    [integrations_models_1.IntegrationTypeGql.lightfunnels]: 'lightfunnels',
};
exports.TYPE_TO_URL = TYPE_TO_URL;
exports.TYPE_FROM_URL = Object.fromEntries(Object.entries(TYPE_TO_URL).map(([k, v]) => [v, k]));
exports.SHOPIFY_SECRET_RE = /^[0-9a-f]{64}$/i;
const SHOPIFY_SECRET_MESSAGE = 'That is not a Shopify signing secret. Copy the 64-character value (digits and letters a-f) from Settings → Notifications → Webhooks.';
const PUSH_TYPES = new Set([
    integrations_models_1.IntegrationTypeGql.shopify,
    integrations_models_1.IntegrationTypeGql.easy_order,
    integrations_models_1.IntegrationTypeGql.custom,
    integrations_models_1.IntegrationTypeGql.salla,
    integrations_models_1.IntegrationTypeGql.lightfunnels,
]);
const MAPPED_TYPES = new Set([
    integrations_models_1.IntegrationTypeGql.custom,
    integrations_models_1.IntegrationTypeGql.google_sheet,
]);
let IntegrationsService = class IntegrationsService {
    static { IntegrationsService_1 = this; }
    db;
    auth;
    cache;
    activity;
    authz;
    config;
    google;
    shield;
    scope;
    static logger = new common_1.Logger(IntegrationsService_1.name);
    static NS = 'int';
    static TTL_SEC = 86_400;
    static ID_ATTEMPTS = 12;
    constructor(db, auth, cache, activity, authz, config, google, shield, scope) {
        this.db = db;
        this.auth = auth;
        this.cache = cache;
        this.activity = activity;
        this.authz = authz;
        this.config = config;
        this.google = google;
        this.shield = shield;
        this.scope = scope;
    }
    async agencyIds(actorId) {
        const held = await this.authz.getEffectivePermissions(actorId);
        if (held.has('integrations.viewAll') || !held.has('integrations.viewAgency'))
            return null;
        const sc = await this.scope.resolve(actorId, { all: 'integrations.viewAll', agency: 'integrations.viewAgency', self: 'integrations.view' }, held);
        return sc.kind === 'agency' ? sc.ids : null;
    }
    async scopeFor(actorId, requestedUserId) {
        const isOperator = await this.authz.hasAny(actorId, [
            'integrations.viewAll',
        ]);
        if (!isOperator) {
            const ag = requestedUserId ? await this.agencyIds(actorId) : null;
            if (ag && /^\d+$/.test(requestedUserId)) {
                const want = BigInt(requestedUserId);
                if (!ag.some((i) => i === want)) {
                    throw app_exception_1.AppException.notFound('That merchant no longer exists.');
                }
                return want;
            }
            return actorId;
        }
        if (requestedUserId) {
            try {
                return BigInt(requestedUserId);
            }
            catch {
                throw app_exception_1.AppException.validation('That merchant id is not valid.');
            }
        }
        return null;
    }
    async assertOperator(actorId) {
        if (!(await this.authz.hasAny(actorId, ['integrations.viewAll'])))
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
    }
    async list(args, actorId) {
        const owner = await this.scopeFor(actorId, args.userId);
        const canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);
        if (owner === actorId && !args.userId) {
            const ag = await this.agencyIds(actorId);
            if (ag) {
                return this.withFailedCounts(await this.listFromDb(args, ag, canViewPii));
            }
        }
        if (owner !== null && !args.userId) {
            const all = await this.byOwner(owner, canViewPii);
            return this.withFailedCounts(this.paginate(this.sortInMemory(this.filterInMemory(all, args), args), args));
        }
        return this.withFailedCounts(await this.listFromDb(args, owner, canViewPii));
    }
    async withFailedCounts(page) {
        if (page.rows.length === 0)
            return page;
        let counts = new Map();
        let created = new Map();
        try {
            const since = new Date(Date.now() - 48 * 3_600_000);
            const ids = page.rows.map((r) => r.id);
            const [failed, done] = await Promise.all([
                this.db.integrationIntakeJob.groupBy({
                    by: ['integrationId'],
                    where: { integrationId: { in: ids }, status: { in: ['dead', 'retrying'] }, createdAt: { gte: since } },
                    _count: { _all: true },
                }),
                this.db.integrationIntakeJob.groupBy({
                    by: ['integrationId'],
                    where: { integrationId: { in: ids }, status: 'done', orderId: { not: null }, createdAt: { gte: since } },
                    _count: { _all: true },
                }),
            ]);
            counts = new Map(failed.map((g) => [g.integrationId, g._count._all]));
            created = new Map(done.map((g) => [g.integrationId, g._count._all]));
        }
        catch (e) {
            IntegrationsService_1.logger.error(`delivery counts unavailable: ${e?.message}`);
        }
        return {
            ...page,
            rows: page.rows.map((r) => ({
                ...r,
                failedCount: counts.get(r.id) ?? 0,
                ordersCreated48h: created.get(r.id) ?? 0,
            })),
        };
    }
    async byOwner(userId, canViewPii) {
        const v = await this.cache.version(IntegrationsService_1.NS);
        return this.cache.getOrLoad(`cat:int:v${v}:user:${userId}:${canViewPii ? 'pii' : 'nopii'}`, IntegrationsService_1.TTL_SEC, async () => {
            const rows = await this.db.integration.findMany({
                where: { userId, deletedAt: null, verifyPending: false },
                orderBy: [{ status: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
                include: this.rowInclude(),
            });
            return this.mapRows(rows, canViewPii);
        });
    }
    filterInMemory(rows, args) {
        const needle = args.search?.trim().toLowerCase();
        return rows.filter((r) => (!args.type || r.type === args.type) &&
            (!args.market || r.market === args.market) &&
            (!args.state || r.state === args.state) &&
            (!args.countryId || r.countryId === args.countryId) &&
            (!needle ||
                (r.label ?? '').toLowerCase().includes(needle) ||
                (r.target.storeName ?? '').toLowerCase().includes(needle) ||
                (r.target.shopDomain ?? '').toLowerCase().includes(needle)));
    }
    paginate(rows, args) {
        const perPage = args.perPage;
        const total = rows.length;
        const totalPages = Math.max(1, Math.ceil(total / perPage));
        const page = Math.min(Math.max(1, args.page), totalPages);
        const slice = rows.slice((page - 1) * perPage, page * perPage);
        const from = total === 0 ? 0 : (page - 1) * perPage + 1;
        return {
            rows: slice,
            pageInfo: {
                page,
                perPage,
                total,
                totalPages,
                from,
                to: total === 0 ? 0 : from + slice.length - 1,
                clamped: page !== args.page,
            },
        };
    }
    async listFromDb(args, owner, canViewPii) {
        const where = {
            deletedAt: null,
            verifyPending: false,
            ...(owner !== null
                ? { userId: Array.isArray(owner) ? { in: owner } : owner }
                : {}),
            ...(args.type ? { type: args.type } : {}),
            ...(args.market ? { market: args.market } : {}),
            ...(args.countryId ? { countryId: args.countryId } : {}),
            ...this.stateWhere(args.state),
            ...(args.search?.trim()
                ? {
                    OR: [
                        { label: { contains: args.search.trim() } },
                        { shopify: { storeName: { contains: args.search.trim() } } },
                        { easyOrder: { storeName: { contains: args.search.trim() } } },
                        { custom: { platformName: { contains: args.search.trim() } } },
                        { salla: { storeName: { contains: args.search.trim() } } },
                        { lightfunnels: { storeName: { contains: args.search.trim() } } },
                    ],
                }
                : {}),
        };
        const total = await this.db.integration.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / args.perPage));
        const page = Math.min(Math.max(1, args.page), totalPages);
        const rows = await this.db.integration.findMany({
            where,
            orderBy: this.orderByFor(args),
            skip: (page - 1) * args.perPage,
            take: args.perPage,
            include: this.rowInclude(),
        });
        const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
        return {
            rows: await this.mapRows(rows, canViewPii),
            pageInfo: {
                page,
                perPage: args.perPage,
                total,
                totalPages,
                from,
                to: total === 0 ? 0 : from + rows.length - 1,
                clamped: page !== args.page,
            },
        };
    }
    orderByFor(args) {
        const dir = args.dir === 'asc' ? 'asc' : 'desc';
        const flip = (d) => (d === 'asc' ? 'desc' : 'asc');
        switch (args.sort) {
            case 'state':
                return [{ status: flip(dir) }, { blockedAt: dir }, { verifiedAt: flip(dir) }, { createdAt: 'desc' }];
            case 'updatedAt':
                return [{ updatedAt: dir }, { id: 'asc' }];
            case 'createdAt':
                return [{ createdAt: dir }, { id: 'asc' }];
            default:
                return [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
        }
    }
    sortInMemory(rows, args) {
        const sort = args.sort && ['state', 'updatedAt', 'createdAt'].includes(args.sort) ? args.sort : 'updatedAt';
        const dir = sort === 'updatedAt' && sort !== args.sort ? -1 : args.dir === 'asc' ? 1 : -1;
        const rank = { live: 0, paused: 1, pending: 2, disabled: 3 };
        const key = (r) => sort === 'state' ? (rank[r.state] ?? 9) : sort === 'updatedAt' ? (r.updatedAt ?? r.createdAt) : r.createdAt;
        return [...rows].sort((a, b) => (key(a) < key(b) ? -dir : key(a) > key(b) ? dir : 0));
    }
    stateWhere(state) {
        switch (state) {
            case integrations_models_1.IntegrationState.pending:
                return { verifiedAt: null, blockedAt: null };
            case integrations_models_1.IntegrationState.disabled:
                return { blockedAt: { not: null } };
            case integrations_models_1.IntegrationState.live:
                return { status: true };
            case integrations_models_1.IntegrationState.paused:
                return { status: false, verifiedAt: { not: null }, blockedAt: null };
            default:
                return {};
        }
    }
    rowInclude() {
        return {
            country: {
                select: { nameEn: true, code: true, flagSvg: true },
            },
            shopify: true,
            easyOrder: true,
            salla: {
                select: {
                    id: true,
                    storeName: true,
                    storefrontUrl: true,
                    merchantId: true,
                    webhookSecretEnc: true,
                },
            },
            lightfunnels: { select: { id: true, storeName: true, storefrontUrl: true } },
            custom: { select: { id: true, platformName: true, platformUrl: true } },
            googleSheet: { include: { oauthAccount: { select: { id: true, email: true } } } },
            _count: { select: { products: true } },
        };
    }
    async mapRows(rows, canViewPii) {
        const ids = [...new Set(rows.map((r) => r.userId))];
        const users = ids.length
            ? await this.auth.user.findMany({
                where: { id: { in: ids } },
                select: { id: true, username: true },
            })
            : [];
        const nameById = new Map(users.map((u) => [u.id.toString(), u.username]));
        return rows.map((r) => this.mapRow(r, nameById, canViewPii));
    }
    mapRow(r, nameById, canViewPii) {
        const type = r.type;
        const state = r.blockedAt
            ? integrations_models_1.IntegrationState.disabled
            : !r.verifiedAt
                ? integrations_models_1.IntegrationState.pending
                : r.status
                    ? integrations_models_1.IntegrationState.live
                    : integrations_models_1.IntegrationState.paused;
        const target = {
            storeName: r.shopify?.storeName ??
                r.easyOrder?.storeName ??
                r.salla?.storeName ??
                r.lightfunnels?.storeName ??
                r.custom?.platformName ??
                r.googleSheet?.sheetName ??
                undefined,
            storefrontUrl: r.shopify?.storefrontUrl ??
                r.easyOrder?.storefrontUrl ??
                r.salla?.storefrontUrl ??
                r.lightfunnels?.storefrontUrl ??
                r.custom?.platformUrl ??
                undefined,
            shopDomain: r.shopify?.shopDomain ?? r.easyOrder?.shopDomain ?? undefined,
            sallaMerchantId: r.salla?.merchantId?.toString() ?? undefined,
            hasWebhookSecret: !!r.salla?.webhookSecretEnc,
            hasAppSecret: !!r.shopify?.apiSecretEnc,
            hasSigningSecret: !!r.signingSecretEnc,
            googleAccountId: r.googleSheet?.oauthAccount?.id?.toString() ?? undefined,
            googleAccountEmail: r.googleSheet?.oauthAccount?.email ??
                r.googleSheet?.googleAccountEmail ??
                undefined,
            spreadsheetId: r.googleSheet?.spreadsheetId ?? undefined,
            sheetName: r.googleSheet?.sheetName ?? undefined,
            spreadsheetTitle: r.googleSheet?.spreadsheetTitle ?? undefined,
            hasRefreshToken: !!r.googleSheet?.refreshTokenEnc,
            lastRowImported: r.googleSheet?.lastRowImported ?? 0,
            lastSyncedAt: r.googleSheet?.lastSyncedAt?.toISOString() ?? undefined,
        };
        return {
            id: r.id,
            label: r.label ?? null,
            type,
            market: r.market,
            state,
            status: !!r.status,
            countryId: r.countryId,
            feeProfileId: r.feeProfileId,
            countryName: r.country?.nameEn ?? '',
            countryCode: r.country?.code ?? '',
            flagSvg: r.country?.flagSvg ?? undefined,
            userId: String(r.userId),
            userName: (0, merchant_ref_1.merchantRef)(r.userId, nameById.get(String(r.userId)), canViewPii),
            target,
            webhookPath: PUSH_TYPES.has(type)
                ? `${this.webhookBase()}/${TYPE_TO_URL[type]}/${r.id}`
                : undefined,
            secretRotatedAt: r.secretRotatedAt?.toISOString() ?? undefined,
            productCount: r._count?.products ?? 0,
            failedCount: 0,
            ordersCreated48h: 0,
            ordersReceived: r.ordersReceived,
            lastReceivedAt: r.lastReceivedAt?.toISOString() ?? undefined,
            verifiedAt: r.verifiedAt?.toISOString() ?? undefined,
            blockedAt: r.blockedAt?.toISOString() ?? undefined,
            blockedReason: r.blockedReason ?? undefined,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt?.toISOString() ?? undefined,
        };
    }
    webhookBase() {
        const origin = this.config.get('publicApiUrl') ??
            process.env.PUBLIC_API_URL ??
            'http://localhost:4000';
        return `${origin.replace(/\/+$/, '')}/webhook`;
    }
    async detail(id, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
            include: {
                ...this.rowInclude(),
                custom: true,
                products: {
                    include: {
                        sku: {
                            include: {
                                products: {
                                    select: { id: true, titleEn: true, thumbnail: true },
                                },
                                skuList: { select: { code: true } },
                            },
                        },
                    },
                },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        await this.assertOwner(row.userId, actorId);
        const canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);
        const nameById = new Map();
        const user = await this.auth.user.findUnique({
            where: { id: row.userId },
            select: { username: true },
        });
        nameById.set(String(row.userId), user?.username ?? null);
        const type = row.type;
        const rawDoc = type === integrations_models_1.IntegrationTypeGql.custom
            ? row.custom?.document
            : type === integrations_models_1.IntegrationTypeGql.google_sheet
                ? row.googleSheet?.columnMapping
                : null;
        return {
            integration: this.mapRow(row, nameById, canViewPii),
            mapping: rawDoc ? this.mappingModel(rawDoc) : undefined,
            products: (row.products ?? []).map((p) => this.skuModel(p.sku)),
        };
    }
    mappingModel(raw) {
        const parsed = (0, integration_keys_1.readMappingDocument)(raw);
        const line = (k, value) => ({
            key: k.key,
            labelKey: k.labelKey,
            requirement: k.requirement,
            hint: k.hint,
            parameter: value,
        });
        return {
            fields: integration_keys_1.ORDER_KEYS.map((k) => line(k, parsed.fields[k.key] ?? '')),
            products: integration_keys_1.PRODUCT_KEYS.map((k) => line(k, parsed.products[k.key] ?? '')),
            extras: Object.entries(parsed.extras ?? {}).map(([k, v]) => ({
                key: k,
                labelKey: 'intKey.custom',
                requirement: 'optional',
                parameter: v,
            })),
        };
    }
    skuModel(sku) {
        let varietyLabel = '';
        if (sku.varietyJson) {
            try {
                const parsed = JSON.parse(sku.varietyJson);
                if (Array.isArray(parsed)) {
                    varietyLabel = parsed
                        .map((v) => v?.label ?? v?.value)
                        .filter(Boolean)
                        .join(' / ');
                }
            }
            catch {
                varietyLabel = '';
            }
        }
        return {
            skuId: String(sku.id),
            code: sku.skuList?.code ?? '',
            productId: sku.productId,
            productTitle: sku.products?.titleEn ?? '',
            thumbnail: sku.products?.thumbnail ?? undefined,
            varietyLabel,
            stock: sku.stock,
            traderPrice: sku.traderPrice?.toString() ?? undefined,
            active: !!sku.active,
        };
    }
    async skuPicker(args, actorId) {
        const owner = (await this.scopeFor(actorId, args.userId)) ?? actorId;
        const needle = args.search?.trim();
        const where = {
            deletedAt: null,
            active: true,
            countryId: args.countryId,
            ...(args.market === integrations_models_1.IntegrationMarket.wholesale
                ? { saleType: 'wholesale', merchantId: owner }
                :
                    { saleType: 'dropshipping', ownerKey: BigInt(0) }),
            ...(needle
                ? {
                    OR: [
                        { skuList: { code: { contains: needle } } },
                        { products: { titleEn: { contains: needle } } },
                        { products: { titleAr: { contains: needle } } },
                    ],
                }
                : {}),
        };
        const rows = await this.db.productSku.findMany({
            where,
            take: args.limit,
            orderBy: { skuList: { code: 'asc' } },
            include: {
                products: { select: { id: true, titleEn: true, thumbnail: true } },
                skuList: { select: { code: true } },
            },
        });
        return rows.map((s) => this.skuModel(s));
    }
    async assertOwner(rowUserId, actorId) {
        if (rowUserId === actorId)
            return;
        if (await this.authz.hasAny(actorId, ['integrations.viewAll']))
            return;
        const ag = await this.agencyIds(actorId);
        if (ag?.some((i) => i === rowUserId))
            return;
        throw app_exception_1.AppException.notFound('That integration no longer exists.');
    }
    async assertVisible(id, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
            select: {
                id: true,
                userId: true,
                type: true,
                googleSheet: {
                    select: {
                        id: true,
                        oauthAccountId: true,
                        spreadsheetId: true,
                        sheetName: true,
                        lastFetchJson: true,
                        lastFetchAt: true,
                        lastSyncedAt: true,
                        lastRowImported: true,
                    },
                },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        await this.assertOwner(row.userId, actorId);
        return row;
    }
    async assertGoogleAccountVisible(accountId, actorId) {
        const acc = await this.db.googleOAuthAccount.findUnique({
            where: { id: accountId },
            select: { userId: true },
        });
        if (!acc)
            throw app_exception_1.AppException.notFound('That Google account is not connected.');
        await this.assertOwner(acc.userId, actorId);
    }
    async newId() {
        for (let i = 0; i < IntegrationsService_1.ID_ATTEMPTS; i++) {
            const id = String((0, node_crypto_1.randomInt)(1_000_000, 10_000_000));
            const clash = await this.db.integration.findUnique({
                where: { id },
                select: { id: true },
            });
            if (!clash)
                return id;
        }
        throw app_exception_1.AppException.conflict('Could not allocate an integration id. This table has outgrown its 7-digit id scheme.');
    }
    newSecret() {
        const token = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        return { token, hash: (0, node_crypto_1.createHash)('sha256').update(token).digest('hex') };
    }
    async resolveFeeProfile(id, countryId, market, staff) {
        if (id == null) {
            throw app_exception_1.AppException.validation('Pick a profile fee for this connection.');
        }
        const profile = await this.db.profileFee.findFirst({
            where: { id, agencyId: null },
            select: {
                id: true,
                countryId: true,
                operation: true,
                public: true,
                logisticOn: true,
                callCenterOn: true,
            },
        });
        if (!profile) {
            throw app_exception_1.AppException.validation('That fee profile no longer exists.');
        }
        if (!profile.public && !staff) {
            throw app_exception_1.AppException.validation('That fee profile no longer exists.');
        }
        if (profile.operation === 'dropshipping' && !profile.public) {
            if (!profile.logisticOn) {
                throw app_exception_1.AppException.validation('Call-center-only drop-shipping profiles are not supported yet.');
            }
            if (!profile.callCenterOn && !profile.logisticOn) {
                throw app_exception_1.AppException.validation('That fee profile has both phases switched off.');
            }
        }
        if (profile.countryId !== countryId) {
            throw app_exception_1.AppException.validation('That fee profile belongs to a different country.');
        }
        const wantsDropship = market === integrations_models_1.IntegrationMarket.dropshipping;
        if (wantsDropship && profile.operation !== 'dropshipping') {
            throw app_exception_1.AppException.validation('A drop-shipping connection must use a drop-shipping price list.');
        }
        if (!wantsDropship && profile.operation === 'dropshipping') {
            throw app_exception_1.AppException.validation('A services connection cannot use a drop-shipping price list.');
        }
        return profile.id;
    }
    async feeProfileOptions(market, countryId, actorId) {
        const staff = await this.authz.hasAny(actorId, ['integrations.viewAll']);
        const wantsDropship = market === integrations_models_1.IntegrationMarket.dropshipping;
        const rows = await this.db.profileFee.findMany({
            where: {
                countryId,
                agencyId: null,
                operation: wantsDropship ? 'dropshipping' : { not: 'dropshipping' },
                ...(staff ? {} : { public: true }),
            },
            select: { id: true, name: true, operation: true, public: true },
            orderBy: [{ public: 'desc' }, { name: 'asc' }],
        });
        return rows.map((r) => ({
            id: String(r.id),
            name: r.name,
            operation: r.operation,
            public: r.public,
        }));
    }
    async save(input, actorId, opts) {
        const isOperator = await this.authz.hasAny(actorId, [
            'integrations.viewAll',
        ]);
        let owner = actorId;
        if (input.userId && /^\d+$/.test(input.userId)) {
            if (isOperator) {
                owner = BigInt(input.userId);
            }
            else {
                const ag = await this.agencyIds(actorId);
                if (ag) {
                    const want = BigInt(input.userId);
                    if (!ag.some((i) => i === want)) {
                        throw app_exception_1.AppException.notFound('That merchant no longer exists.');
                    }
                    owner = want;
                }
            }
        }
        const country = await this.db.country.findFirst({
            where: { id: input.countryId, deletedAt: null },
            select: { id: true, nameEn: true },
        });
        if (!country) {
            throw app_exception_1.AppException.validation('Pick a country that still exists.');
        }
        const feeProfileId = await this.resolveFeeProfile(input.feeProfileId ?? null, input.countryId, input.market, isOperator);
        const existing = input.id
            ? await this.db.integration.findFirst({
                where: { id: input.id, deletedAt: null },
            })
            : null;
        if (input.id && !existing) {
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        }
        if (existing)
            await this.assertOwner(existing.userId, actorId);
        const type = existing
            ? existing.type
            : input.type;
        if (existing && input.type !== type) {
            throw app_exception_1.AppException.validation('An integration’s type cannot be changed. Create a new one instead.');
        }
        const isLf = type === integrations_models_1.IntegrationTypeGql.lightfunnels;
        if (isLf && !existing && !opts?.lightfunnelsInstall) {
            throw app_exception_1.AppException.validation('Lightfunnels connects from inside Lightfunnels: install the YallahSell app there.');
        }
        const document = MAPPED_TYPES.has(type)
            ? this.documentFrom(input)
            : undefined;
        const skuIds = await this.validateSkus(input, owner, type);
        const run = async () => this.db.$transaction(async (tx) => {
            const targetId = await this.upsertTarget(tx, input, type, owner, actorId, existing, opts?.shopifyApp);
            if (existing) {
                await tx.integration.update({
                    where: { id: existing.id },
                    data: {
                        label: input.label?.trim() || null,
                        countryId: input.countryId,
                        market: input.market,
                        feeProfileId,
                        ...(isOperator ? { allowMulti: true } : {}),
                    },
                });
                await this.writeDocument(tx, type, targetId, document);
                await this.replaceProducts(tx, existing.id, skuIds);
                return { id: existing.id, token: null };
            }
            await this.writeDocument(tx, type, targetId, document);
            const draft = type === integrations_models_1.IntegrationTypeGql.shopify && !opts?.shopifyApp;
            if (draft) {
                await tx.integration.updateMany({
                    where: {
                        userId: owner,
                        type: type,
                        countryId: input.countryId,
                        market: input.market,
                        feeProfileId,
                        verifyPending: true,
                        deletedAt: null,
                    },
                    data: { deletedAt: new Date() },
                });
            }
            const id = await this.newId();
            const secret = PUSH_TYPES.has(type) ? this.newSecret() : null;
            await tx.integration.create({
                data: {
                    id,
                    userId: owner,
                    countryId: input.countryId,
                    type: type,
                    label: input.label?.trim() || null,
                    market: input.market,
                    feeProfileId,
                    allowMulti: isOperator,
                    status: isLf || !!opts?.shopifyApp,
                    verifiedAt: isLf || opts?.shopifyApp ? new Date() : null,
                    verifyPending: draft,
                    secretHash: secret?.hash ?? null,
                    secretRotatedAt: secret ? new Date() : null,
                    ...this.targetColumn(type, targetId),
                },
            });
            await this.replaceProducts(tx, id, skuIds);
            return { id, token: secret?.token ?? null };
        }, { timeout: 30_000, maxWait: 10_000 });
        let result;
        try {
            result = await this.runWithRetry(run);
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === 'P2002') {
                throw this.uniqueViolation(e, input);
            }
            const code = e?.code;
            IntegrationsService_1.logger.error(`saveIntegration failed (id=${input.id ?? 'new'} type=${type} skus=${skuIds.length} code=${code ?? 'n/a'}): ${e?.message}`, e?.stack);
            if (code === 'P2003') {
                throw app_exception_1.AppException.validation('One of the selected products was just removed. Reload the list and pick again.');
            }
            if (code === 'P2028' || code === 'P2034') {
                throw app_exception_1.AppException.validation('The server was busy saving this integration. Please press Save again.');
            }
            throw e;
        }
        await this.cache.bumpVersion(IntegrationsService_1.NS);
        await this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS);
        this.activity.record({
            action: existing ? 'integration.updated' : 'integration.created',
            entityType: 'integration',
            entityId: result.id,
            entityLabel: input.label?.trim() || input.storeName?.trim() || result.id,
            summary: `${existing ? 'Updated' : 'Created'} ${TYPE_TO_URL[type]} integration "${input.label?.trim() || input.storeName?.trim() || result.id}" (${country.nameEn}, ${input.market})`,
            actorId,
        });
        return {
            id: result.id,
            webhookUrl: result.token
                ? `${this.webhookBase()}/${TYPE_TO_URL[type]}/${result.id}?t=${result.token}`
                : '',
        };
    }
    uniqueViolation(e, input) {
        const target = JSON.stringify(e.meta ?? '');
        IntegrationsService_1.logger.debug(`Integration unique violation — meta=${target}`);
        if (target.includes('uq_int_combo') || target.includes('deleted_key')) {
            return app_exception_1.AppException.conflict(`You already have a ${TYPE_TO_URL[input.type]} integration for this country, ${input.market} and profile fee. ` +
                'Edit that one, or change the country, market or profile fee.');
        }
        if (target.includes('shop_domain')) {
            return app_exception_1.AppException.conflict('That store is already connected to another account. Disconnect it there first.');
        }
        return app_exception_1.AppException.conflict('That integration conflicts with one that already exists.');
    }
    documentFrom(input) {
        if (!input.mapping) {
            throw app_exception_1.AppException.validation('This integration type needs its field mapping filled in.');
        }
        const toRecord = (lines) => Object.fromEntries(lines.map((l) => [l.key, l.parameter]));
        try {
            return (0, integration_keys_1.buildMappingDocument)({
                fields: toRecord(input.mapping.fields),
                products: toRecord(input.mapping.products),
                extras: toRecord(input.mapping.extras ?? []),
            });
        }
        catch (e) {
            if (e instanceof integration_keys_1.MappingError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
    }
    async validateSkus(input, owner, type) {
        const raw = input.skuIds ?? [];
        if (raw.length === 0)
            return [];
        let ids;
        try {
            ids = [...new Set(raw)].map((s) => BigInt(s));
        }
        catch {
            throw app_exception_1.AppException.validation('One of the selected products is invalid.');
        }
        const legal = await this.db.productSku.findMany({
            where: {
                id: { in: ids },
                deletedAt: null,
                countryId: input.countryId,
                ...(input.market === integrations_models_1.IntegrationMarket.wholesale
                    ? { saleType: 'wholesale', merchantId: owner }
                    : { saleType: 'dropshipping', ownerKey: BigInt(0) }),
            },
            select: { id: true },
        });
        if (legal.length !== ids.length) {
            const found = new Set(legal.map((s) => s.id));
            const rejected = ids.filter((i) => !found.has(i)).length;
            throw app_exception_1.AppException.validation(`${rejected} of the selected products are not available for ${input.market} in this country.`);
        }
        void type;
        return legal.map((s) => s.id);
    }
    async upsertTarget(tx, input, type, owner, actorId, existing, shopifyApp) {
        const storeName = input.storeName?.trim();
        if (type !== integrations_models_1.IntegrationTypeGql.google_sheet && !storeName) {
            throw app_exception_1.AppException.validation(type === integrations_models_1.IntegrationTypeGql.custom
                ? 'The platform name is required.'
                : 'The store name is required.');
        }
        const name = storeName ?? '';
        switch (type) {
            case integrations_models_1.IntegrationTypeGql.shopify: {
                const shopifySecretIn = input.shopifyAppSecret?.trim();
                if (shopifySecretIn && !exports.SHOPIFY_SECRET_RE.test(shopifySecretIn)) {
                    throw app_exception_1.AppException.validation(SHOPIFY_SECRET_MESSAGE);
                }
                const shopifySecretPatch = shopifySecretIn
                    ? { apiSecretEnc: new Uint8Array((0, secret_box_1.seal)(shopifySecretIn)) }
                    : {};
                if (existing?.shopifyId) {
                    await tx.integrationShopify.update({
                        where: { id: existing.shopifyId },
                        data: {
                            storeName: name,
                            storefrontUrl: input.storefrontUrl?.trim() || null,
                            ...shopifySecretPatch,
                        },
                    });
                    return existing.shopifyId;
                }
                if (shopifyApp) {
                    const row = await tx.integrationShopify.create({
                        data: {
                            userId: owner,
                            storeName: name,
                            storefrontUrl: input.storefrontUrl?.trim() || null,
                            shopDomain: shopifyApp.shopDomain,
                            appManaged: true,
                            adminTokenEnc: new Uint8Array(shopifyApp.adminTokenEnc),
                            refreshTokenEnc: shopifyApp.refreshTokenEnc ? new Uint8Array(shopifyApp.refreshTokenEnc) : null,
                            tokenExpiresAt: shopifyApp.tokenExpiresAt,
                            refreshExpiresAt: shopifyApp.refreshExpiresAt,
                            scopes: shopifyApp.scopes,
                        },
                    });
                    return row.id;
                }
                if (!shopifySecretIn)
                    throw app_exception_1.AppException.validation('Enter Shopify app secret first');
                const row = await tx.integrationShopify.create({
                    data: {
                        userId: owner,
                        storeName: name,
                        storefrontUrl: input.storefrontUrl?.trim() || null,
                        ...shopifySecretPatch,
                    },
                });
                return row.id;
            }
            case integrations_models_1.IntegrationTypeGql.easy_order: {
                if (existing?.easyOrderId) {
                    await tx.integrationEasyOrder.update({
                        where: { id: existing.easyOrderId },
                        data: {
                            storeName: name,
                            storefrontUrl: input.storefrontUrl?.trim() || null,
                        },
                    });
                    return existing.easyOrderId;
                }
                const row = await tx.integrationEasyOrder.create({
                    data: {
                        userId: owner,
                        storeName: name,
                        storefrontUrl: input.storefrontUrl?.trim() || null,
                    },
                });
                return row.id;
            }
            case integrations_models_1.IntegrationTypeGql.salla: {
                const secretIn = input.sallaWebhookSecret?.trim();
                const secretPatch = input.sallaWebhookSecret === undefined
                    ? {}
                    : {
                        webhookSecretEnc: secretIn
                            ? new Uint8Array((0, secret_box_1.seal)(secretIn))
                            : null,
                    };
                let merchantPatch = {};
                if (input.sallaMerchantId !== undefined) {
                    const m = input.sallaMerchantId.trim();
                    if (m && !/^\d{1,18}$/.test(m)) {
                        throw app_exception_1.AppException.validation('The Salla store id must be digits only.');
                    }
                    merchantPatch = { merchantId: m ? BigInt(m) : null };
                }
                if (existing?.sallaId) {
                    await tx.integrationSalla.update({
                        where: { id: existing.sallaId },
                        data: {
                            storeName: name,
                            storefrontUrl: input.storefrontUrl?.trim() || null,
                            ...secretPatch,
                            ...merchantPatch,
                        },
                    });
                    return existing.sallaId;
                }
                const row = await tx.integrationSalla.create({
                    data: {
                        userId: owner,
                        storeName: name,
                        storefrontUrl: input.storefrontUrl?.trim() || null,
                        ...secretPatch,
                        ...merchantPatch,
                    },
                });
                return row.id;
            }
            case integrations_models_1.IntegrationTypeGql.lightfunnels: {
                if (existing?.lightfunnelsId) {
                    await tx.integrationLightfunnels.update({
                        where: { id: existing.lightfunnelsId },
                        data: {
                            storeName: name,
                            storefrontUrl: input.storefrontUrl?.trim() || null,
                        },
                    });
                    return existing.lightfunnelsId;
                }
                const row = await tx.integrationLightfunnels.create({
                    data: {
                        userId: owner,
                        storeName: name,
                        storefrontUrl: input.storefrontUrl?.trim() || null,
                    },
                });
                return row.id;
            }
            case integrations_models_1.IntegrationTypeGql.custom: {
                if (existing?.customId) {
                    await tx.integrationCustom.update({
                        where: { id: existing.customId },
                        data: {
                            platformName: name,
                            platformUrl: input.storefrontUrl?.trim() || null,
                        },
                    });
                    return existing.customId;
                }
                const row = await tx.integrationCustom.create({
                    data: {
                        userId: owner,
                        platformName: name,
                        platformUrl: input.storefrontUrl?.trim() || null,
                        document: {},
                    },
                });
                return row.id;
            }
            case integrations_models_1.IntegrationTypeGql.google_sheet: {
                const data = {
                    spreadsheetId: normalizeSpreadsheetId(input.spreadsheetId, this.google),
                    sheetName: input.sheetName?.trim() || null,
                };
                if (input.googleAccountId !== undefined) {
                    const wanted = input.googleAccountId.trim();
                    if (wanted) {
                        const resolved = await this.resolveOwnedGoogleAccount(tx, actorId, wanted);
                        if (!resolved) {
                            throw app_exception_1.AppException.validation('That Google account is not connected to your user. ' +
                                'Connect it again from the picker and retry.');
                        }
                        data.oauthAccountId = resolved;
                    }
                    else {
                        data.oauthAccountId = null;
                    }
                }
                if (existing?.googleSheetId) {
                    await tx.integrationGoogleSheet.update({
                        where: { id: existing.googleSheetId },
                        data,
                    });
                    return existing.googleSheetId;
                }
                if (!data.oauthAccountId) {
                    throw app_exception_1.AppException.validation('Link a Google account before saving this sheet connection.');
                }
                const row = await tx.integrationGoogleSheet.create({
                    data: { userId: owner, ...data, columnMapping: {} },
                });
                return row.id;
            }
        }
    }
    async resolveOwnedGoogleAccount(tx, actorId, id) {
        if (!/^\d+$/.test(id))
            return null;
        const row = await tx.googleOAuthAccount.findUnique({
            where: { id: BigInt(id) },
            select: { id: true, userId: true },
        });
        if (!row)
            return null;
        if (row.userId === actorId)
            return row.id;
        if (await this.authz.hasAny(actorId, ['integrations.viewAll']))
            return row.id;
        const ag = await this.agencyIds(actorId);
        if (ag?.some((i) => i === row.userId))
            return row.id;
        return null;
    }
    async writeDocument(tx, type, targetId, document) {
        if (!document)
            return;
        if (type === integrations_models_1.IntegrationTypeGql.custom) {
            await tx.integrationCustom.update({
                where: { id: targetId },
                data: { document: document },
            });
        }
        else if (type === integrations_models_1.IntegrationTypeGql.google_sheet) {
            await tx.integrationGoogleSheet.update({
                where: { id: targetId },
                data: { columnMapping: document },
            });
        }
    }
    targetColumn(type, id) {
        switch (type) {
            case integrations_models_1.IntegrationTypeGql.shopify:
                return { shopifyId: id };
            case integrations_models_1.IntegrationTypeGql.easy_order:
                return { easyOrderId: id };
            case integrations_models_1.IntegrationTypeGql.salla:
                return { sallaId: id };
            case integrations_models_1.IntegrationTypeGql.lightfunnels:
                return { lightfunnelsId: id };
            case integrations_models_1.IntegrationTypeGql.custom:
                return { customId: id };
            case integrations_models_1.IntegrationTypeGql.google_sheet:
                return { googleSheetId: id };
        }
    }
    async runWithRetry(fn) {
        for (let attempt = 1;; attempt++) {
            try {
                return await fn();
            }
            catch (e) {
                if (e?.code === 'P2034' && attempt < 3) {
                    await new Promise((r) => setTimeout(r, 50 * attempt));
                    continue;
                }
                throw e;
            }
        }
    }
    async replaceProducts(tx, integrationId, skuIds) {
        await tx.integrationProduct.deleteMany({ where: { integrationId } });
        if (skuIds.length === 0)
            return;
        for (let i = 0; i < skuIds.length; i += 500) {
            await tx.integrationProduct.createMany({
                data: skuIds.slice(i, i + 500).map((skuId) => ({ integrationId, skuId })),
                skipDuplicates: true,
            });
        }
    }
    async toggle(id, status, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        await this.assertOwner(row.userId, actorId);
        if (row.blockedAt)
            throw app_exception_1.AppException.validation('This integration is disabled. An administrator has to enable it first.');
        if (status && !row.verifiedAt) {
            throw app_exception_1.AppException.validation('Run Test Connection first — an unverified integration cannot go live.');
        }
        await this.db.integration.update({ where: { id }, data: { status } });
        if (status)
            await this.shield.clearDead(row.secretHash);
        else if (row.secretHash)
            await this.shield.markDead(row.secretHash, 'ignored', webhook_shield_1.WebhookShield.PAUSED_OR_ROTATED_TTL_SEC);
        await this.cache.bumpVersion(IntegrationsService_1.NS);
        this.activity.record({
            action: status ? 'integration.enabled' : 'integration.disabled',
            entityType: 'integration',
            entityId: id,
            entityLabel: row.label,
            summary: `${status ? 'Enabled' : 'Disabled'} integration "${row.label}"`,
            actorId,
        });
        const fresh = await this.db.integration.findFirstOrThrow({
            where: { id },
            include: this.rowInclude(),
        });
        return (await this.mapRows([fresh], await this.authz.hasAll(actorId, ['users.viewPii'])))[0];
    }
    async rotateSecret(id, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        await this.assertOwner(row.userId, actorId);
        if (row.blockedAt)
            throw app_exception_1.AppException.validation('This integration is disabled. An administrator has to enable it first.');
        const type = row.type;
        if (!PUSH_TYPES.has(type)) {
            throw app_exception_1.AppException.validation('This integration does not receive webhooks, so it has no URL to rotate.');
        }
        const secret = this.newSecret();
        await this.db.integration.update({
            where: { id },
            data: { secretHash: secret.hash, secretRotatedAt: new Date() },
        });
        if (row.secretHash)
            await this.shield.markDead(row.secretHash, 'rejected', webhook_shield_1.WebhookShield.PAUSED_OR_ROTATED_TTL_SEC);
        await this.cache.bumpVersion(IntegrationsService_1.NS);
        this.activity.record({
            action: 'integration.secret_rotated',
            entityType: 'integration',
            entityId: id,
            entityLabel: row.label,
            summary: `Rotated the webhook URL for "${row.label}" — the previous URL stopped working immediately`,
            actorId,
        });
        return {
            id,
            webhookUrl: `${this.webhookBase()}/${TYPE_TO_URL[type]}/${id}?t=${secret.token}`,
        };
    }
    async rotateSigningSecret(id, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        await this.assertOwner(row.userId, actorId);
        if (row.type !== integrations_models_1.IntegrationTypeGql.custom) {
            throw app_exception_1.AppException.validation('Request signing is only available for Custom Platform integrations.');
        }
        const signingSecret = (0, node_crypto_1.randomBytes)(32).toString('hex');
        await this.db.integration.update({
            where: { id },
            data: { signingSecretEnc: new Uint8Array((0, secret_box_1.seal)(signingSecret)) },
        });
        await this.cache.bumpVersion(IntegrationsService_1.NS);
        this.activity.record({
            action: 'integration.signing_secret_rotated',
            entityType: 'integration',
            entityId: id,
            entityLabel: row.label,
            summary: `Rotated the signing secret for "${row.label}" — signed requests are now required`,
            actorId,
        });
        return { id, signingSecret };
    }
};
exports.IntegrationsService = IntegrationsService;
exports.IntegrationsService = IntegrationsService = IntegrationsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        authz_service_1.AuthzService,
        config_1.ConfigService,
        google_oauth_service_1.GoogleOAuthService,
        webhook_shield_1.WebhookShield,
        merchant_scope_service_1.MerchantScopeService])
], IntegrationsService);
//# sourceMappingURL=integrations.service.js.map