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
var GoogleOAuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleOAuthService = void 0;
exports.scopeHasWrite = scopeHasWrite;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const google_auth_library_1 = require("google-auth-library");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const secret_box_1 = require("../common/crypto/secret-box");
const app_exception_1 = require("../common/errors/app.exception");
const WRITE_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const SCOPES = ['openid', 'email', WRITE_SCOPE];
const STATE_TTL_MS = 10 * 60 * 1000;
function scopeHasWrite(scopes) {
    if (!scopes)
        return false;
    return scopes
        .split(/\s+/)
        .some((s) => s === WRITE_SCOPE || s === 'https://www.googleapis.com/auth/drive');
}
let GoogleOAuthService = class GoogleOAuthService {
    static { GoogleOAuthService_1 = this; }
    config;
    db;
    cache;
    static logger = new common_1.Logger(GoogleOAuthService_1.name);
    static PROBE_ROWS = 50;
    constructor(config, db, cache) {
        this.config = config;
        this.db = db;
        this.cache = cache;
    }
    get configured() {
        return (!!this.config.get('google.clientId') &&
            !!this.config.get('google.clientSecret') &&
            !!this.config.get('google.sheetsCallbackUrl'));
    }
    client() {
        if (!this.configured) {
            throw app_exception_1.AppException.validation('Google Sheets integration is not configured on the server.');
        }
        return new google_auth_library_1.OAuth2Client(this.config.get('google.clientId'), this.config.get('google.clientSecret'), this.config.get('google.sheetsCallbackUrl'));
    }
    authorizeUrl(userId, returnTo) {
        const state = this.signState(userId, returnTo ?? null);
        return this.client().generateAuthUrl({
            access_type: 'offline',
            prompt: 'consent',
            scope: SCOPES,
            include_granted_scopes: true,
            state,
        });
    }
    async handleCallback(code, state) {
        const { userId, returnTo } = await this.verifyState(state);
        const client = this.client();
        let tokens;
        try {
            ({ tokens } = await client.getToken(code));
        }
        catch (e) {
            GoogleOAuthService_1.logger.warn(`token exchange failed: ${e instanceof Error ? e.message : String(e)}`);
            throw app_exception_1.AppException.validation('Google rejected the authorization.');
        }
        if (!tokens.refresh_token) {
            throw app_exception_1.AppException.validation('Google did not return a refresh token. Remove this app from your ' +
                'Google account permissions and connect again.');
        }
        const email = this.emailFromIdToken(tokens.id_token) ?? '';
        if (!email) {
            throw app_exception_1.AppException.validation('Could not read the Google account email from the grant.');
        }
        const sealed = new Uint8Array((0, secret_box_1.seal)(tokens.refresh_token));
        const row = await this.db.googleOAuthAccount.upsert({
            where: { userId_email: { userId, email } },
            create: {
                userId,
                email,
                refreshTokenEnc: sealed,
                scopes: tokens.scope ?? SCOPES.join(' '),
            },
            update: {
                refreshTokenEnc: sealed,
                scopes: tokens.scope ?? SCOPES.join(' '),
            },
            select: { id: true },
        });
        return { email, accountId: row.id.toString(), returnTo };
    }
    async listAccounts(userId) {
        const rows = await this.db.googleOAuthAccount.findMany({
            where: { userId },
            orderBy: [{ lastUsedAt: 'desc' }, { email: 'asc' }],
            select: { id: true, email: true, lastUsedAt: true, scopes: true },
        });
        return rows.map((r) => ({
            id: r.id.toString(),
            email: r.email,
            lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
            canWrite: scopeHasWrite(r.scopes),
        }));
    }
    async accountMeta(accountId) {
        const row = await this.db.googleOAuthAccount.findUnique({
            where: { id: accountId },
            select: { id: true, email: true, scopes: true },
        });
        if (!row)
            return null;
        return {
            id: row.id,
            email: row.email,
            scopes: row.scopes ?? '',
            canWrite: scopeHasWrite(row.scopes),
        };
    }
    async disconnect(userId, accountId) {
        const { count } = await this.db.googleOAuthAccount.deleteMany({
            where: { id: accountId, userId },
        });
        return count > 0;
    }
    async accessTokenFor(accountId) {
        const row = await this.db.googleOAuthAccount.findUnique({
            where: { id: accountId },
            select: { refreshTokenEnc: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That Google account is not connected.');
        const client = this.client();
        client.setCredentials({ refresh_token: (0, secret_box_1.open)(row.refreshTokenEnc) });
        let token;
        try {
            ({ token } = await client.getAccessToken());
        }
        catch (e) {
            throw app_exception_1.AppException.validation(`Google refused to refresh the token: ${e instanceof Error ? e.message : String(e)}`);
        }
        if (!token) {
            throw app_exception_1.AppException.validation('Google returned no access token.');
        }
        await this.db.googleOAuthAccount
            .update({ where: { id: accountId }, data: { lastUsedAt: new Date() } })
            .catch(() => undefined);
        return token;
    }
    async readSheetHeaders(accountId, spreadsheetId, sheetName) {
        const id = this.extractSpreadsheetId(spreadsheetId);
        if (!id) {
            throw app_exception_1.AppException.validation('That does not look like a Google Sheets link. Paste the full URL from your browser.');
        }
        const token = await this.accessTokenFor(accountId);
        const range = sheetName
            ? `${encodeURIComponent(sheetName)}!A1:Z${GoogleOAuthService_1.PROBE_ROWS}`
            : `A1:Z${GoogleOAuthService_1.PROBE_ROWS}`;
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}` +
            `/values/${range}?majorDimension=ROWS`;
        let res;
        try {
            res = await fetch(url, {
                headers: { Authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(15_000),
            });
        }
        catch {
            throw app_exception_1.AppException.validation('Could not reach Google Sheets. Try again in a moment.');
        }
        if (res.status === 403) {
            throw app_exception_1.AppException.validation('This Google account cannot open that spreadsheet. Share it with the ' +
                'account (at least Viewer), or pick the account that owns it.');
        }
        if (res.status === 404) {
            throw app_exception_1.AppException.validation('No spreadsheet found at that link. Check the URL.');
        }
        if (res.status === 400) {
            throw app_exception_1.AppException.validation(sheetName
                ? `The tab "${sheetName}" was not found in that spreadsheet. Check the tab name (it is case-sensitive).`
                : 'Google rejected the sheet range. Check the link.');
        }
        if (!res.ok) {
            throw app_exception_1.AppException.validation(`Google Sheets replied ${res.status}. Try again shortly.`);
        }
        const data = (await res.json().catch(() => null));
        const values = Array.isArray(data?.values) ? data.values : [];
        const cell = (v) => v == null || typeof v === 'object' ? '' : String(v).trim();
        const headers = (values[0] ?? []).map(cell);
        if (headers.every((h) => h === '')) {
            throw app_exception_1.AppException.validation('Row 1 of that tab is empty — it needs a header row naming each column.');
        }
        const dataRows = values
            .slice(1)
            .filter((r) => (r ?? []).some((c) => cell(c) !== '')).length;
        return { headers, dataRows };
    }
    extractSpreadsheetId(raw) {
        const s = (raw ?? '').trim();
        if (!s)
            return null;
        const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
        if (m)
            return m[1];
        if (/^[a-zA-Z0-9-_]{20,}$/.test(s))
            return s;
        return null;
    }
    stateKey() {
        const raw = process.env.SECRETS_KEY ?? '';
        const key = Buffer.from(raw, 'base64');
        if (key.length < 32) {
            throw app_exception_1.AppException.validation('Server signing key is not configured.');
        }
        return key;
    }
    signState(userId, returnTo) {
        const body = Buffer.from(JSON.stringify({
            u: userId.toString(),
            r: returnTo,
            n: (0, node_crypto_1.randomBytes)(9).toString('base64url'),
            x: Date.now() + STATE_TTL_MS,
        })).toString('base64url');
        const mac = (0, node_crypto_1.createHmac)('sha256', this.stateKey())
            .update(body)
            .digest('base64url');
        return `${body}.${mac}`;
    }
    async verifyState(state) {
        const [body, mac] = (state ?? '').split('.');
        if (!body || !mac)
            throw app_exception_1.AppException.validation('Malformed OAuth state.');
        const expected = (0, node_crypto_1.createHmac)('sha256', this.stateKey())
            .update(body)
            .digest('base64url');
        const a = Buffer.from(mac);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !(0, node_crypto_1.timingSafeEqual)(a, b)) {
            throw app_exception_1.AppException.validation('OAuth state failed verification.');
        }
        let parsed;
        try {
            parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        }
        catch {
            throw app_exception_1.AppException.validation('Unreadable OAuth state.');
        }
        if (!parsed.x || parsed.x < Date.now()) {
            throw app_exception_1.AppException.validation('This authorization link has expired.');
        }
        try {
            const first = await this.cache.setNx(`goauth:state:${parsed.n}`, '1', 900);
            if (!first)
                throw app_exception_1.AppException.validation('This link was already used.');
        }
        catch (e) {
            if (e instanceof app_exception_1.AppException)
                throw e;
        }
        return { userId: BigInt(parsed.u), returnTo: parsed.r ?? null };
    }
    emailFromIdToken(idToken) {
        if (!idToken)
            return null;
        try {
            const [, payload] = idToken.split('.');
            const json = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
            return json.email ?? null;
        }
        catch {
            return null;
        }
    }
};
exports.GoogleOAuthService = GoogleOAuthService;
exports.GoogleOAuthService = GoogleOAuthService = GoogleOAuthService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService,
        catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], GoogleOAuthService);
//# sourceMappingURL=google-oauth.service.js.map