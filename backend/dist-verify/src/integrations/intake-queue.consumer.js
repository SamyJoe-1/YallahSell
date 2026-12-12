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
var IntakeQueueConsumer_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeQueueConsumer = void 0;
const common_1 = require("@nestjs/common");
const order_ingest_service_1 = require("../orders/order-ingest.service");
const intake_queue_service_1 = require("./intake-queue.service");
const google_sheet_poller_service_1 = require("./google-sheet-poller.service");
const auto_dispatch_service_1 = require("./auto-dispatch.service");
let IntakeQueueConsumer = class IntakeQueueConsumer {
    static { IntakeQueueConsumer_1 = this; }
    queue;
    ingest;
    sheetPoller;
    autoDispatch;
    static logger = new common_1.Logger(IntakeQueueConsumer_1.name);
    static TICK_MS = 60_000;
    static BATCH = 100;
    static DONE_WINDOW_MS = 60_000;
    static DONE_MAX_ATTEMPTS = 3;
    timer;
    draining = false;
    doneBuf = new Map();
    doneTimer;
    doneAttempts = 0;
    constructor(queue, ingest, sheetPoller, autoDispatch) {
        this.queue = queue;
        this.ingest = ingest;
        this.sheetPoller = sheetPoller;
        this.autoDispatch = autoDispatch;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.drain('interval'), IntakeQueueConsumer_1.TICK_MS);
        this.timer.unref();
        void this.drain('startup');
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
        if (this.doneTimer)
            clearTimeout(this.doneTimer);
        void this.flushDone();
    }
    kick() {
        void this.drain('kick');
    }
    async drain(reason) {
        if (this.draining)
            return;
        this.draining = true;
        const stamps = new Map();
        const sheetOrders = [];
        try {
            let total = 0;
            for (;;) {
                const jobs = await this.queue.claimDue(IntakeQueueConsumer_1.BATCH);
                if (jobs.length === 0)
                    break;
                for (const job of jobs)
                    await this.process(job, stamps, sheetOrders);
                total += jobs.length;
                if (jobs.length < IntakeQueueConsumer_1.BATCH)
                    break;
            }
            if (total > 0) {
                IntakeQueueConsumer_1.logger.log(`drained ${total} intake job(s) (${reason})`);
            }
        }
        catch (e) {
            IntakeQueueConsumer_1.logger.error(`drain failed (${reason}): ${e instanceof Error ? e.message : String(e)}`);
        }
        finally {
            this.draining = false;
        }
        for (const [sheetRowId, entries] of stamps) {
            await this.sheetPoller
                .stampOutcome(sheetRowId, entries)
                .catch((e) => IntakeQueueConsumer_1.logger.error(`sheet stamp flush failed for gsheet ${sheetRowId}: ${e instanceof Error ? e.message : String(e)}`));
        }
        if (sheetOrders.length > 0)
            void this.autoDispatch.run(sheetOrders);
    }
    async process(job, stamps, sheetOrders) {
        const isSheet = job.source === 'google_sheet';
        try {
            if (isSheet && (job.attempts > 0 || job.lastError)) {
                const fresh = await this.sheetPoller.refreshPayload(job.headersJson);
                if (!fresh.ok) {
                    if (fresh.terminal)
                        throw new order_ingest_service_1.IntakeTerminal(fresh.reason);
                    throw new Error(fresh.reason);
                }
                if (fresh.body !== job.rawPayload) {
                    await this.queue.updatePayload(job.id, fresh.body);
                    job.rawPayload = fresh.body;
                }
            }
            const { orderId } = await this.ingest.run(job);
            if (isSheet && orderId)
                sheetOrders.push(BigInt(orderId));
            this.collectStamp(job, this.doneBuf, 'success', undefined, orderId);
            this.armDoneFlush(IntakeQueueConsumer_1.DONE_WINDOW_MS);
        }
        catch (e) {
            const terminal = e instanceof order_ingest_service_1.IntakeTerminal &&
                (!isSheet || e.message.endsWith('is empty now.') || e.message === 'Sheet row is unknown.');
            const msg = e instanceof Error ? e.message : String(e);
            const r = await this.queue.markFailed(job, { terminal, error: msg });
            if (r.dead) {
                this.collectStamp(job, stamps, 'failed', msg);
            }
            else {
                this.collectStamp(job, stamps, 'retrying', `Attempt ${r.attempts}/${r.maxAttempts} failed, retrying in 1h: ${msg}`);
            }
        }
    }
    armDoneFlush(ms) {
        if (this.doneTimer || this.doneBuf.size === 0)
            return;
        this.doneTimer = setTimeout(() => void this.flushDone(), ms);
        this.doneTimer.unref();
    }
    async flushDone() {
        this.doneTimer = undefined;
        const batch = this.doneBuf;
        if (batch.size === 0)
            return;
        this.doneBuf = new Map();
        let anyFailed = false;
        for (const [sheetRowId, entries] of batch) {
            const ok = await this.sheetPoller
                .stampOutcome(sheetRowId, entries)
                .catch((e) => {
                IntakeQueueConsumer_1.logger.error(`done-stamp flush failed for gsheet ${sheetRowId}: ${e instanceof Error ? e.message : String(e)}`);
                return false;
            });
            if (ok)
                continue;
            anyFailed = true;
            this.doneBuf.set(sheetRowId, [
                ...entries,
                ...(this.doneBuf.get(sheetRowId) ?? []),
            ]);
        }
        if (!anyFailed) {
            this.doneAttempts = 0;
            this.armDoneFlush(IntakeQueueConsumer_1.DONE_WINDOW_MS);
            return;
        }
        this.doneAttempts++;
        if (this.doneAttempts >= IntakeQueueConsumer_1.DONE_MAX_ATTEMPTS) {
            IntakeQueueConsumer_1.logger.error(`giving up writing order IDs to sheet after ${this.doneAttempts} attempts (orders are unaffected)`);
            this.doneAttempts = 0;
            this.doneBuf = new Map();
            return;
        }
        this.armDoneFlush(IntakeQueueConsumer_1.DONE_WINDOW_MS * this.doneAttempts);
    }
    collectStamp(job, stamps, outcome, log, orderId) {
        if (job.source !== 'google_sheet')
            return;
        const h = job.headersJson;
        if (!h || typeof h !== 'object')
            return;
        const hdr = h;
        const idRaw = hdr['x-gsheet-sheet-id'];
        const sheetRowId = typeof idRaw === 'string' || typeof idRaw === 'number'
            ? Number(idRaw)
            : 0;
        if (!Number.isInteger(sheetRowId) || sheetRowId <= 0)
            return;
        let rows = [];
        const rowsRaw = hdr['x-gsheet-rows'];
        if (typeof rowsRaw === 'string') {
            try {
                const parsed = JSON.parse(rowsRaw);
                if (Array.isArray(parsed)) {
                    rows = parsed
                        .map((n) => Number(n))
                        .filter((n) => Number.isInteger(n) && n > 0);
                }
            }
            catch {
            }
        }
        if (rows.length === 0) {
            const oneRaw = hdr['x-gsheet-row'];
            const one = typeof oneRaw === 'string' || typeof oneRaw === 'number'
                ? Number(oneRaw)
                : 0;
            if (Number.isInteger(one) && one > 0)
                rows = [one];
        }
        if (rows.length === 0)
            return;
        const list = stamps.get(sheetRowId) ?? [];
        list.push({ rows, ref: null, outcome, log, orderId });
        stamps.set(sheetRowId, list);
    }
};
exports.IntakeQueueConsumer = IntakeQueueConsumer;
exports.IntakeQueueConsumer = IntakeQueueConsumer = IntakeQueueConsumer_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [intake_queue_service_1.IntakeQueueService,
        order_ingest_service_1.OrderIngestService,
        google_sheet_poller_service_1.GoogleSheetPollerService,
        auto_dispatch_service_1.AutoDispatchService])
], IntakeQueueConsumer);
//# sourceMappingURL=intake-queue.consumer.js.map