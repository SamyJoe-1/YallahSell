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
var ApiAccessBulkOrdersService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiAccessBulkOrdersService = exports.BULK_FIND_MAX = exports.BULK_IMPORT_MAX = void 0;
exports.normaliseOrderType = normaliseOrderType;
exports.parseOrder = parseOrder;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const public_urls_1 = require("../common/public-urls");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_import_constants_1 = require("../orders/order-import.constants");
const order_import_service_1 = require("../orders/order-import.service");
const order_sheet_service_1 = require("../orders/order-sheet.service");
exports.BULK_IMPORT_MAX = 15;
exports.BULK_FIND_MAX = 50;
const MAX_LINES = 50;
const MAX_EXTRA_KEYS = 20;
const RESERVED_EXTRA = new Set(['source', 'store_url', 'external_ref', 'utm_source']);
const LOCK_TTL_SEC = 60;
const ORDER_TYPES = ['drop_shipping', 'call_center', 'logistic', 'full_operation'];
const fail = (status, code, message) => ({
    ok: false,
    status,
    code,
    message,
});
function normaliseOrderType(v) {
    if (v === undefined || v === null || v === '')
        return undefined;
    if (typeof v !== 'string')
        return null;
    const s = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const canon = s === 'dropshipping' ? 'drop_shipping' : s;
    return ORDER_TYPES.includes(canon) ? canon : null;
}
const scalar = (v) => {
    if (typeof v === 'string')
        return v.trim() === '' ? null : v.trim();
    if (typeof v === 'number' && Number.isFinite(v))
        return String(v);
    return null;
};
function parseOrder(raw) {
    const client = { name: '', phone: '' };
    const bad = (reason, message, products = '') => ({
        ok: false,
        reason,
        message,
        client,
        products,
    });
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return bad('invalid_order', 'Each order must be a JSON object.');
    }
    const o = raw;
    client.name = scalar(o.name) ?? '';
    client.phone = scalar(o.phone) ?? '';
    const lines = Array.isArray(o.products) ? o.products : null;
    const products = lines
        ? lines
            .map((l) => scalar(l?.sku))
            .filter((s) => !!s)
            .join(', ')
        : '';
    for (const key of ['name', 'phone', 'city', 'address', 'amount']) {
        if (scalar(o[key]) === null)
            return bad('missing_field', (0, order_import_constants_1.skipMessage)('missing_field', key), products);
    }
    if (!lines || lines.length === 0) {
        return bad('missing_field', (0, order_import_constants_1.skipMessage)('missing_field', 'products'), products);
    }
    if (lines.length > MAX_LINES) {
        return bad('invalid_order', `An order can have at most ${MAX_LINES} product lines.`, products);
    }
    const parsedLines = [];
    for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        const sku = scalar(l?.sku);
        const quantity = scalar(l?.quantity);
        if (sku === null)
            return bad('missing_field', (0, order_import_constants_1.skipMessage)('missing_field', `products[${i}].sku`), products);
        if (quantity === null) {
            return bad('missing_field', (0, order_import_constants_1.skipMessage)('missing_field', `products[${i}].quantity`), products);
        }
        parsedLines.push({ sku, quantity });
    }
    const extra = {};
    const ignoredExtra = [];
    if (o.extra !== undefined && o.extra !== null) {
        if (typeof o.extra !== 'object' || Array.isArray(o.extra)) {
            ignoredExtra.push('extra');
        }
        else {
            for (const [k, v] of Object.entries(o.extra)) {
                const val = scalar(v);
                const okKey = /^[A-Za-z0-9_. :-]{1,60}$/.test(k) && !RESERVED_EXTRA.has(k);
                if (!okKey || val === null || Object.keys(extra).length >= MAX_EXTRA_KEYS) {
                    ignoredExtra.push(k.slice(0, 60));
                    continue;
                }
                extra[k] = val.slice(0, 500);
            }
        }
    }
    const clip = (v, n) => scalar(v)?.slice(0, n) ?? null;
    return {
        ok: true,
        order: {
            reference: clip(o.reference, 190),
            name: scalar(o.name),
            phone: scalar(o.phone),
            city: scalar(o.city),
            address: scalar(o.address),
            amount: scalar(o.amount),
            area: clip(o.area, 120),
            nationalAddress: clip(o.national_address, 190),
            note: clip(o.note, 1000),
            store: clip(o.store, 190),
            lines: parsedLines,
            extra,
            ignoredExtra,
        },
    };
}
const REPORT_DIR = (0, node_path_1.join)(process.cwd(), 'storage', 'uploads', 'reports');
const REPORT_TTL_DAYS = 7;
let ApiAccessBulkOrdersService = ApiAccessBulkOrdersService_1 = class ApiAccessBulkOrdersService {
    db;
    cache;
    importer;
    sheets;
    logger = new common_1.Logger(ApiAccessBulkOrdersService_1.name);
    constructor(db, cache, importer, sheets) {
        this.db = db;
        this.cache = cache;
        this.importer = importer;
        this.sheets = sheets;
    }
    async resolveScope(merchantId, body) {
        const code = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
        if (!/^[A-Z]{2}$/.test(code)) {
            return fail(400, 'VALIDATION_ERROR', 'country must be a 2-letter country code.');
        }
        const requested = normaliseOrderType(body.order_type);
        if (requested === null) {
            return fail(400, 'VALIDATION_ERROR', 'order_type must be one of: drop_shipping, call_center, logistic, full_operation.');
        }
        let profileId = null;
        if (body.fee_profile_id !== undefined && body.fee_profile_id !== null && body.fee_profile_id !== '') {
            const n = Number(body.fee_profile_id);
            if (!Number.isInteger(n) || n < 1 || n > 2_000_000_000) {
                return fail(400, 'VALIDATION_ERROR', 'fee_profile_id must be a positive integer.');
            }
            profileId = n;
        }
        const country = await this.db.country.findFirst({
            where: { code, active: true, deletedAt: null },
            select: { id: true },
        });
        if (!country)
            return fail(422, 'COUNTRY_NOT_AVAILABLE', 'That country is not available.');
        let type = requested ?? 'drop_shipping';
        let feeProfileId = null;
        let dropProfileId = null;
        if (profileId !== null) {
            const p = await this.db.profileFee.findFirst({
                where: { id: profileId, agencyId: null },
                select: { id: true, countryId: true, operation: true, public: true },
            });
            if (!p)
                return fail(422, 'FEE_PROFILE_NOT_FOUND', 'That fee profile does not exist.');
            if (p.countryId !== country.id) {
                return fail(422, 'FEE_PROFILE_COUNTRY_MISMATCH', 'That fee profile belongs to a different country.');
            }
            const profileType = p.operation === 'dropshipping' ? 'drop_shipping' : p.operation;
            if (requested !== undefined && requested !== profileType) {
                return fail(422, 'FEE_PROFILE_TYPE_MISMATCH', 'That fee profile is for a different order type.');
            }
            type = profileType;
            if (type === 'drop_shipping') {
                dropProfileId = p.public ? null : p.id;
            }
            else {
                feeProfileId = p.id;
            }
        }
        else if (type !== 'drop_shipping') {
            const pub = await this.db.profileFee.findFirst({
                where: { countryId: country.id, operation: type, public: true },
                select: { id: true },
            });
            if (!pub) {
                return fail(422, 'FEE_PROFILE_NOT_FOUND', 'No public fee profile exists for this country and order type. Send fee_profile_id, or choose another order_type.');
            }
            feeProfileId = pub.id;
        }
        return {
            ok: true,
            data: {
                country: code,
                scope: { type, countryId: country.id, merchantId, feeProfileId, dropProfileId },
            },
        };
    }
    async importOrders(merchantId, body) {
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
            return fail(400, 'VALIDATION_ERROR', 'Body must be a JSON object.');
        }
        const b = body;
        if (!Array.isArray(b.orders) || b.orders.length < 1 || b.orders.length > exports.BULK_IMPORT_MAX) {
            return fail(400, 'VALIDATION_ERROR', `orders must be a list of 1 to ${exports.BULK_IMPORT_MAX} orders.`);
        }
        const scoped = await this.resolveScope(merchantId, b);
        if (!scoped.ok)
            return scoped;
        const { scope, country } = scoped.data;
        const lockKey = `apiacc:bulkimport:${merchantId}`;
        if (!(await this.cache.setNx(lockKey, '1', LOCK_TTL_SEC))) {
            return fail(409, 'IMPORT_IN_PROGRESS', 'Another bulk import is still running. Wait for it to finish, then retry.');
        }
        try {
            return await this.runImport(merchantId, b.orders, scope, country);
        }
        finally {
            await this.cache.del(lockKey).catch(() => undefined);
        }
    }
    async runImport(merchantId, rawOrders, scope, country) {
        const results = new Array(rawOrders.length);
        const parsed = new Map();
        const put = (i, r) => {
            results[i] = { order: i + 1, warnings: [], ...r };
        };
        const seenRef = new Map();
        rawOrders.forEach((raw, i) => {
            const r = parseOrder(raw);
            if (!r.ok) {
                put(i, {
                    reference: null,
                    status: 'skipped',
                    orderId: null,
                    reason: r.reason,
                    message: r.message,
                    client: r.client,
                    products: r.products,
                });
                return;
            }
            const ref = r.order.reference;
            if (ref) {
                const earlier = seenRef.get(ref.toLowerCase());
                if (earlier !== undefined) {
                    put(i, {
                        reference: ref,
                        status: 'skipped',
                        orderId: null,
                        reason: 'duplicate_reference',
                        message: `This reference was already sent earlier in this request (order ${earlier + 1}).`,
                        client: { name: r.order.name, phone: r.order.phone },
                        products: r.order.lines.map((l) => l.sku).join(', '),
                    });
                    return;
                }
                seenRef.set(ref.toLowerCase(), i);
            }
            parsed.set(i, r.order);
        });
        const refs = [...parsed.values()].map((o) => o.reference).filter((r) => !!r);
        if (refs.length) {
            const existing = await this.db.order.findMany({
                where: { merchantId, deletedAt: null, reference: { in: refs } },
                select: { id: true, reference: true },
            });
            const byRef = new Map(existing.map((e) => [e.reference ?? '', e.id.toString()]));
            for (const [i, o] of [...parsed]) {
                const hit = o.reference ? byRef.get(o.reference) : undefined;
                if (!hit)
                    continue;
                put(i, {
                    reference: o.reference,
                    status: 'skipped',
                    orderId: hit,
                    reason: 'duplicate_reference',
                    message: `An order with this reference already exists (order ${hit}) — nothing was imported.`,
                    client: { name: o.name, phone: o.phone },
                    products: o.lines.map((l) => l.sku).join(', '),
                });
                parsed.delete(i);
            }
        }
        const groups = [...parsed].map(([i, o]) => ({
            key: `o:${i}`,
            rows: o.lines.map((l) => ({
                row: i + 1,
                product: l.sku,
                name: o.name,
                mobile: o.phone,
                address: o.address,
                quantity: l.quantity,
                codAmount: o.amount,
                reference: o.reference,
                city: o.city,
                area: o.area,
                nationalAddress: o.nationalAddress,
                note: o.note,
            })),
        }));
        if (groups.length) {
            let chunk;
            try {
                chunk = await this.importer.importChunk(scope, groups, [], merchantId);
            }
            catch (e) {
                if (e instanceof app_exception_1.AppException)
                    return fail(422, 'SCOPE_INVALID', e.message);
                this.logger.error(`bulk import failed for merchant ${merchantId}: ${e.message}`);
                throw e;
            }
            const created = [];
            for (const out of chunk.outcomes) {
                const i = Number(out.groupKey.slice(2));
                const o = parsed.get(i);
                if (out.ok && out.orderId) {
                    created.push({ i, orderId: out.orderId });
                    put(i, {
                        reference: o.reference,
                        status: 'imported',
                        orderId: out.orderId,
                        reason: null,
                        message: null,
                        client: { name: out.clientName, phone: out.phone },
                        products: out.products,
                    });
                }
                else {
                    put(i, {
                        reference: o.reference,
                        status: 'skipped',
                        orderId: null,
                        reason: out.reason,
                        message: (out.message ?? '').replace('in this file (row', 'in this request (order'),
                        client: { name: out.clientName, phone: out.phone },
                        products: out.products,
                    });
                }
            }
            await this.saveExtras(merchantId, created, parsed, results);
        }
        const imported = results.filter((r) => r.status === 'imported').length;
        return {
            ok: true,
            data: {
                summary: { received: results.length, imported, skipped: results.length - imported },
                scope: { country, orderType: scope.type, feeProfileId: scope.feeProfileId ?? scope.dropProfileId ?? null },
                results,
                report: await this.buildReport(results),
            },
        };
    }
    async saveExtras(merchantId, created, parsed, results) {
        if (created.length === 0)
            return;
        for (const { i } of created) {
            const ign = parsed.get(i).ignoredExtra;
            if (ign.length)
                results[i].warnings.push(`extra ignored: ${ign.join(', ')}`);
        }
        try {
            await this.db.$transaction(created.map(({ i, orderId }) => {
                const o = parsed.get(i);
                const json = {
                    ...o.extra,
                    source: 'api',
                    ...(o.store ? { store_url: o.store } : {}),
                    ...(o.reference ? { external_ref: o.reference } : {}),
                };
                return this.db.order.updateMany({
                    where: { id: BigInt(orderId), merchantId },
                    data: { extraJson: json },
                });
            }));
        }
        catch (e) {
            this.logger.warn(`bulk import: extra_json not saved for merchant ${merchantId}: ${e.message}`);
            for (const { i } of created)
                results[i].warnings.push('extra_not_saved');
        }
    }
    async sweepReports() {
        try {
            const cutoff = Date.now() - REPORT_TTL_DAYS * 86_400_000;
            for (const f of await (0, promises_1.readdir)(REPORT_DIR)) {
                const full = (0, node_path_1.join)(REPORT_DIR, f);
                if ((await (0, promises_1.stat)(full)).mtimeMs < cutoff)
                    await (0, promises_1.unlink)(full);
            }
        }
        catch (e) {
            this.logger.warn(`report sweep failed: ${e.message}`);
        }
    }
    async buildReport(results) {
        const rows = results.map((r) => ({
            row: r.order,
            status: r.status,
            orderId: r.orderId ?? '',
            clientName: r.client.name.slice(0, 120),
            phone: r.client.phone.slice(0, 40),
            products: r.products.slice(0, 300),
            reason: r.reason ?? '',
            detail: (r.message ?? '').slice(0, 500),
        }));
        try {
            const built = await this.sheets.report(rows);
            await (0, promises_1.mkdir)(REPORT_DIR, { recursive: true });
            const name = `${(0, node_crypto_1.randomUUID)()}.xlsx`;
            await (0, promises_1.writeFile)((0, node_path_1.join)(REPORT_DIR, name), built.buf);
            void this.sweepReports();
            return {
                filename: built.filename,
                contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                url: (0, public_urls_1.absoluteMediaUrl)(`/uploads/reports/${name}`) ?? `/uploads/reports/${name}`,
                expiresAt: new Date(Date.now() + REPORT_TTL_DAYS * 86_400_000).toISOString(),
            };
        }
        catch (e) {
            this.logger.warn(`bulk import report not built: ${e.message}`);
            return null;
        }
    }
    async findOrders(merchantId, body) {
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
            return fail(400, 'VALIDATION_ERROR', 'Body must be a JSON object.');
        }
        const b = body;
        const by = b.by;
        if (by !== 'reference' && by !== 'order_id') {
            return fail(400, 'VALIDATION_ERROR', 'by must be "reference" or "order_id".');
        }
        if (!Array.isArray(b.values) || b.values.length < 1 || b.values.length > exports.BULK_FIND_MAX) {
            return fail(400, 'VALIDATION_ERROR', `values must be a list of 1 to ${exports.BULK_FIND_MAX} items.`);
        }
        const values = [...new Set(b.values.map((v) => scalar(v)))];
        if (values.some((v) => v === null || v.length > 190 || (by === 'order_id' && !/^\d{1,18}$/.test(v)))) {
            return fail(400, 'VALIDATION_ERROR', by === 'order_id' ? 'Every order id must be digits only.' : 'Every reference must be a non-empty text of at most 190 characters.');
        }
        const wanted = values;
        const rows = await this.db.order.findMany({
            where: {
                merchantId,
                deletedAt: null,
                ...(by === 'order_id' ? { id: { in: wanted.map((v) => BigInt(v)) } } : { reference: { in: wanted } }),
            },
            orderBy: { id: 'asc' },
            select: {
                id: true,
                reference: true,
                type: true,
                status: true,
                payment: true,
                agentId: true,
                countryId: true,
                currencyCode: true,
                clientName: true,
                clientPhone: true,
                clientPhoneCode: true,
                finalTotal: true,
                grandTotal: true,
                createdAt: true,
                updatedAt: true,
                items: {
                    orderBy: { id: 'asc' },
                    select: { kind: true, qty: true, sku: { select: { skuList: { select: { code: true } } } } },
                },
            },
        });
        const exact = by === 'reference' ? rows.filter((r) => r.reference !== null && wanted.includes(r.reference)) : rows;
        const countryIds = [...new Set(exact.map((r) => r.countryId))];
        const countries = countryIds.length
            ? await this.db.country.findMany({ where: { id: { in: countryIds } }, select: { id: true, code: true } })
            : [];
        const codeById = new Map(countries.map((c) => [c.id, c.code]));
        const agentIds = [...new Set(exact.map((r) => r.agentId).filter((a) => a != null))];
        const agentRows = agentIds.length
            ? await this.db.users.findMany({
                where: { id: { in: agentIds } },
                select: { id: true, first_name: true, last_name: true, username: true },
            })
            : [];
        const agentById = new Map(agentRows.map((u) => [u.id.toString(), `${u.first_name} ${u.last_name}`.trim() || u.username]));
        const money = (v) => (v == null ? null : Number(String(v)).toFixed(2));
        const found = exact.map((r) => ({
            id: r.id.toString(),
            reference: r.reference,
            agent: r.agentId != null ? (agentById.get(r.agentId.toString()) ?? null) : null,
            type: r.type,
            status: r.status,
            payment: r.payment,
            country: codeById.get(r.countryId) ?? null,
            currency: r.currencyCode,
            client: { name: r.clientName, phone: `${r.clientPhoneCode ?? ''}${r.clientPhone}` },
            total: money(r.finalTotal ?? r.grandTotal),
            items: r.items.map((i) => ({ sku: i.sku?.skuList?.code ?? null, kind: i.kind, quantity: i.qty })),
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
        }));
        const hit = new Set(found.map((f) => (by === 'order_id' ? f.id : (f.reference ?? ''))));
        const notFound = wanted.filter((v) => !hit.has(v));
        return {
            ok: true,
            data: {
                by,
                summary: { requested: wanted.length, found: found.length, notFound: notFound.length },
                found,
                notFound,
            },
        };
    }
};
exports.ApiAccessBulkOrdersService = ApiAccessBulkOrdersService;
exports.ApiAccessBulkOrdersService = ApiAccessBulkOrdersService = ApiAccessBulkOrdersService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        order_import_service_1.OrderImportService,
        order_sheet_service_1.OrderSheetService])
], ApiAccessBulkOrdersService);
//# sourceMappingURL=api-access.bulk-orders.service.js.map