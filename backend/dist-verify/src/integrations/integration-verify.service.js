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
var IntegrationVerifyService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegrationVerifyService = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const outbound_1 = require("../common/net/outbound");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const secret_box_1 = require("../common/crypto/secret-box");
const integration_listen_1 = require("./integration-listen");
const google_oauth_service_1 = require("./google-oauth.service");
const google_sheets_writer_service_1 = require("./google-sheets-writer.service");
const google_sheet_poller_service_1 = require("./google-sheet-poller.service");
const order_ingest_service_1 = require("../orders/order-ingest.service");
const orders_cache_1 = require("../orders/orders.cache");
let IntegrationVerifyService = class IntegrationVerifyService {
    static { IntegrationVerifyService_1 = this; }
    db;
    cache;
    activity;
    authz;
    google;
    writer;
    ingest;
    static logger = new common_1.Logger(IntegrationVerifyService_1.name);
    static NS = 'int';
    static TIMEOUT_MS = 8_000;
    static SHOPIFY_API_VERSION = '2024-10';
    constructor(db, cache, activity, authz, google, writer, ingest) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
        this.authz = authz;
        this.google = google;
        this.writer = writer;
        this.ingest = ingest;
    }
    async startListen(id) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null, verifyPending: true, blockedAt: null },
            include: { shopify: true },
        });
        if (!row?.shopify)
            throw app_exception_1.AppException.notFound('There is nothing waiting to be verified.');
        if (!row.shopify.apiSecretEnc) {
            throw app_exception_1.AppException.validation('Enter Shopify app secret first');
        }
        await this.cache.set((0, integration_listen_1.listenKey)(id), { until: Date.now() + integration_listen_1.LISTEN_SEC * 1000, error: null, verified: false }, integration_listen_1.LISTEN_KEEP_SEC);
        const state = await this.listenState(id);
        if (state.state !== 'waiting') {
            throw app_exception_1.AppException.validation('Verification is unavailable right now. Please try again shortly.');
        }
        return state;
    }
    async listenState(id) {
        const rec = await this.cache.get((0, integration_listen_1.listenKey)(id));
        const left = rec ? Math.max(0, Math.ceil((rec.until - Date.now()) / 1000)) : 0;
        return {
            state: rec?.verified ? 'verified' : left > 0 ? 'waiting' : 'expired',
            secondsLeft: left,
            error: rec?.error ?? undefined,
        };
    }
    async stopListen(id) {
        await this.cache.del((0, integration_listen_1.listenKey)(id));
    }
    async capture(id, token, hmac, shopDomain, raw) {
        const key = (0, integration_listen_1.listenKey)(id);
        const rec = await this.cache.get(key);
        if (!rec || rec.verified || rec.until <= Date.now())
            return false;
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null, verifyPending: true, blockedAt: null },
            include: { shopify: true },
        });
        if (!row?.shopify)
            return false;
        const error = await this.checkShopify(row, token, hmac, shopDomain, raw);
        if (!error) {
            const done = await this.db.integration.updateMany({
                where: { id, verifyPending: true, deletedAt: null, blockedAt: null, secretHash: row.secretHash },
                data: { verifyPending: false, verifiedAt: new Date(), status: true },
            });
            if (done.count === 0)
                return false;
            await this.cache.bumpVersion(IntegrationVerifyService_1.NS);
            await this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS).catch(() => undefined);
            this.activity.record({
                action: 'integration.verified',
                entityType: 'integration',
                entityId: id,
                entityLabel: row.label,
                summary: `Verified integration "${row.label ?? id}" against ${shopDomain}`,
                actorId: row.userId,
            });
        }
        await this.cache.set(key, { until: rec.until, error, verified: !error }, integration_listen_1.LISTEN_KEEP_SEC);
        return true;
    }
    async checkShopify(row, token, hmac, shopDomain, raw) {
        if (!token || (0, node_crypto_1.createHash)('sha256').update(token).digest('hex') !== row.secretHash)
            return 'token';
        if (!hmac)
            return 'unsigned';
        const sealed = row.shopify?.apiSecretEnc;
        if (!row.shopify || !sealed)
            return 'secret';
        const want = Buffer.from((0, node_crypto_1.createHmac)('sha256', (0, secret_box_1.open)(sealed)).update(raw).digest('base64'));
        const got = Buffer.from(hmac);
        if (want.length !== got.length || !(0, node_crypto_1.timingSafeEqual)(want, got))
            return 'secret';
        if (!shopDomain)
            return 'domain_missing';
        try {
            await this.claimDomainResolving('shopify', row.shopify.id, shopDomain, row.userId);
        }
        catch (e) {
            if (e.code === 'P2002')
                return 'domain_taken';
            throw e;
        }
        return null;
    }
    async test(id, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
            include: { shopify: true, easyOrder: true, googleSheet: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        if (row.userId !== actorId) {
            const operator = await this.authz.hasAny(actorId, [
                'integrations.viewAll',
            ]);
            if (!operator) {
                throw app_exception_1.AppException.notFound('That integration no longer exists.');
            }
        }
        switch (row.type) {
            case 'shopify':
                return this.testShopify(row, actorId);
            case 'easy_order':
            case 'custom':
            case 'salla':
            case 'lightfunnels':
                return this.awaitingFirstCall(row);
            case 'google_sheet':
                return this.testGoogleSheet(row);
            default:
                return {
                    ok: false,
                    message: 'Unknown integration type.',
                    activated: false,
                };
        }
    }
    async testShopify(row, actorId) {
        const shop = row.shopify;
        if (!shop) {
            return {
                ok: false,
                message: 'This integration has no store attached.',
                activated: false,
            };
        }
        if (!shop.adminTokenEnc)
            return this.awaitingFirstCall(row);
        const host = this.shopHost(shop.shopDomain ?? shop.storefrontUrl);
        if (!host) {
            return {
                ok: false,
                message: 'Add the store URL (e.g. https://acme.myshopify.com) so the store can be reached.',
                activated: false,
            };
        }
        let token;
        try {
            token = (0, secret_box_1.open)(shop.adminTokenEnc);
        }
        catch (e) {
            IntegrationVerifyService_1.logger.error(`Integration ${row.id}: stored Shopify token could not be decrypted`);
            return {
                ok: false,
                message: e instanceof secret_box_1.SecretBoxError
                    ? 'The stored access token could not be read. Re-enter it and save.'
                    : 'The stored access token could not be read.',
                activated: false,
            };
        }
        const url = `https://${host}/admin/api/${IntegrationVerifyService_1.SHOPIFY_API_VERSION}/shop.json`;
        let res;
        try {
            res = await (0, outbound_1.safeRequest)(url, {
                method: 'GET',
                headers: {
                    'X-Shopify-Access-Token': token,
                    Accept: 'application/json',
                },
                body: '',
                signal: AbortSignal.timeout(IntegrationVerifyService_1.TIMEOUT_MS),
                maxBytes: 262_144,
            });
        }
        catch {
            return {
                ok: false,
                message: `Could not reach ${host}. Check the store URL and try again.`,
                activated: false,
            };
        }
        if (res.status === 401 || res.status === 403) {
            return {
                ok: false,
                message: 'Shopify rejected the access token. Re-issue it and save again.',
                activated: false,
            };
        }
        if (res.status < 200 || res.status >= 300) {
            return {
                ok: false,
                message: `Shopify replied ${res.status}. Try again shortly.`,
                activated: false,
            };
        }
        const body = (() => {
            try {
                return JSON.parse(res.text);
            }
            catch {
                return null;
            }
        })();
        const domain = body?.shop?.myshopify_domain?.toLowerCase() ??
            body?.shop?.domain?.toLowerCase();
        if (!domain) {
            return {
                ok: false,
                message: 'Shopify answered, but did not identify the store.',
                activated: false,
            };
        }
        return this.claim(row, shop.id, 'integration_shopify', domain, actorId);
    }
    async claim(row, targetId, table, domain, actorId) {
        const model = table === 'integration_shopify'
            ? this.db.integrationShopify
            : this.db.integrationEasyOrder;
        try {
            await model.update({
                where: { id: targetId },
                data: { shopDomain: domain },
            });
        }
        catch (e) {
            if (e?.code === 'P2002') {
                return {
                    ok: false,
                    message: `${domain} is already connected to another account. Disconnect it there first.`,
                    activated: false,
                };
            }
            throw e;
        }
        const wasPending = !row.verifiedAt;
        await this.db.integration.update({
            where: { id: row.id },
            data: {
                verifiedAt: new Date(),
                ...(wasPending ? { status: true } : {}),
            },
        });
        await this.cache.bumpVersion(IntegrationVerifyService_1.NS);
        await this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS).catch(() => undefined);
        this.activity.record({
            action: 'integration.verified',
            entityType: 'integration',
            entityId: row.id,
            entityLabel: row.label,
            summary: `Verified integration "${row.label}" against ${domain}`,
            actorId,
        });
        return {
            ok: true,
            message: wasPending
                ? `Connected to ${domain}. This integration is now live.`
                : `Still connected to ${domain}.`,
            shopDomain: domain,
            activated: wasPending,
        };
    }
    awaitingFirstCall(row) {
        if (row.verifiedAt) {
            return {
                ok: true,
                message: 'Already receiving orders from this connection.',
                shopDomain: row.shopify?.shopDomain ?? row.easyOrder?.shopDomain ?? undefined,
                activated: false,
            };
        }
        return {
            ok: false,
            message: 'Nothing to call for this type — paste the webhook URL into the store and place a test order. ' +
                'This integration goes live the moment the first order arrives.',
            activated: false,
        };
    }
    async testGoogleSheet(row) {
        const gs = row.googleSheet;
        const checks = [];
        let capturedTitle;
        const pass = (id, label, detail) => {
            checks.push({ id, label, status: 'pass', detail, critical: true });
        };
        const fail = (id, label, detail, critical = true) => {
            checks.push({ id, label, status: 'fail', detail, critical });
        };
        const warn = (id, label, detail) => {
            checks.push({ id, label, status: 'warn', detail, critical: false });
        };
        const finish = async (writerMode) => {
            const verified = checks.every((c) => !c.critical || c.status === 'pass');
            await this.persistSheetVerdict(row.id, gs?.id, verified, !!row.verifiedAt, checks, writerMode, capturedTitle);
            const firstBad = checks.find((c) => c.status === 'fail');
            return {
                ok: verified,
                message: verified
                    ? 'Every check passed — this sheet is verified and the hourly sync is active.'
                    : (firstBad?.detail ?? 'Some checks did not pass — see the list.'),
                activated: false,
                headers: undefined,
                checks,
                verified,
                writerMode,
            };
        };
        if (!gs?.oauthAccountId) {
            fail('account', 'Google account linked', 'No Google account is linked. Connect one and test again.');
            return finish();
        }
        const meta = await this.google.accountMeta(gs.oauthAccountId);
        pass('account', 'Google account linked', `Linked to ${meta?.email ?? 'a Google account'}.`);
        let readToken;
        try {
            readToken = await this.google.accessTokenFor(gs.oauthAccountId);
            pass('credentials', 'Google credentials valid', 'The stored authorization still works.');
        }
        catch {
            fail('credentials', 'Google credentials valid', 'The Google authorization has expired. Reconnect the account.');
            return finish();
        }
        const sid = this.google.extractSpreadsheetId(gs.spreadsheetId ?? '');
        if (!sid) {
            fail('link', 'Spreadsheet link is valid', 'The saved value is not a Google Sheets link. Paste the full URL from your browser.');
            return finish();
        }
        pass('link', 'Spreadsheet link is valid', `Reading spreadsheet id ${sid.slice(0, 12)}…`);
        let sheetMeta;
        try {
            sheetMeta = await this.writer.getMeta(readToken, sid);
            if (sheetMeta.title)
                capturedTitle = sheetMeta.title;
            pass('open', 'Spreadsheet opens', `Opened "${sheetMeta.title || 'the spreadsheet'}".`);
        }
        catch (e) {
            fail('open', 'Spreadsheet opens', this.httpDetail(e, 'The spreadsheet could not be opened.'));
            return finish();
        }
        const tab = gs.sheetName ?? null;
        if (tab) {
            const hit = sheetMeta.tabs.some((t) => t.title.trim().toLowerCase() === tab.trim().toLowerCase());
            if (!hit) {
                const names = sheetMeta.tabs.map((t) => t.title).filter(Boolean);
                fail('tab', 'Tab name matches', `No tab called "${tab}".` +
                    (names.length ? ` Tabs present: ${names.join(', ')}.` : ''));
                return finish();
            }
            pass('tab', 'Tab name matches', `Tab "${tab}" found.`);
        }
        else {
            pass('tab', 'Tab name matches', 'Using the first tab.');
        }
        const lastCol = (0, google_sheets_writer_service_1.columnLetter)(51);
        let header;
        let sampleRows;
        try {
            const rows = await this.writer.readValues(readToken, sid, this.rangeOf(tab, `A1:${lastCol}25`));
            header = (rows[0] ?? []).map(google_sheets_writer_service_1.cellText);
            sampleRows = rows.slice(1);
            if (header.every((h) => h === '')) {
                fail('read', 'Read access', 'Row 1 of the tab is empty — it needs a header naming each column.');
                return finish();
            }
            pass('read', 'Read access', `Read ${header.filter(Boolean).length} columns and ${sampleRows.filter((r) => r.some((c) => c !== '')).length}+ data rows.`);
        }
        catch (e) {
            fail('read', 'Read access', this.httpDetail(e, 'The tab could not be read.'));
            return finish();
        }
        const wr = await this.writer.resolveWriter(gs.oauthAccountId);
        if (!wr.writer) {
            fail('write', 'Write access', wr.reason ?? 'No Google account can write to this sheet.');
            return finish();
        }
        let writeToken;
        try {
            writeToken =
                wr.writer.mode === 'account' ? readToken : await wr.writer.token();
        }
        catch {
            fail('write', 'Write access', 'The platform service account could not authenticate. Contact support.');
            return finish();
        }
        let cols;
        try {
            cols = await this.writer.ensureColumns(writeToken, sid, tab, header);
        }
        catch {
            fail('write', 'Write access', 'Could not write to the sheet. Reconnect the linked Google account with edit access.');
            return finish();
        }
        pass('write', 'Write access', wr.writer.mode === 'account'
            ? `Writing as ${wr.writer.actor} (the linked account).`
            : `Writing as the platform service account (${wr.writer.actor}). The sheet is shared with it.`);
        if (cols.created) {
            warn('columns', 'Tracking columns', 'Added fetch_status / fetch / fetch_logs to the header row.');
        }
        else {
            pass('columns', 'Tracking columns', 'fetch_status / fetch / fetch_logs are present.');
        }
        const missing = (0, google_sheet_poller_service_1.unmappedColumns)(gs.columnMapping, header);
        if (missing.length > 0) {
            fail('mapping', 'Mapped columns present', `The mapping points at column${missing.length === 1 ? '' : 's'} not in row 1: ${missing.join(', ')}. Fix the header or the mapping.`);
            return finish(wr.writer.mode);
        }
        pass('mapping', 'Mapped columns present', 'Every mapped column exists in row 1.');
        const groups = this.sampleGroups(header, sampleRows, gs.columnMapping, 5);
        if (groups.length === 0) {
            warn('validation', 'Sample row validation', 'No data rows to validate yet — add an order and re-test, or hit Fetch.');
            return finish(wr.writer.mode);
        }
        const failures = [];
        for (const g of groups) {
            try {
                await this.ingest.run({
                    id: 0n,
                    integrationId: row.id,
                    source: 'google_sheet',
                    rawPayload: JSON.stringify(g.payload),
                    headersJson: {},
                }, { dryRun: true });
            }
            catch (e) {
                failures.push(`row ${g.firstRow}: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
        if (failures.length === 0) {
            pass('validation', 'Sample row validation', `${groups.length} sample order${groups.length === 1 ? '' : 's'} validated cleanly.`);
        }
        else {
            warn('validation', 'Sample row validation', `${failures.length} of ${groups.length} sample rows would be rejected — ${failures[0]}${failures.length > 1 ? ` (+${failures.length - 1} more)` : ''}. The sheet is still verified; fix the data and those rows import on the next sync.`);
        }
        return finish(wr.writer.mode);
    }
    async persistSheetVerdict(integrationId, gsheetRowId, verified, wasVerified, checks, writerMode, spreadsheetTitle) {
        await this.db.integration
            .update({
            where: { id: integrationId },
            data: verified
                ? { verifiedAt: new Date(), ...(wasVerified ? {} : { status: true }) }
                : { verifiedAt: null, status: false },
        })
            .catch(() => undefined);
        await this.cache
            .bumpVersion(IntegrationVerifyService_1.NS)
            .catch(() => undefined);
        await this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS).catch(() => undefined);
        if (gsheetRowId) {
            await this.db.integrationGoogleSheet
                .update({
                where: { id: gsheetRowId },
                data: {
                    verifyJson: {
                        at: new Date().toISOString(),
                        verified,
                        writerMode: writerMode ?? null,
                        checks,
                    },
                    ...(spreadsheetTitle ? { spreadsheetTitle } : {}),
                    ...(verified ? { nextPollAt: null } : {}),
                },
            })
                .catch(() => undefined);
        }
    }
    rangeOf(tab, a1) {
        if (!tab)
            return a1;
        return `'${tab.replace(/'/g, "''")}'!${a1}`;
    }
    httpDetail(e, fallback) {
        if (e instanceof google_sheets_writer_service_1.SheetsHttpError) {
            if (e.status === 403)
                return 'The linked Google account cannot open that spreadsheet. Share it with the account, or pick the account that owns it.';
            if (e.status === 404)
                return 'No spreadsheet was found at that link.';
            if (e.status === 429 || e.status >= 500)
                return 'Google is rate-limiting or unavailable right now — try again in a few minutes.';
            if (e.status === 400)
                return 'Google rejected the request — check the tab name.';
        }
        if (e instanceof app_exception_1.AppException)
            return e.message;
        return fallback;
    }
    sampleGroups(header, rows, mapping, limit) {
        const refCol = mapping && typeof mapping === 'object'
            ? mapping.Reference
            : undefined;
        const refIdx = typeof refCol === 'string' ? header.indexOf(refCol) : -1;
        const groups = [];
        for (let i = 0; i < rows.length && groups.length <= limit; i++) {
            const raw = rows[i] ?? [];
            const rec = {};
            header.forEach((h, c) => {
                if (h)
                    rec[h] = (0, google_sheets_writer_service_1.cellText)(raw[c] ?? '');
            });
            if (Object.values(rec).every((v) => v === ''))
                continue;
            const ref = refIdx >= 0 ? (0, google_sheets_writer_service_1.cellText)(raw[refIdx] ?? '') : '';
            const prev = groups[groups.length - 1];
            if (ref && prev && prev.ref === ref) {
                prev.lines.push(rec);
            }
            else {
                groups.push({ firstRow: i + 2, head: rec, lines: [rec], ref });
            }
        }
        return groups.slice(0, limit).map((g) => ({
            firstRow: g.firstRow,
            payload: { ...g.head, Products: g.lines },
        }));
    }
    async claimFromWebhook(integrationId, domain, sallaMerchantId = null) {
        try {
            const row = await this.db.integration.findFirst({
                where: { id: integrationId, deletedAt: null },
                include: { shopify: true, easyOrder: true, salla: true },
            });
            if (!row || row.verifiedAt || row.blockedAt)
                return;
            if (row.salla && sallaMerchantId) {
                await this.db.integrationSalla.update({
                    where: { id: row.salla.id },
                    data: { merchantId: BigInt(sallaMerchantId) },
                });
            }
            if (domain) {
                const clean = domain.trim().toLowerCase();
                if (row.shopify) {
                    await this.claimDomainResolving('shopify', row.shopify.id, clean, row.userId);
                }
                else if (row.easyOrder) {
                    await this.claimDomainResolving('easyOrder', row.easyOrder.id, clean, row.userId);
                }
            }
            await this.db.integration.update({
                where: { id: integrationId },
                data: { verifiedAt: new Date(), status: true },
            });
            await this.cache.bumpVersion(IntegrationVerifyService_1.NS);
            await this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS).catch(() => undefined);
            IntegrationVerifyService_1.logger.log(`Integration ${integrationId} verified by first inbound call${domain ? ` from ${domain}` : ''}`);
        }
        catch (e) {
            if (e?.code === 'P2002') {
                IntegrationVerifyService_1.logger.warn(`Integration ${integrationId}: inbound domain ${domain} is already claimed — left pending.`);
                return;
            }
            IntegrationVerifyService_1.logger.error(`Integration ${integrationId}: passive verification failed — ${e?.message}`);
        }
    }
    async claimDomainResolving(kind, targetId, domain, ownerId) {
        const model = kind === 'shopify' ? this.db.integrationShopify : this.db.integrationEasyOrder;
        try {
            await model.update({ where: { id: targetId }, data: { shopDomain: domain } });
            return;
        }
        catch (e) {
            if (e?.code !== 'P2002')
                throw e;
        }
        const holder = await model.findFirst({
            where: { shopDomain: domain, NOT: { id: targetId } },
            select: { id: true },
        });
        if (!holder)
            throw Object.assign(new Error('domain clash'), { code: 'P2002' });
        const link = await this.db.integration.findFirst({
            where: kind === 'shopify' ? { shopifyId: holder.id } : { easyOrderId: holder.id },
            select: { userId: true, deletedAt: true },
        });
        if (!link || link.deletedAt) {
            await model.update({ where: { id: holder.id }, data: { shopDomain: null } });
            await model.update({ where: { id: targetId }, data: { shopDomain: domain } });
            return;
        }
        if (ownerId != null && link.userId != null && link.userId === ownerId) {
            IntegrationVerifyService_1.logger.warn(`Domain ${domain} already held by another connection of the same owner — verifying without claiming it.`);
            return;
        }
        throw Object.assign(new Error('domain clash'), { code: 'P2002' });
    }
    shopHost(raw) {
        if (!raw)
            return null;
        const value = raw.trim();
        if (!value)
            return null;
        try {
            const url = new URL(value.includes('://') ? value : `https://${value}`);
            const h = url.hostname.toLowerCase();
            return /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(h) ? h : null;
        }
        catch {
            return null;
        }
    }
};
exports.IntegrationVerifyService = IntegrationVerifyService;
exports.IntegrationVerifyService = IntegrationVerifyService = IntegrationVerifyService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        authz_service_1.AuthzService,
        google_oauth_service_1.GoogleOAuthService,
        google_sheets_writer_service_1.GoogleSheetsWriterService,
        order_ingest_service_1.OrderIngestService])
], IntegrationVerifyService);
//# sourceMappingURL=integration-verify.service.js.map