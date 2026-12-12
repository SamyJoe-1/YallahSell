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
var GoogleSheetPollerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.headerSignature = exports.GoogleSheetPollerService = void 0;
exports.unmappedColumns = unmappedColumns;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const google_oauth_service_1 = require("./google-oauth.service");
const intake_queue_service_1 = require("./intake-queue.service");
const integration_keys_1 = require("./integration-keys");
const google_sheets_writer_service_1 = require("./google-sheets-writer.service");
Object.defineProperty(exports, "headerSignature", { enumerable: true, get: function () { return google_sheets_writer_service_1.headerSignature; } });
let GoogleSheetPollerService = class GoogleSheetPollerService {
    static { GoogleSheetPollerService_1 = this; }
    db;
    cache;
    oauth;
    writer;
    queue;
    static logger = new common_1.Logger(GoogleSheetPollerService_1.name);
    static SCHEDULED_MINUTES = [2, 5, 8, 11, 14, 17, 20, 23];
    static TARGET_SECOND = 55;
    static RATE_LIMIT_BACKOFF_MS = 10 * 60_000;
    static WINDOW = 3_000;
    static MAX_FAILED_RECHECK = 200;
    static MAX_SKIP_SAMPLES = 25;
    static LAST_DATA_COL = 51;
    timer;
    backoffTimer;
    polling = false;
    constructor(db, cache, oauth, writer, queue) {
        this.db = db;
        this.cache = cache;
        this.oauth = oauth;
        this.writer = writer;
        this.queue = queue;
    }
    sheetId(raw) {
        const r = (raw ?? '').trim();
        if (!r)
            return null;
        return this.oauth.extractSpreadsheetId(r) ?? r;
    }
    onModuleInit() {
        if (!this.oauth.configured) {
            GoogleSheetPollerService_1.logger.log('Google OAuth not configured — Sheets poller idle.');
            return;
        }
        this.scheduleNextPoll();
        void this.poll('startup');
    }
    scheduleNextPoll() {
        const now = new Date();
        const nextTime = this.calculateNextPollTime(now);
        const delayMs = nextTime.getTime() - now.getTime();
        GoogleSheetPollerService_1.logger.log(`Google Sheets poller scheduled for ${nextTime.toISOString()} (in ${Math.round(delayMs / 1000)}s)`);
        this.timer = setTimeout(() => {
            void this.poll('scheduled');
            this.scheduleNextPoll();
        }, delayMs);
        this.timer.unref();
    }
    calculateNextPollTime(from) {
        const current = new Date(from);
        const hour = current.getHours();
        const minute = current.getMinutes();
        const second = current.getSeconds();
        let nextHour = hour;
        let nextMinute = GoogleSheetPollerService_1.SCHEDULED_MINUTES.find(m => m > hour);
        if (nextMinute === undefined) {
            nextMinute = GoogleSheetPollerService_1.SCHEDULED_MINUTES[0];
            current.setDate(current.getDate() + 1);
            current.setHours(nextMinute, 55, 0, 0);
        }
        else {
            current.setHours(nextMinute, 55, 0, 0);
        }
        return current;
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
        if (this.backoffTimer)
            clearTimeout(this.backoffTimer);
    }
    async poll(reason) {
        if (this.polling)
            return;
        this.polling = true;
        let rateLimited = false;
        try {
            const now = new Date();
            const rows = await this.db.integration.findMany({
                where: {
                    type: 'google_sheet',
                    status: true,
                    deletedAt: null,
                    verifiedAt: { not: null },
                    googleSheet: {
                        is: {
                            oauthAccountId: { not: null },
                            spreadsheetId: { not: null },
                            OR: [{ nextPollAt: null }, { nextPollAt: { lte: now } }],
                        },
                    },
                },
                select: this.rowSelect,
            });
            let enqueued = 0;
            for (const row of rows) {
                const s = row.googleSheet;
                if (!s?.oauthAccountId || !s.spreadsheetId)
                    continue;
                try {
                    const summary = await this.pollOne(row.id, s);
                    enqueued += summary.enqueued;
                    if (summary.reason === 'rate-limited')
                        rateLimited = true;
                }
                catch (e) {
                    GoogleSheetPollerService_1.logger.error(`sheet poll failed for integration ${row.id}: ${errText(e)}`);
                }
            }
            if (enqueued > 0) {
                GoogleSheetPollerService_1.logger.log(`queued ${enqueued} order(s) from Google Sheets (${reason}).`);
            }
        }
        finally {
            this.polling = false;
        }
        if (rateLimited && !this.backoffTimer) {
            this.backoffTimer = setTimeout(() => {
                this.backoffTimer = undefined;
                void this.poll('rate-limit-retry');
            }, GoogleSheetPollerService_1.RATE_LIMIT_BACKOFF_MS);
            this.backoffTimer.unref();
        }
    }
    async pollIntegration(integrationId, reason) {
        const row = await this.db.integration.findFirst({
            where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
            select: this.rowSelect,
        });
        if (!row) {
            return blankSummary('no-integration', 'That Google Sheet connection no longer exists.');
        }
        const s = row.googleSheet;
        if (!s?.oauthAccountId) {
            return blankSummary('no-account', 'Link a Google account to this connection first.');
        }
        if (!s.spreadsheetId) {
            return blankSummary('no-sheet', 'Add the spreadsheet link first.');
        }
        try {
            return await this.pollOne(integrationId, s);
        }
        catch (e) {
            GoogleSheetPollerService_1.logger.error(`manual fetch failed for integration ${integrationId} (${reason}): ${errText(e)}`);
            const summary = blankSummary('error', 'The sheet could not be read. Try again shortly.', s.lastRowImported);
            await this.persist(s.id, summary, s.lastRowImported, null);
            return summary;
        }
    }
    async pollOne(integrationId, cfg) {
        const cursorBefore = cfg.lastRowImported;
        const state = readSyncState(cfg.syncStateJson);
        const skipped = [];
        const noteSkip = (rowNo, why) => {
            if (skipped.length < GoogleSheetPollerService_1.MAX_SKIP_SAMPLES) {
                skipped.push({ row: rowNo, reason: why });
            }
        };
        const sid = this.sheetId(cfg.spreadsheetId);
        const tab = cfg.sheetName ?? null;
        const lastCol = (0, google_sheets_writer_service_1.columnLetter)(GoogleSheetPollerService_1.LAST_DATA_COL);
        const res = await this.writer.resolveWriter(cfg.oauthAccountId);
        if (!res.writer) {
            return this.critical(integrationId, cfg, state, 'no-writer', res.reason ??
                'No Google account can write the tracking columns to this sheet.', cursorBefore);
        }
        const writerMode = res.writer.mode;
        let readToken;
        let writeToken;
        try {
            readToken = await this.oauth.accessTokenFor(cfg.oauthAccountId);
            writeToken =
                writerMode === 'account' ? readToken : await res.writer.token();
        }
        catch (e) {
            return this.critical(integrationId, cfg, state, 'auth', 'The Google authorization for this sheet has expired. Reconnect the account.', cursorBefore, errText(e));
        }
        let meta;
        try {
            meta = await this.writer.getMeta(readToken, sid);
        }
        catch (e) {
            return this.fromHttp(integrationId, cfg, state, e, cursorBefore);
        }
        if (tab) {
            const hit = meta.tabs.some((t) => t.title.trim().toLowerCase() === tab.trim().toLowerCase());
            if (!hit) {
                const names = meta.tabs.map((t) => t.title).filter(Boolean);
                return this.critical(integrationId, cfg, state, 'tab-missing', `The tab "${tab}" is not in this spreadsheet anymore.` +
                    (names.length ? ` Tabs present: ${names.join(', ')}.` : ''), cursorBefore);
            }
        }
        let header;
        try {
            const rows = await this.writer.readValues(readToken, sid, rangeOf(tab, `A1:${lastCol}1`));
            header = (rows[0] ?? []).map(google_sheets_writer_service_1.cellText);
        }
        catch (e) {
            return this.fromHttp(integrationId, cfg, state, e, cursorBefore);
        }
        if (header.every((h) => h === '')) {
            return this.critical(integrationId, cfg, state, 'no-header', 'Row 1 of that tab is empty — it needs a header row naming each column.', cursorBefore);
        }
        const mapping = cfg.columnMapping;
        const missing = unmappedColumns(mapping, header);
        if (missing.length > 0) {
            return this.critical(integrationId, cfg, state, 'mapping-missing', `The sheet is missing column${missing.length === 1 ? '' : 's'} the ` +
                `mapping needs: ${missing.join(', ')}. Fix the header or the mapping, then re-test.`, cursorBefore);
        }
        let cols;
        try {
            cols = await this.writer.ensureColumns(writeToken, sid, tab, header);
        }
        catch (e) {
            if (e instanceof google_sheets_writer_service_1.SheetsHttpError &&
                (e.status === 429 || e.status >= 500)) {
                return this.rateLimited(integrationId, cfg, state, cursorBefore);
            }
            return this.critical(integrationId, cfg, state, 'no-write', `The tracking columns (fetch_status / fetch / fetch_logs) could not be written. Reconnect the linked Google account with edit access.`, cursorBefore, errText(e));
        }
        const firstNew = Math.max(cursorBefore + 1, 2);
        const windowEnd = firstNew + GoogleSheetPollerService_1.WINDOW;
        let windowRows;
        try {
            windowRows = await this.writer.readValues(readToken, sid, rangeOf(tab, `A${firstNew}:${lastCol}${windowEnd}`));
        }
        catch (e) {
            return this.fromHttp(integrationId, cfg, state, e, cursorBefore);
        }
        const lastRowSeen = Math.max(cursorBefore, firstNew - 1 + windowRows.length);
        const reclaimed = [];
        const stillFailed = [];
        const failedList = (state.failed ?? []).slice(0, GoogleSheetPollerService_1.MAX_FAILED_RECHECK);
        if (failedList.length > 0) {
            const ranges = failedList.map((f) => rangeOf(tab, `A${f.row}:${lastCol}${f.row}`));
            try {
                const got = await this.writer.batchGet(readToken, sid, ranges);
                failedList.forEach((f, i) => {
                    const cells = got[ranges[i]]?.[0] ?? [];
                    const statusCell = (0, google_sheets_writer_service_1.cellText)(cells[cols.status] ?? '');
                    if (statusCell === '') {
                        reclaimed.push({ row: f.row, cells });
                    }
                    else {
                        stillFailed.push(f);
                    }
                });
            }
            catch {
                stillFailed.push(...failedList);
            }
        }
        for (const f of (state.failed ?? []).slice(GoogleSheetPollerService_1.MAX_FAILED_RECHECK)) {
            stillFailed.push(f);
        }
        const { fields } = (0, integration_keys_1.invertMapping)(mapping);
        const refHeader = [...fields].find(([, k]) => k === 'Reference')?.[0] ?? null;
        const headerIdx = (name) => {
            if (!name)
                return -1;
            const want = name.trim().toLowerCase();
            return header.findIndex((h) => h.trim().toLowerCase() === want);
        };
        const refIdx = headerIdx(refHeader);
        const phoneHeader = [...fields].find(([, k]) => k === 'Phone')?.[0] ?? null;
        const phoneIdx = headerIdx(phoneHeader);
        const groups = [];
        let scanned = 0;
        const ingestRow = (rowNo, raw, opts) => {
            const rec = {};
            header.forEach((h, c) => {
                if (h)
                    rec[h] = (0, google_sheets_writer_service_1.cellText)(raw[c] ?? '');
            });
            if (Object.values(rec).every((v) => v === '')) {
                noteSkip(rowNo, 'blank row');
                return;
            }
            const statusCell = (0, google_sheets_writer_service_1.cellText)(raw[cols.status] ?? '');
            if (statusCell !== '' && opts.reclaimedRetry === undefined) {
                noteSkip(rowNo, `already ${statusCell}`);
                return;
            }
            scanned++;
            const ref = refIdx >= 0 ? (0, google_sheets_writer_service_1.cellText)(raw[refIdx] ?? '') : '';
            const phoneDigits = phoneIdx >= 0
                ? (0, google_sheets_writer_service_1.cellText)(raw[phoneIdx] ?? '').replace(/[^\d+]/g, '')
                : '';
            const key = ref || phoneDigits;
            const prev = groups[groups.length - 1];
            if (key &&
                prev &&
                opts.reclaimedRetry === undefined &&
                prev.retry === undefined &&
                prev.key === key) {
                prev.rows.push(rowNo);
                prev.lines.push(rec);
            }
            else {
                groups.push({
                    firstRow: rowNo,
                    rows: [rowNo],
                    key,
                    head: rec,
                    lines: [rec],
                    retry: opts.reclaimedRetry,
                });
            }
        };
        for (const r of reclaimed) {
            const f = failedList.find((x) => x.row === r.row);
            ingestRow(r.row, r.cells, { reclaimedRetry: (f?.tries ?? 0) + 1 });
        }
        for (let i = 0; i < windowRows.length; i++) {
            ingestRow(firstNew + i, windowRows[i] ?? [], {});
        }
        const { products } = (0, integration_keys_1.invertMapping)(mapping);
        const hasLineCols = products.size > 0;
        let enqueued = 0;
        let duplicates = 0;
        for (const g of groups) {
            const payload = { ...g.head };
            if (hasLineCols)
                payload.Products = g.lines;
            const body = JSON.stringify(payload);
            const digest = (0, node_crypto_1.createHash)('sha1').update(body).digest('hex').slice(0, 8);
            const retrySuffix = g.retry ? `:retry${g.retry}` : '';
            const eventId = `gsheet:${sid}:${tab ?? ''}:r${g.firstRow}:${digest}${retrySuffix}`;
            const outcome = await this.queue.enqueue({
                integrationId,
                source: 'google_sheet',
                eventId,
                rawPayload: body,
                headers: {
                    'x-gsheet-row': String(g.firstRow),
                    'x-gsheet-rows': JSON.stringify(g.rows),
                    'x-gsheet-sheet-id': String(cfg.id),
                },
            });
            if (outcome === 'queued')
                enqueued++;
            else
                duplicates++;
        }
        const wasTransientRevoke = state.revokedReason === 'rate-limited' || state.revokedReason === 'auth';
        let reVerified = false;
        if (wasTransientRevoke) {
            await this.db.integration
                .update({
                where: { id: integrationId },
                data: { verifiedAt: new Date(), status: true },
            })
                .catch(() => undefined);
            await this.cache.bumpVersion('int').catch(() => undefined);
            reVerified = true;
        }
        const summary = {
            ok: true,
            message: enqueued > 0
                ? `${enqueued} order${enqueued === 1 ? '' : 's'} queued from ${scanned} row${scanned === 1 ? '' : 's'}.`
                : scanned > 0
                    ? `Read ${scanned} row${scanned === 1 ? '' : 's'} — already queued, nothing new.`
                    : 'No new rows since the last sync.',
            reason: enqueued > 0 ? 'imported' : scanned > 0 ? 'duplicate' : 'no-new',
            scanned,
            enqueued,
            duplicates,
            skipped,
            cursorBefore,
            cursorAfter: lastRowSeen,
            at: new Date().toISOString(),
            reVerified: reVerified || undefined,
        };
        const nextState = {
            writerMode,
            cols: { status: cols.status, fetch: cols.fetch, logs: cols.logs },
            headerSig: cols.headerSig,
            failed: stillFailed.length ? stillFailed : undefined,
            revokedReason: undefined,
        };
        await this.persist(cfg.id, summary, lastRowSeen, nextState);
        return summary;
    }
    async stampOutcome(sheetRowId, entries) {
        if (entries.length === 0)
            return true;
        const row = await this.db.integrationGoogleSheet.findUnique({
            where: { id: sheetRowId },
            select: {
                id: true,
                oauthAccountId: true,
                spreadsheetId: true,
                sheetName: true,
                syncStateJson: true,
            },
        });
        if (!row?.spreadsheetId || !row.oauthAccountId)
            return true;
        const state = readSyncState(row.syncStateJson);
        const res = await this.writer.resolveWriter(row.oauthAccountId);
        if (!res.writer || !state.cols) {
            GoogleSheetPollerService_1.logger.warn(`stampOutcome: sheet ${sheetRowId} not ready (writer=${!!res.writer}, cols=${!!state.cols}) — deferred to next poll`);
            return false;
        }
        let token;
        try {
            token =
                res.writer.mode === 'account'
                    ? await this.oauth.accessTokenFor(row.oauthAccountId)
                    : await res.writer.token();
        }
        catch {
            return false;
        }
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const cols = {
            status: state.cols.status,
            fetch: state.cols.fetch,
            logs: state.cols.logs,
            created: false,
            headerSig: state.headerSig ?? '',
        };
        const writes = entries.flatMap((e) => e.rows.map((r) => ({
            row: r,
            status: e.outcome,
            fetch: now,
            logs: e.outcome === 'success'
                ? e.orderId
                    ? `ID: ${e.orderId}`
                    : ''
                : (e.log ?? 'Rejected.').slice(0, 200),
        })));
        try {
            await this.writer.writeCheckpoints(token, this.sheetId(row.spreadsheetId), row.sheetName ?? null, cols, writes);
        }
        catch (e) {
            GoogleSheetPollerService_1.logger.error(`stampOutcome: write failed for sheet ${sheetRowId}: ${errText(e)}`);
            return false;
        }
        const failed = new Map((state.failed ?? []).map((f) => [f.row, f]));
        for (const e of entries) {
            for (const r of e.rows) {
                if (e.outcome !== 'failed')
                    failed.delete(r);
                else if (!failed.has(r))
                    failed.set(r, { row: r, ref: e.ref, tries: 0 });
            }
        }
        const nextFailed = [...failed.values()];
        await this.db.integrationGoogleSheet
            .update({
            where: { id: sheetRowId },
            data: {
                syncStateJson: {
                    ...state,
                    failed: nextFailed.length ? nextFailed : undefined,
                },
            },
        })
            .catch(() => undefined);
        return true;
    }
    async refreshPayload(headers) {
        const h = (headers && typeof headers === 'object' ? headers : {});
        const sheetRowId = Number(h['x-gsheet-sheet-id']);
        let rows = [];
        try {
            const parsed = JSON.parse(String(h['x-gsheet-rows'] ?? '[]'));
            if (Array.isArray(parsed)) {
                rows = parsed.map(Number).filter((n) => Number.isInteger(n) && n > 1);
            }
        }
        catch {
        }
        if (!Number.isInteger(sheetRowId) || sheetRowId <= 0 || rows.length === 0) {
            return { ok: false, terminal: true, reason: 'Sheet row is unknown.' };
        }
        try {
            const cfg = await this.db.integrationGoogleSheet.findUnique({
                where: { id: sheetRowId },
                select: {
                    oauthAccountId: true,
                    spreadsheetId: true,
                    sheetName: true,
                    columnMapping: true,
                },
            });
            if (!cfg?.oauthAccountId || !cfg.spreadsheetId) {
                return { ok: false, terminal: false, reason: 'Sheet link is not ready.' };
            }
            const sid = this.sheetId(cfg.spreadsheetId);
            const tab = cfg.sheetName ?? null;
            const lastCol = (0, google_sheets_writer_service_1.columnLetter)(GoogleSheetPollerService_1.LAST_DATA_COL);
            const token = await this.oauth.accessTokenFor(cfg.oauthAccountId);
            const ranges = [
                rangeOf(tab, `A1:${lastCol}1`),
                ...rows.map((r) => rangeOf(tab, `A${r}:${lastCol}${r}`)),
            ];
            const got = await this.writer.batchGet(token, sid, ranges);
            const header = (got[ranges[0]]?.[0] ?? []).map(google_sheets_writer_service_1.cellText);
            const recs = rows.map((_, i) => {
                const raw = got[ranges[i + 1]]?.[0] ?? [];
                const rec = {};
                header.forEach((name, c) => {
                    if (name)
                        rec[name] = (0, google_sheets_writer_service_1.cellText)(raw[c] ?? '');
                });
                return rec;
            });
            const live = recs.filter((r) => Object.values(r).some((v) => v !== ''));
            if (live.length === 0) {
                return {
                    ok: false,
                    terminal: true,
                    reason: `Row ${rows.join(', ')} is empty now.`,
                };
            }
            const payload = { ...live[0] };
            if ((0, integration_keys_1.invertMapping)(cfg.columnMapping).products.size > 0) {
                payload.Products = live;
            }
            return { ok: true, body: JSON.stringify(payload) };
        }
        catch (e) {
            return {
                ok: false,
                terminal: false,
                reason: `Could not re-read the sheet row: ${errText(e)}`.slice(0, 300),
            };
        }
    }
    async clearFailedRows(integrationId) {
        const row = await this.db.integration.findFirst({
            where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
            select: this.rowSelect,
        });
        const s = row?.googleSheet;
        if (!s?.spreadsheetId || !s.oauthAccountId) {
            return {
                cleared: 0,
                message: 'That Google Sheet connection is not ready.',
            };
        }
        const state = readSyncState(s.syncStateJson);
        const failed = state.failed ?? [];
        if (failed.length === 0 || !state.cols) {
            return { cleared: 0, message: 'No failed rows to retry.' };
        }
        const resw = await this.writer.resolveWriter(s.oauthAccountId);
        if (!resw.writer) {
            return {
                cleared: 0,
                message: resw.reason ?? 'No account can write to this sheet.',
            };
        }
        let token;
        try {
            token =
                resw.writer.mode === 'account'
                    ? await this.oauth.accessTokenFor(s.oauthAccountId)
                    : await resw.writer.token();
        }
        catch {
            return { cleared: 0, message: 'Could not authenticate to the sheet.' };
        }
        const cols = {
            status: state.cols.status,
            fetch: state.cols.fetch,
            logs: state.cols.logs,
            created: false,
            headerSig: state.headerSig ?? '',
        };
        try {
            await this.writer.writeCheckpoints(token, this.sheetId(s.spreadsheetId), s.sheetName ?? null, cols, failed.map((f) => ({ row: f.row, status: '', logs: '' })));
        }
        catch (e) {
            return {
                cleared: 0,
                message: `Could not clear the rows: ${errText(e)}`,
            };
        }
        return {
            cleared: failed.length,
            message: `Cleared ${failed.length} failed row${failed.length === 1 ? '' : 's'}. They re-import on the next sync.`,
        };
    }
    static RESET_PROBE_ROWS = 5_000;
    static RESET_SAMPLE_CELLS = 4;
    async resetInfo(integrationId) {
        const row = await this.db.integration.findFirst({
            where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
            select: this.rowSelect,
        });
        const s = row?.googleSheet;
        const cursor = s?.lastRowImported ?? 0;
        const out = {
            cursor,
            sheetLastRow: null,
            lastRowCapped: false,
            sample: [],
            note: null,
        };
        if (!s?.oauthAccountId || !s.spreadsheetId) {
            out.note = 'No Google account or spreadsheet is linked yet.';
            return out;
        }
        try {
            const sid = this.sheetId(s.spreadsheetId);
            const tab = s.sheetName ?? null;
            const lastCol = (0, google_sheets_writer_service_1.columnLetter)(GoogleSheetPollerService_1.LAST_DATA_COL);
            const token = await this.oauth.accessTokenFor(s.oauthAccountId);
            const start = Math.max(cursor, 2);
            const end = start + GoogleSheetPollerService_1.RESET_PROBE_ROWS - 1;
            const ranges = [
                rangeOf(tab, `A1:${lastCol}1`),
                rangeOf(tab, `A${start}:${lastCol}${end}`),
            ];
            const got = await this.writer.batchGet(token, sid, ranges);
            const header = (got[ranges[0]]?.[0] ?? []).map(google_sheets_writer_service_1.cellText);
            const win = got[ranges[1]] ?? [];
            let n = win.length;
            while (n > 0 && win[n - 1].every((c) => (0, google_sheets_writer_service_1.cellText)(c) === ''))
                n--;
            if (n === 0) {
                out.note =
                    cursor >= 2
                        ? `The sheet has no data at or after row ${cursor}.`
                        : 'The sheet has no data rows yet.';
                return out;
            }
            out.sheetLastRow = start + n - 1;
            out.lastRowCapped = win.length >= GoogleSheetPollerService_1.RESET_PROBE_ROWS;
            if (cursor >= 2) {
                const own = new Set(Object.values(google_sheets_writer_service_1.CHECKPOINT_HEADERS).map((h) => h.toLowerCase()));
                for (let c = 0; c < header.length; c++) {
                    const h = header[c];
                    const v = (0, google_sheets_writer_service_1.cellText)(win[0]?.[c] ?? '');
                    if (!h || !v || own.has(h.toLowerCase()))
                        continue;
                    out.sample.push({ header: h, value: v.slice(0, 60) });
                    if (out.sample.length >= GoogleSheetPollerService_1.RESET_SAMPLE_CELLS) {
                        break;
                    }
                }
            }
        }
        catch (e) {
            GoogleSheetPollerService_1.logger.warn(`resetInfo: live sheet read failed for integration ${integrationId}: ${errText(e)}`);
            out.note = 'The live sheet could not be read right now.';
        }
        return out;
    }
    async resetCursor(integrationId, row, cleanup) {
        const found = await this.db.integration.findFirst({
            where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
            select: this.rowSelect,
        });
        const s = found?.googleSheet;
        if (!s) {
            return { ok: false, message: 'That Google Sheet connection no longer exists.', cursor: 0 };
        }
        if (this.polling) {
            return {
                ok: false,
                message: 'A sync is running right now. Try again in a minute.',
                cursor: s.lastRowImported,
            };
        }
        const target = cleanup ? 1 : row;
        if (cleanup) {
            if (!s.oauthAccountId || !s.spreadsheetId) {
                return {
                    ok: false,
                    message: 'Link a Google account and spreadsheet before cleaning it up.',
                    cursor: s.lastRowImported,
                };
            }
            const resw = await this.writer.resolveWriter(s.oauthAccountId);
            if (!resw.writer) {
                return {
                    ok: false,
                    message: resw.reason ?? 'No account can write to this sheet.',
                    cursor: s.lastRowImported,
                };
            }
            try {
                const token = await resw.writer.token();
                await this.writer.clearDataRows(token, this.sheetId(s.spreadsheetId), s.sheetName ?? null, (0, google_sheets_writer_service_1.columnLetter)(GoogleSheetPollerService_1.LAST_DATA_COL));
            }
            catch (e) {
                GoogleSheetPollerService_1.logger.error(`reset clean-up failed for integration ${integrationId}: ${errText(e)}`);
                return {
                    ok: false,
                    message: 'The sheet could not be cleaned up, so nothing was changed.',
                    cursor: s.lastRowImported,
                };
            }
        }
        const state = readSyncState(s.syncStateJson);
        await this.db.integrationGoogleSheet.update({
            where: { id: s.id },
            data: {
                lastRowImported: target,
                nextPollAt: null,
                ...(cleanup
                    ? {
                        syncStateJson: {
                            ...state,
                            failed: undefined,
                        },
                    }
                    : {}),
            },
        });
        GoogleSheetPollerService_1.logger.log(`integration ${integrationId}: cursor ${s.lastRowImported} → ${target}${cleanup ? ' (sheet cleaned up)' : ''}.`);
        return {
            ok: true,
            cursor: target,
            message: cleanup
                ? 'Sheet cleaned up. The next sync starts from the first row.'
                : target === s.lastRowImported
                    ? 'Already at that row — nothing changed.'
                    : `Reset to row ${target}. The next sync reads from row ${target + 1}.`,
        };
    }
    rowSelect = {
        id: true,
        googleSheet: {
            select: {
                id: true,
                oauthAccountId: true,
                spreadsheetId: true,
                sheetName: true,
                columnMapping: true,
                lastRowImported: true,
                syncStateJson: true,
            },
        },
    };
    async persist(gsheetRowId, summary, cursorAfter, state) {
        const trace = {
            lastSyncedAt: new Date(),
            lastFetchJson: summary,
            lastFetchAt: new Date(),
            nextPollAt: summary.reason === 'rate-limited'
                ? new Date(Date.now() + GoogleSheetPollerService_1.RATE_LIMIT_BACKOFF_MS)
                : null,
            ...(state
                ? { syncStateJson: state }
                : {}),
        };
        try {
            const { count } = await this.db.integrationGoogleSheet.updateMany({
                where: { id: gsheetRowId, lastRowImported: summary.cursorBefore },
                data: { ...trace, lastRowImported: Math.max(cursorAfter, 0) },
            });
            if (count === 0) {
                GoogleSheetPollerService_1.logger.warn(`gsheet ${gsheetRowId}: cursor changed during the poll (was ${summary.cursorBefore}) — keeping the new value.`);
                await this.db.integrationGoogleSheet.update({
                    where: { id: gsheetRowId },
                    data: trace,
                });
            }
        }
        catch (e) {
            GoogleSheetPollerService_1.logger.error(`could not persist fetch trace for gsheet ${gsheetRowId}: ${errText(e)}`);
        }
    }
    async critical(integrationId, cfg, state, reason, message, cursor, logExtra) {
        GoogleSheetPollerService_1.logger.error(`integration ${integrationId}: sheet UNVERIFIED (${reason}) — ${message}${logExtra ? ` [${logExtra}]` : ''}`);
        await this.db.integration
            .update({
            where: { id: integrationId },
            data: { verifiedAt: null, status: false },
        })
            .catch(() => undefined);
        await this.cache.bumpVersion('int').catch(() => undefined);
        const summary = {
            ok: false,
            message,
            reason,
            scanned: 0,
            enqueued: 0,
            duplicates: 0,
            skipped: [],
            cursorBefore: cursor,
            cursorAfter: cursor,
            at: new Date().toISOString(),
            revoked: true,
        };
        await this.persist(cfg.id, summary, cursor, {
            ...state,
            revokedReason: reason,
        });
        return summary;
    }
    async rateLimited(integrationId, cfg, state, cursor) {
        return this.critical(integrationId, cfg, state, 'rate-limited', 'Google rate-limited the request. The sync will retry automatically in 10 minutes.', cursor);
    }
    async fromHttp(integrationId, cfg, state, e, cursor) {
        if (e instanceof google_sheets_writer_service_1.SheetsHttpError) {
            if (e.status === 429 || e.status >= 500) {
                return this.rateLimited(integrationId, cfg, state, cursor);
            }
            if (e.status === 403) {
                return this.critical(integrationId, cfg, state, 'no-access', 'The linked Google account can no longer open this spreadsheet. Re-share it or reconnect the account.', cursor, e.message);
            }
            if (e.status === 404) {
                return this.critical(integrationId, cfg, state, 'not-found', 'No spreadsheet was found at the saved link.', cursor, e.message);
            }
            if (e.status === 400) {
                return this.critical(integrationId, cfg, state, 'bad-range', 'Google rejected the sheet range — check the tab name.', cursor, e.message);
            }
        }
        return this.critical(integrationId, cfg, state, 'error', 'The sheet could not be read. Re-test the connection.', cursor, errText(e));
    }
};
exports.GoogleSheetPollerService = GoogleSheetPollerService;
exports.GoogleSheetPollerService = GoogleSheetPollerService = GoogleSheetPollerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        google_oauth_service_1.GoogleOAuthService,
        google_sheets_writer_service_1.GoogleSheetsWriterService,
        intake_queue_service_1.IntakeQueueService])
], GoogleSheetPollerService);
function rangeOf(tab, a1) {
    if (!tab)
        return a1;
    return `'${tab.replace(/'/g, "''")}'!${a1}`;
}
function readSyncState(raw) {
    if (!raw || typeof raw !== 'object')
        return {};
    return raw;
}
function errText(e) {
    return e instanceof Error ? e.message : String(e);
}
function blankSummary(reason, message, cursor = 0) {
    return {
        ok: reason === 'empty' || reason === 'no-new',
        message,
        reason,
        scanned: 0,
        enqueued: 0,
        duplicates: 0,
        skipped: [],
        cursorBefore: cursor,
        cursorAfter: cursor,
        at: new Date().toISOString(),
    };
}
function unmappedColumns(mapping, headers) {
    if (!mapping || typeof mapping !== 'object')
        return [];
    const present = new Set(headers.map((h) => h.trim().toLowerCase()).filter(Boolean));
    const want = new Set();
    for (const [, val] of Object.entries(mapping)) {
        if (typeof val === 'string') {
            if (val.trim())
                want.add(val.trim());
        }
        else if (val && typeof val === 'object') {
            for (const sub of Object.values(val)) {
                if (typeof sub === 'string' && sub.trim())
                    want.add(sub.trim());
            }
        }
    }
    return [...want].filter((c) => !present.has(c.toLowerCase()));
}
//# sourceMappingURL=google-sheet-poller.service.js.map