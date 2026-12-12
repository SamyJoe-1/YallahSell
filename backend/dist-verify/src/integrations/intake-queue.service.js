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
var IntakeQueueService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeQueueService = void 0;
const integration_block_service_1 = require("./integration-block.service");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const prisma_service_1 = require("../prisma/prisma.service");
const merchant_ref_1 = require("../common/merchant-ref");
const admin_util_1 = require("../admin/admin.util");
let IntakeQueueService = class IntakeQueueService {
    static { IntakeQueueService_1 = this; }
    db;
    cache;
    auth;
    block;
    static logger = new common_1.Logger(IntakeQueueService_1.name);
    static RETRY_INTERVAL_MS = 60 * 60 * 1000;
    static MAX_LOG_ENTRIES = 20;
    constructor(db, cache, auth, block) {
        this.db = db;
        this.cache = cache;
        this.auth = auth;
        this.block = block;
    }
    async enqueue(input) {
        try {
            await this.db.integrationIntakeJob.create({
                data: {
                    integrationId: input.integrationId,
                    source: input.source,
                    eventId: input.eventId.slice(0, 100),
                    rawPayload: input.rawPayload,
                    headersJson: input.headers ?? generated_1.Prisma.JsonNull,
                    status: 'pending',
                    attempts: 0,
                    nextAttemptAt: new Date(),
                },
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === 'P2002') {
                return 'duplicate';
            }
            throw e;
        }
        await this.db.integration
            .update({
            where: { id: input.integrationId },
            data: { ordersReceived: { increment: 1 }, lastReceivedAt: new Date() },
        })
            .catch((e) => IntakeQueueService_1.logger.warn(`counter bump failed for ${input.integrationId}: ${e instanceof Error ? e.message : String(e)}`));
        void this.cache.bumpVersion('int');
        return 'queued';
    }
    async claimDue(limit) {
        const due = await this.db.integrationIntakeJob.findMany({
            where: {
                status: { in: ['pending', 'retrying'] },
                nextAttemptAt: { lte: new Date() },
            },
            orderBy: { nextAttemptAt: 'asc' },
            take: limit,
            select: {
                id: true,
                integrationId: true,
                source: true,
                rawPayload: true,
                headersJson: true,
                attempts: true,
                maxAttempts: true,
                lastError: true,
                status: true,
            },
        });
        const claimed = [];
        for (const row of due) {
            const { count } = await this.db.integrationIntakeJob.updateMany({
                where: { id: row.id, status: row.status },
                data: { status: 'retrying' },
            });
            if (count === 1) {
                claimed.push({
                    id: row.id,
                    integrationId: row.integrationId,
                    source: row.source,
                    rawPayload: row.rawPayload,
                    headersJson: row.headersJson,
                    attempts: row.attempts,
                    maxAttempts: row.maxAttempts,
                    lastError: row.lastError,
                });
            }
        }
        return claimed;
    }
    async markFailed(job, opts) {
        const current = await this.db.integrationIntakeJob.findUnique({
            where: { id: job.id },
            select: { attempts: true, maxAttempts: true, errorLog: true },
        });
        if (!current)
            return { dead: false, attempts: 0, maxAttempts: 0 };
        const attempts = current.attempts + 1;
        const dead = opts.terminal || attempts >= current.maxAttempts;
        const log = Array.isArray(current.errorLog)
            ? current.errorLog
            : [];
        log.push({
            attempt: attempts,
            at: new Date().toISOString(),
            error: opts.error.slice(0, 500),
        });
        await this.db.integrationIntakeJob.update({
            where: { id: job.id },
            data: {
                status: dead ? 'dead' : 'retrying',
                attempts,
                lastError: opts.error.slice(0, 1000),
                errorLog: log.slice(-IntakeQueueService_1.MAX_LOG_ENTRIES),
                nextAttemptAt: dead
                    ? new Date()
                    : new Date(Date.now() + IntakeQueueService_1.RETRY_INTERVAL_MS),
            },
        });
        IntakeQueueService_1.logger[dead ? 'error' : 'warn'](`job ${job.id} ${dead ? 'DEAD' : `retry ${attempts}/${current.maxAttempts}`}: ${opts.error}`);
        void this.block.checkFailures(job.integrationId);
        return { dead, attempts, maxAttempts: current.maxAttempts };
    }
    async requeue(ids) {
        if (ids.length === 0)
            return 0;
        const { count } = await this.db.integrationIntakeJob.updateMany({
            where: { id: { in: ids }, status: { in: ['dead', 'retrying', 'done'] } },
            data: {
                status: 'pending',
                attempts: 0,
                nextAttemptAt: new Date(),
            },
        });
        return count;
    }
    async updatePayload(id, rawPayload) {
        await this.db.integrationIntakeJob.update({
            where: { id },
            data: { rawPayload },
        });
    }
    async remove(ids) {
        if (ids.length === 0)
            return 0;
        const { count } = await this.db.integrationIntakeJob.deleteMany({
            where: { id: { in: ids } },
        });
        return count;
    }
    async list(args) {
        const where = {};
        if (args.status)
            where.status = args.status;
        if (args.source)
            where.source = args.source;
        if (args.integrationId)
            where.integrationId = args.integrationId;
        if (args.userId && /^\d+$/.test(args.userId)) {
            where.integration = { userId: BigInt(args.userId) };
        }
        if (args.search) {
            const s = args.search.trim();
            where.OR = [
                { eventId: s },
                ...(/^\d+$/.test(s) ? [{ orderId: BigInt(s) }] : []),
            ];
        }
        const total = await this.db.integrationIntakeJob.count({ where });
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const [rows, grouped] = await Promise.all([
            this.db.integrationIntakeJob.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take,
                select: {
                    id: true,
                    integrationId: true,
                    source: true,
                    status: true,
                    eventId: true,
                    attempts: true,
                    maxAttempts: true,
                    nextAttemptAt: true,
                    lastError: true,
                    orderId: true,
                    createdAt: true,
                    updatedAt: true,
                    integration: { select: INTEGRATION_SOURCE_SELECT },
                },
            }),
            this.db.integrationIntakeJob.groupBy({
                by: ['status'],
                _count: { _all: true },
            }),
        ]);
        const tally = (s) => grouped.find((g) => g.status === s)?._count._all ?? 0;
        const ownerIds = [...new Set(rows.map((r) => r.integration.userId))];
        const owners = ownerIds.length
            ? await this.auth.user.findMany({
                where: { id: { in: ownerIds } },
                select: { id: true, username: true },
            })
            : [];
        const nameById = new Map(owners.map((u) => [u.id.toString(), u.username]));
        const pii = args.canViewPii ?? false;
        return {
            rows: rows.map((r) => this.toRow(r, (0, merchant_ref_1.merchantRef)(r.integration.userId, nameById.get(r.integration.userId.toString()), pii))),
            pageInfo: info,
            pendingCount: tally('pending'),
            retryingCount: tally('retrying'),
            deadCount: tally('dead'),
        };
    }
    async getOne(id) {
        const r = await this.db.integrationIntakeJob.findUnique({
            where: { id },
            include: { integration: { select: INTEGRATION_SOURCE_SELECT } },
        });
        if (!r)
            return null;
        let rawPayload = r.rawPayload;
        try {
            rawPayload = JSON.stringify(JSON.parse(r.rawPayload), null, 2);
        }
        catch {
        }
        const log = Array.isArray(r.errorLog)
            ? r.errorLog
            : [];
        const headers = r.headersJson && typeof r.headersJson === 'object'
            ? Object.entries(r.headersJson).map(([name, value]) => ({ name, value: String(value) }))
            : [];
        return {
            job: this.toRow(r),
            rawPayload,
            attemptLog: log.map((e) => ({
                attempt: Number(e.attempt ?? 0),
                at: String(e.at ?? ''),
                error: String(e.error ?? ''),
            })),
            headers,
        };
    }
    toRow(r, userName = null) {
        return {
            id: r.id.toString(),
            integrationId: r.integrationId,
            integrationLabel: r.integration?.label ?? null,
            userId: r.integration?.userId.toString() ?? null,
            userName,
            sourceUrl: r.integration ? sourceUrlOf(r.integration) : null,
            source: r.source,
            status: r.status,
            eventId: r.eventId,
            attempts: r.attempts,
            maxAttempts: r.maxAttempts,
            nextAttemptAt: r.nextAttemptAt.toISOString(),
            lastError: r.lastError,
            orderId: r.orderId?.toString() ?? null,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
        };
    }
};
exports.IntakeQueueService = IntakeQueueService;
exports.IntakeQueueService = IntakeQueueService = IntakeQueueService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        prisma_service_1.PrismaService,
        integration_block_service_1.IntegrationBlockService])
], IntakeQueueService);
const INTEGRATION_SOURCE_SELECT = {
    label: true,
    userId: true,
    shopify: { select: { storefrontUrl: true, shopDomain: true } },
    easyOrder: { select: { storefrontUrl: true, shopDomain: true } },
    salla: { select: { storefrontUrl: true } },
    lightfunnels: { select: { storefrontUrl: true } },
    custom: { select: { platformUrl: true } },
    googleSheet: { select: { spreadsheetId: true } },
};
function sourceUrlOf(i) {
    if (i.googleSheet?.spreadsheetId) {
        return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(i.googleSheet.spreadsheetId)}`;
    }
    const raw = i.shopify?.storefrontUrl ??
        i.easyOrder?.storefrontUrl ??
        i.salla?.storefrontUrl ??
        i.lightfunnels?.storefrontUrl ??
        i.custom?.platformUrl ??
        i.shopify?.shopDomain ??
        i.easyOrder?.shopDomain ??
        null;
    const v = raw?.trim();
    if (!v)
        return null;
    const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
    try {
        const u = new URL(url);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=intake-queue.service.js.map