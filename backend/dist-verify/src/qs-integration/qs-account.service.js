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
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsAccountService = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../common/errors/app.exception");
const secret_box_1 = require("../common/crypto/secret-box");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const qs_client_1 = require("./qs-client");
const truthy = (v) => v === true || Number(v) === 1;
const COLS = `id, country_code, label, priority, enabled, base_url, account_number,
  access_token_enc, timeout_ms, last_test_at, last_test_ok, last_test_message`;
let QsAccountService = class QsAccountService {
    db;
    constructor(db) {
        this.db = db;
    }
    toAccount(r) {
        return {
            id: Number(r.id),
            countryCode: r.country_code,
            label: r.label,
            priority: Number(r.priority),
            enabled: truthy(r.enabled),
            baseUrl: r.base_url,
            accountNumber: r.account_number,
            hasAccessToken: !!r.access_token_enc && r.access_token_enc.length > 0,
            timeoutMs: Number(r.timeout_ms),
            lastTestAt: r.last_test_at,
            lastTestOk: r.last_test_ok === null ? null : truthy(r.last_test_ok),
            lastTestMessage: r.last_test_message,
        };
    }
    async list() {
        const rows = await this.db.$queryRawUnsafe(`SELECT ${COLS} FROM qs_accounts ORDER BY country_code, priority, id`);
        return rows.map((r) => this.toAccount(r));
    }
    async row(id) {
        const rows = await this.db.$queryRawUnsafe(`SELECT ${COLS} FROM qs_accounts WHERE id = ?`, id);
        if (!rows[0])
            throw app_exception_1.AppException.notFound('QS account not found');
        return rows[0];
    }
    async get(id) {
        return this.toAccount(await this.row(id));
    }
    async usableByCountry() {
        const rows = await this.db.$queryRaw `SELECT id, country_code FROM qs_accounts
       WHERE enabled = 1 AND account_number <> '' AND access_token_enc IS NOT NULL
       ORDER BY country_code, priority, id`;
        const m = new Map();
        for (const r of rows) {
            const k = r.country_code.toUpperCase();
            m.set(k, [...(m.get(k) ?? []), Number(r.id)]);
        }
        return m;
    }
    async credentials(id) {
        const r = await this.row(id);
        if (!r.account_number || !r.access_token_enc) {
            throw app_exception_1.AppException.validation('QS credentials are not configured for this account.', { rule: 'qs_not_configured' });
        }
        return {
            baseUrl: r.base_url,
            accountNumber: r.account_number,
            accessToken: (0, secret_box_1.open)(r.access_token_enc),
            timeoutMs: Number(r.timeout_ms),
        };
    }
    async client(id) {
        return new qs_client_1.QsClient(await this.credentials(id));
    }
    async upsert(i, actorId) {
        const code = i.countryCode.trim().toUpperCase();
        if (!/^[A-Z]{2}$/.test(code)) {
            throw app_exception_1.AppException.validation('Country must be an ISO-2 code, e.g. SA.');
        }
        const [known] = await this.db.$queryRaw `
      SELECT COUNT(*) AS n FROM countries WHERE code = ${code}`;
        if (Number(known.n) === 0) {
            throw app_exception_1.AppException.validation(`Country ${code} does not exist.`);
        }
        if (i.baseUrl !== undefined) {
            let u;
            try {
                u = new URL(i.baseUrl);
            }
            catch {
                throw app_exception_1.AppException.validation('Base URL is not a valid URL.');
            }
            if (u.protocol !== 'https:') {
                throw app_exception_1.AppException.validation('Base URL must use https.');
            }
        }
        if (i.accessToken && !(0, secret_box_1.secretBoxReady)()) {
            throw app_exception_1.AppException.conflict('SECRETS_KEY is not configured — cannot store the access token safely.');
        }
        if (i.priority !== undefined && !Number.isInteger(i.priority)) {
            throw app_exception_1.AppException.validation('Priority must be a whole number.');
        }
        if (!i.id) {
            if (!i.accountNumber?.trim() || !i.accessToken?.trim()) {
                throw app_exception_1.AppException.validation('Account number and access token are required.');
            }
            await this.db.$executeRaw `
        INSERT INTO qs_accounts
          (country_code, label, priority, enabled, base_url, account_number, access_token_enc, timeout_ms, updated_by)
        VALUES (${code}, ${i.label?.trim() || null}, ${i.priority ?? 100}, ${i.enabled === false ? 0 : 1},
                ${(i.baseUrl ?? 'https://erp.quick-silver.express').replace(/\/+$/, '')},
                ${i.accountNumber.trim()}, ${(0, secret_box_1.seal)(i.accessToken.trim())},
                ${i.timeoutMs ?? 20000}, ${actorId})`;
            const [created] = await this.db.$queryRaw `
        SELECT id FROM qs_accounts
         WHERE country_code = ${code} AND account_number = ${i.accountNumber.trim()}
         ORDER BY id DESC LIMIT 1`;
            return this.get(Number(created.id));
        }
        await this.row(i.id);
        const sets = ['country_code = ?'];
        const args = [code];
        const add = (col, v) => {
            sets.push(`${col} = ?`);
            args.push(v);
        };
        if (i.label !== undefined)
            add('label', i.label?.trim() || null);
        if (i.priority !== undefined)
            add('priority', i.priority);
        if (i.enabled !== undefined)
            add('enabled', i.enabled ? 1 : 0);
        if (i.baseUrl !== undefined)
            add('base_url', i.baseUrl.replace(/\/+$/, ''));
        if (i.accountNumber !== undefined) {
            add('account_number', i.accountNumber.trim());
        }
        if (i.accessToken?.trim())
            add('access_token_enc', (0, secret_box_1.seal)(i.accessToken.trim()));
        if (i.timeoutMs !== undefined)
            add('timeout_ms', i.timeoutMs);
        if (i.accountNumber !== undefined ||
            i.accessToken?.trim() ||
            i.baseUrl !== undefined) {
            add('last_test_ok', null);
            add('last_test_at', null);
            add('last_test_message', null);
        }
        add('updated_by', actorId);
        await this.db.$executeRawUnsafe(`UPDATE qs_accounts SET ${sets.join(', ')} WHERE id = ?`, ...args, i.id);
        return this.get(i.id);
    }
    async remove(id) {
        await this.row(id);
        const [used] = await this.db.$queryRaw `
      SELECT COUNT(*) AS n FROM qs_shipments WHERE account_id = ${id}`;
        if (Number(used.n) > 0) {
            throw app_exception_1.AppException.conflict('This account has shipments — disable it instead of deleting it.');
        }
        await this.db.$executeRaw `DELETE FROM qs_accounts WHERE id = ${id}`;
    }
    async test(id) {
        let message;
        let ok = false;
        try {
            const client = await this.client(id);
            const r = await client.productQuantity('__qs_connection_test__');
            if (r.ok || r.kind === 'business') {
                ok = true;
                message = 'Connected — credentials accepted by QS.';
            }
            else if (r.kind === 'auth') {
                message = 'QS rejected the account number / access token.';
            }
            else {
                message = `Could not reach QS: ${r.message}`;
            }
        }
        catch (e) {
            message =
                e instanceof app_exception_1.AppException ? e.message : 'Connection test failed.';
        }
        await this.db.$executeRaw `
      UPDATE qs_accounts
         SET last_test_at = NOW(), last_test_ok = ${ok ? 1 : 0},
             last_test_message = ${message.slice(0, 500)}
       WHERE id = ${id}`;
        return { ok, message };
    }
};
exports.QsAccountService = QsAccountService;
exports.QsAccountService = QsAccountService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService])
], QsAccountService);
//# sourceMappingURL=qs-account.service.js.map