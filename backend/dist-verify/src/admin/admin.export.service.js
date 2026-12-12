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
var AdminExportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminExportService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_util_1 = require("./admin.util");
const CONTENT_TYPES = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pdf: 'application/pdf',
    csv: 'text/csv; charset=utf-8',
    xml: 'application/xml; charset=utf-8',
    xls: 'application/vnd.ms-excel',
    json: 'application/json; charset=utf-8',
};
let AdminExportService = class AdminExportService {
    static { AdminExportService_1 = this; }
    cache;
    logger = new common_1.Logger(AdminExportService_1.name);
    static NS = 'export';
    static JOB_TTL_SEC = 1800;
    static LINK_TTL_SEC = 86_400;
    static CHUNK = 500;
    static MAX_ROWS = 100_000;
    dir = (0, node_path_1.join)(process.cwd(), 'storage', 'exports');
    serviceUrl = process.env.EXPORT_SERVICE_URL ?? 'http://localhost:4010';
    constructor(cache) {
        this.cache = cache;
    }
    key(id) {
        return `${AdminExportService_1.NS}:job:${id}`;
    }
    async put(state) {
        await this.cache.set(this.key(state.id), state, AdminExportService_1.JOB_TTL_SEC);
    }
    async start(opts, fetch) {
        const id = (0, node_crypto_1.randomUUID)();
        const stamp = new Date().toISOString().slice(0, 10);
        const state = {
            id,
            ownerId: String(opts.ownerId),
            status: 'queued',
            percent: 0,
            rowsDone: 0,
            rowsTotal: 0,
            filename: `${opts.kind}-${stamp}.xlsx`,
            windowLabel: (0, admin_util_1.describeWindow)((0, admin_util_1.resolveDateWindow)(opts.args.datePreset, opts.args.dateFrom, opts.args.dateTo)),
        };
        await this.put(state);
        void this.run(state, opts.columns, fetch, opts.extraSheet).catch((e) => {
            this.logger.error(`export ${id} crashed: ${e instanceof Error ? e.message : String(e)}`);
        });
        return this.toModel(state);
    }
    async run(state, columns, fetch, extraSheet) {
        try {
            state.status = 'running';
            await this.put(state);
            const all = [];
            const extra = [];
            let page = 1;
            let done = 0;
            for (;;) {
                const chunk = await fetch(page, AdminExportService_1.CHUNK);
                if (page === 1) {
                    state.rowsTotal = Math.min(chunk.total, AdminExportService_1.MAX_ROWS);
                    if (chunk.total > AdminExportService_1.MAX_ROWS) {
                        this.logger.warn(`export ${state.id}: ${chunk.total} rows capped to ${AdminExportService_1.MAX_ROWS}`);
                    }
                }
                all.push(...chunk.rows);
                if (chunk.extraRows)
                    extra.push(...chunk.extraRows);
                const consumed = chunk.consumed ?? chunk.rows.length;
                done += consumed;
                state.rowsDone = done;
                state.percent =
                    state.rowsTotal === 0
                        ? 99
                        : Math.min(99, Math.floor((done / state.rowsTotal) * 95));
                await this.put(state);
                if (consumed < AdminExportService_1.CHUNK ||
                    done >= state.rowsTotal ||
                    all.length >= AdminExportService_1.MAX_ROWS) {
                    break;
                }
                page += 1;
            }
            const buf = await this.encode(state.filename, columns, all, extraSheet ? { ...extraSheet, rows: extra } : undefined);
            await (0, promises_1.mkdir)(this.dir, { recursive: true });
            await (0, promises_1.writeFile)((0, node_path_1.join)(this.dir, `${state.id}.xlsx`), buf);
            state.status = 'ready';
            state.percent = 100;
            await this.put(state);
        }
        catch (e) {
            state.status = 'failed';
            state.error = 'The export could not be generated. Please try again.';
            await this.put(state);
            this.logger.error(`export ${state.id} failed: ${e instanceof Error ? e.stack : String(e)}`);
        }
    }
    async encode(filename, columns, rows, extraSheet) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 120_000);
        try {
            const res = await fetch(`${this.serviceUrl}/export`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    filename,
                    columns,
                    rows,
                    ...(extraSheet ? { extraSheets: [extraSheet] } : {}),
                }),
                signal: controller.signal,
            });
            if (!res.ok) {
                throw new Error(`exporter responded ${res.status}`);
            }
            return Buffer.from(await res.arrayBuffer());
        }
        finally {
            clearTimeout(timer);
        }
    }
    async encodePlain(columns, rows) {
        const res = await fetch(`${this.serviceUrl}/export-plain`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sheetName: 'Products', columns, rows }),
            signal: AbortSignal.timeout(120_000),
        });
        if (!res.ok)
            throw new Error(`exporter responded ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
    }
    async publishLink(buf, filename, ext) {
        const token = (0, node_crypto_1.randomUUID)();
        await (0, promises_1.mkdir)(this.dir, { recursive: true });
        await this.sweepLinks();
        await (0, promises_1.writeFile)((0, node_path_1.join)(this.dir, `link-${token}`), buf);
        await this.cache.set(`${AdminExportService_1.NS}:link:${token}`, { filename, ext }, AdminExportService_1.LINK_TTL_SEC);
        const base = process.env.PUBLIC_API_URL ??
            `http://localhost:${process.env.PORT ?? '4000'}`;
        return `${base.replace(/\/+$/, '')}/exports/link/${token}`;
    }
    async openLink(token) {
        const link = await this.cache.get(`${AdminExportService_1.NS}:link:${token}`);
        if (!link)
            throw app_exception_1.AppException.notFound('This link has expired.');
        return {
            buf: await (0, promises_1.readFile)((0, node_path_1.join)(this.dir, `link-${token}`)),
            filename: link.filename,
            contentType: CONTENT_TYPES[link.ext],
        };
    }
    async sweepLinks() {
        const cutoff = Date.now() - AdminExportService_1.LINK_TTL_SEC * 1000;
        for (const name of await (0, promises_1.readdir)(this.dir)) {
            if (!name.startsWith('link-'))
                continue;
            const path = (0, node_path_1.join)(this.dir, name);
            try {
                if ((await (0, promises_1.stat)(path)).mtimeMs < cutoff)
                    await (0, promises_1.unlink)(path);
            }
            catch (e) {
                this.logger.warn(`sweep ${name}: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
    }
    async get(id, viewerId) {
        const state = await this.cache.get(this.key(id));
        if (!state)
            throw app_exception_1.AppException.notFound('Export job not found or expired.');
        if (state.ownerId !== String(viewerId))
            throw app_exception_1.AppException.forbidden();
        return this.toModel(state);
    }
    async startCustom(opts, work) {
        const state = {
            id: (0, node_crypto_1.randomUUID)(),
            ownerId: String(opts.ownerId),
            status: 'queued',
            percent: 0,
            rowsDone: 0,
            rowsTotal: 0,
            filename: opts.filename,
            windowLabel: opts.windowLabel,
            ext: opts.ext,
        };
        await this.put(state);
        const run = async () => {
            try {
                state.status = 'running';
                await this.put(state);
                const buf = await work(async (done, total) => {
                    state.rowsDone = done;
                    state.rowsTotal = total;
                    state.percent =
                        total === 0 ? 50 : Math.min(95, Math.floor((done / total) * 95));
                    await this.put(state);
                });
                await (0, promises_1.mkdir)(this.dir, { recursive: true });
                await (0, promises_1.writeFile)((0, node_path_1.join)(this.dir, `${state.id}.${opts.ext}`), buf);
                state.status = 'ready';
                state.percent = 100;
                await this.put(state);
            }
            catch (e) {
                state.status = 'failed';
                state.error =
                    e instanceof app_exception_1.AppException
                        ? e.message
                        : 'The file could not be generated. Please try again.';
                await this.put(state);
                this.logger.error(`job ${state.id} failed: ${e instanceof Error ? e.stack : String(e)}`);
            }
        };
        void run();
        return this.toModel(state);
    }
    async take(id, viewerId) {
        const state = await this.cache.get(this.key(id));
        if (!state)
            throw app_exception_1.AppException.notFound('Export job not found or expired.');
        if (state.ownerId !== String(viewerId))
            throw app_exception_1.AppException.forbidden();
        if (state.status !== 'ready') {
            throw app_exception_1.AppException.validation('Export is not ready yet.');
        }
        const ext = state.ext ?? 'xlsx';
        const path = (0, node_path_1.join)(this.dir, `${id}.${ext}`);
        const buf = await (0, promises_1.readFile)(path);
        void (0, promises_1.unlink)(path).catch(() => undefined);
        return {
            buf,
            filename: state.filename,
            contentType: CONTENT_TYPES[ext],
        };
    }
    toModel(s) {
        return {
            id: s.id,
            status: s.status,
            percent: s.percent,
            rowsDone: s.rowsDone,
            rowsTotal: s.rowsTotal,
            filename: s.filename,
            downloadUrl: s.status === 'ready' ? `/admin/exports/${s.id}` : undefined,
            error: s.error,
            windowLabel: s.windowLabel,
        };
    }
};
exports.AdminExportService = AdminExportService;
exports.AdminExportService = AdminExportService = AdminExportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService])
], AdminExportService);
//# sourceMappingURL=admin.export.service.js.map