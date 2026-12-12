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
var GoogleSheetsWriterService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SheetsHttpError = exports.GoogleSheetsWriterService = exports.CHECKPOINT_HEADERS = void 0;
exports.cellText = cellText;
exports.columnLetter = columnLetter;
exports.cellRange = cellRange;
exports.headerSignature = headerSignature;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const google_oauth_service_1 = require("./google-oauth.service");
const SHEETS_WRITE_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TIMEOUT_MS = 15_000;
const CHECKPOINT_CHUNK_ROWS = 500;
exports.CHECKPOINT_HEADERS = {
    status: 'fetch_status',
    fetch: 'fetch',
    logs: 'fetch_logs',
};
const ROW_COLOURS = {
    success: { red: 0.8, green: 0.93, blue: 0.8 },
    failed: { red: 0.96, green: 0.78, blue: 0.78 },
    retrying: { red: 1, green: 0.95, blue: 0.75 },
};
let GoogleSheetsWriterService = class GoogleSheetsWriterService {
    static { GoogleSheetsWriterService_1 = this; }
    oauth;
    static logger = new common_1.Logger(GoogleSheetsWriterService_1.name);
    constructor(oauth) {
        this.oauth = oauth;
    }
    async resolveWriter(oauthAccountId) {
        if (!oauthAccountId) {
            return {
                writer: null,
                reason: 'Link a Google account to this connection first.',
            };
        }
        const meta = await this.oauth.accountMeta(oauthAccountId);
        if (!meta) {
            return {
                writer: null,
                reason: 'The linked Google account no longer exists. Reconnect it.',
            };
        }
        if (!meta.canWrite) {
            return {
                writer: null,
                readOnlyAccount: true,
                reason: 'The linked Google account does not have write access. Reconnect it with edit permission.',
            };
        }
        return {
            writer: {
                mode: 'account',
                actor: meta.email,
                token: () => this.oauth.accessTokenFor(oauthAccountId),
            },
        };
    }
    async getMeta(token, spreadsheetId) {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title,gridProperties.columnCount)`;
        const data = (await this.getJson(token, url));
        return {
            title: data.properties?.title ?? '',
            tabs: (data.sheets ?? []).map((s) => ({
                title: s.properties?.title ?? '',
                sheetId: s.properties?.sheetId ?? 0,
                columnCount: s.properties?.gridProperties?.columnCount ?? 26,
            })),
        };
    }
    async readValues(token, spreadsheetId, range) {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?majorDimension=ROWS`;
        const data = (await this.getJson(token, url));
        return (Array.isArray(data.values) ? data.values : []).map((r) => (Array.isArray(r) ? r : []).map(cellText));
    }
    async batchGet(token, spreadsheetId, ranges) {
        if (ranges.length === 0)
            return {};
        const qs = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?majorDimension=ROWS&${qs}`;
        const data = (await this.getJson(token, url));
        const out = {};
        (data.valueRanges ?? []).forEach((vr, i) => {
            const key = ranges[i];
            out[key] = (Array.isArray(vr.values) ? vr.values : []).map((r) => (Array.isArray(r) ? r : []).map(cellText));
        });
        return out;
    }
    async ensureColumns(writerToken, spreadsheetId, sheetName, header) {
        const norm = header.map((h) => h.trim().toLowerCase());
        const find = (name) => norm.indexOf(name.toLowerCase());
        let status = find(exports.CHECKPOINT_HEADERS.status);
        let fetch = find(exports.CHECKPOINT_HEADERS.fetch);
        let logs = find(exports.CHECKPOINT_HEADERS.logs);
        const nextFree = () => {
            let i = Math.max(header.length, 1);
            const taken = new Set([status, fetch, logs].filter((n) => n >= 0));
            while (taken.has(i))
                i++;
            return i;
        };
        const appends = [];
        if (status < 0) {
            status = nextFree();
            appends.push({ col: status, value: exports.CHECKPOINT_HEADERS.status });
        }
        if (fetch < 0) {
            fetch = nextFree();
            appends.push({ col: fetch, value: exports.CHECKPOINT_HEADERS.fetch });
        }
        if (logs < 0) {
            logs = nextFree();
            appends.push({ col: logs, value: exports.CHECKPOINT_HEADERS.logs });
        }
        if (appends.length > 0) {
            await this.batchUpdate(writerToken, spreadsheetId, appends.map((a) => ({
                range: cellRange(sheetName, 1, a.col),
                values: [[a.value]],
            })));
        }
        return {
            status,
            fetch,
            logs,
            created: appends.length > 0,
            headerSig: headerSignature(header),
        };
    }
    async writeCheckpoints(writerToken, spreadsheetId, sheetName, cols, rows) {
        for (let i = 0; i < rows.length; i += CHECKPOINT_CHUNK_ROWS) {
            await this.writeCheckpointChunk(writerToken, spreadsheetId, sheetName, cols, rows.slice(i, i + CHECKPOINT_CHUNK_ROWS));
        }
    }
    async writeCheckpointChunk(writerToken, spreadsheetId, sheetName, cols, rows) {
        const data = [];
        for (const r of rows) {
            if (r.status !== undefined) {
                data.push({
                    range: cellRange(sheetName, r.row, cols.status),
                    values: [[r.status]],
                });
            }
            if (r.fetch !== undefined) {
                data.push({
                    range: cellRange(sheetName, r.row, cols.fetch),
                    values: [[r.fetch]],
                });
            }
            if (r.logs !== undefined) {
                data.push({
                    range: cellRange(sheetName, r.row, cols.logs),
                    values: [[r.logs]],
                });
            }
        }
        if (data.length === 0)
            return;
        await this.batchUpdate(writerToken, spreadsheetId, data);
        try {
            await this.colourRows(writerToken, spreadsheetId, sheetName, cols, rows);
        }
        catch (e) {
            GoogleSheetsWriterService_1.logger.warn(`row colouring failed for ${spreadsheetId}: ${e instanceof Error ? e.message : String(e)}`);
        }
    }
    async colourRows(token, spreadsheetId, sheetName, cols, rows) {
        const painted = rows.filter((r) => r.status !== undefined);
        if (painted.length === 0)
            return;
        const meta = await this.getMeta(token, spreadsheetId);
        const tab = sheetName
            ? meta.tabs.find((t) => t.title.trim().toLowerCase() === sheetName.trim().toLowerCase())
            : meta.tabs[0];
        if (!tab)
            return;
        const width = Math.max(cols.status, cols.fetch, cols.logs) + 1;
        const requests = painted.map((r) => ({
            repeatCell: {
                range: {
                    sheetId: tab.sheetId,
                    startRowIndex: r.row - 1,
                    endRowIndex: r.row,
                    startColumnIndex: 0,
                    endColumnIndex: width,
                },
                cell: {
                    userEnteredFormat: ROW_COLOURS[r.status]
                        ? { backgroundColor: ROW_COLOURS[r.status] }
                        : {},
                },
                fields: 'userEnteredFormat.backgroundColor',
            },
        }));
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`;
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ requests }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            throw new SheetsHttpError(res.status, body.slice(0, 300));
        }
    }
    async clearDataRows(token, spreadsheetId, sheetName, lastCol) {
        const range = sheetName
            ? `'${sheetName.replace(/'/g, "''")}'!A2:${lastCol}`
            : `A2:${lastCol}`;
        const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
        const headers = {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
        };
        const cleared = await fetch(`${base}/values/${encodeURIComponent(range)}:clear`, {
            method: 'POST',
            headers,
            body: '{}',
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!cleared.ok) {
            const body = await cleared.text().catch(() => '');
            throw new SheetsHttpError(cleared.status, body.slice(0, 300));
        }
        try {
            const meta = await this.getMeta(token, spreadsheetId);
            const tab = sheetName
                ? meta.tabs.find((t) => t.title.trim().toLowerCase() === sheetName.trim().toLowerCase())
                : meta.tabs[0];
            if (!tab)
                return;
            const res = await fetch(`${base}:batchUpdate`, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    requests: [
                        {
                            repeatCell: {
                                range: { sheetId: tab.sheetId, startRowIndex: 1 },
                                cell: { userEnteredFormat: {} },
                                fields: 'userEnteredFormat.backgroundColor',
                            },
                        },
                    ],
                }),
                signal: AbortSignal.timeout(TIMEOUT_MS),
            });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                throw new SheetsHttpError(res.status, body.slice(0, 300));
            }
        }
        catch (e) {
            GoogleSheetsWriterService_1.logger.warn(`clean-up colour reset failed for ${spreadsheetId}: ${e instanceof Error ? e.message : String(e)}`);
        }
    }
    async getJson(token, url) {
        const res = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            throw new SheetsHttpError(res.status, body.slice(0, 300));
        }
        return res.json();
    }
    async batchUpdate(token, spreadsheetId, data) {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`;
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ valueInputOption: 'RAW', data }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            throw new SheetsHttpError(res.status, body.slice(0, 300));
        }
    }
};
exports.GoogleSheetsWriterService = GoogleSheetsWriterService;
exports.GoogleSheetsWriterService = GoogleSheetsWriterService = GoogleSheetsWriterService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [google_oauth_service_1.GoogleOAuthService])
], GoogleSheetsWriterService);
class SheetsHttpError extends Error {
    status;
    body;
    constructor(status, body) {
        super(`Sheets API ${status}: ${body}`);
        this.status = status;
        this.body = body;
        this.name = 'SheetsHttpError';
    }
}
exports.SheetsHttpError = SheetsHttpError;
function cellText(v) {
    if (typeof v === 'string')
        return v.trim();
    if (typeof v === 'number' ||
        typeof v === 'boolean' ||
        typeof v === 'bigint') {
        return String(v);
    }
    return '';
}
function columnLetter(index) {
    let n = index;
    let s = '';
    do {
        s = String.fromCharCode(65 + (n % 26)) + s;
        n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
}
function cellRange(sheetName, row1Based, col0Based) {
    const a1 = `${columnLetter(col0Based)}${row1Based}`;
    if (!sheetName)
        return a1;
    return `'${sheetName.replace(/'/g, "''")}'!${a1}`;
}
function headerSignature(header) {
    return (0, node_crypto_1.createHash)('sha1')
        .update(header.map((h) => h.trim().toLowerCase()).join(''))
        .digest('hex')
        .slice(0, 12);
}
//# sourceMappingURL=google-sheets-writer.service.js.map