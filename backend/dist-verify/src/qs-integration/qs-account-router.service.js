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
exports.QsAccountRouter = void 0;
const common_1 = require("@nestjs/common");
const qs_account_service_1 = require("./qs-account.service");
const qs_gateway_service_1 = require("./qs-gateway.service");
const chunk = (a, n) => {
    const out = [];
    for (let i = 0; i < a.length; i += n)
        out.push(a.slice(i, i + n));
    return out;
};
let QsAccountRouter = class QsAccountRouter {
    accounts;
    gateway;
    constructor(accounts, gateway) {
        this.accounts = accounts;
        this.gateway = gateway;
    }
    async firstHit(accountIds, attempt) {
        const misses = [];
        for (const accountId of accountIds) {
            const r = await attempt(accountId);
            if (r.kind === 'hit')
                return { ok: true, accountId, value: r.value };
            misses.push({ accountId, reason: r.reason, down: r.down ?? false });
        }
        return { ok: false, misses };
    }
    async accountsFor(countryCode, preferred) {
        const all = (await this.accounts.usableByCountry()).get(countryCode.toUpperCase()) ??
            [];
        if (preferred == null)
            return all;
        return [preferred, ...all.filter((id) => id !== preferred)];
    }
    async resolveQuantities(accountIds, skus) {
        const out = new Map();
        let left = [...new Set(skus)];
        const downMsgs = [];
        for (const accountId of accountIds) {
            if (left.length === 0)
                break;
            const next = [];
            for (const part of chunk(left, 50)) {
                const r = await this.gateway.bulkProductQuantity(accountId, part);
                if (!r.ok) {
                    downMsgs.push(`account #${accountId}: ${r.message}`);
                    next.push(...part);
                    continue;
                }
                for (const q of r.data) {
                    if (q.found) {
                        out.set(q.sku, { found: true, accountId, available: q.available });
                    }
                    else
                        next.push(q.sku);
                }
            }
            left = next;
        }
        for (const sku of left) {
            out.set(sku, downMsgs.length > 0
                ? { found: false, down: true, message: `QS did not answer — ${downMsgs.join(' | ')}` }
                : { found: false, down: false, message: 'Inventory not found on QS' });
        }
        return out;
    }
    stockPicker(skus) {
        const snapshots = new Map();
        const balance = new Map();
        const snapshot = (accountId) => {
            let p = snapshots.get(accountId);
            if (!p) {
                p = (async () => {
                    const m = new Map();
                    for (const part of chunk(skus, 50)) {
                        const r = await this.gateway.bulkProductQuantity(accountId, part);
                        if (!r.ok)
                            return { error: r.message };
                        for (const q of r.data) {
                            m.set(q.sku, q);
                            if (q.found)
                                balance.set(`${accountId}|${q.sku}`, q.available);
                        }
                    }
                    return m;
                })();
                snapshots.set(accountId, p);
            }
            return p;
        };
        const pick = async (accountIds, need) => {
            const r = await this.firstHit(accountIds, async (accountId) => {
                const snap = await snapshot(accountId);
                if ('error' in snap) {
                    return { kind: 'miss', reason: snap.error, down: true };
                }
                const short = [];
                for (const [sku, n] of need) {
                    const q = snap.get(sku);
                    const left = balance.get(`${accountId}|${sku}`) ?? 0;
                    if (!q || !q.found)
                        short.push(`${sku}: not found`);
                    else if (left < n)
                        short.push(`${sku}: need ${n}, has ${left}`);
                }
                if (short.length > 0) {
                    return { kind: 'miss', reason: short.join('; ') };
                }
                for (const [sku, n] of need) {
                    const k = `${accountId}|${sku}`;
                    balance.set(k, (balance.get(k) ?? 0) - n);
                }
                return { kind: 'hit', value: true };
            });
            if (r.ok)
                return { ok: true, accountId: r.accountId };
            if (r.misses.length > 0 && r.misses.every((m) => m.down)) {
                return {
                    ok: false,
                    kind: 'unavailable',
                    message: `QS stock check failed (${r.misses[0].reason}) — not pushing without it.`,
                };
            }
            const detail = r.misses
                .filter((m) => !m.down)
                .map((m) => r.misses.length > 1
                ? `account #${m.accountId}: ${m.reason}`
                : m.reason)
                .join(' | ');
            return {
                ok: false,
                kind: 'out_of_stock',
                message: `QS stock: ${detail}`,
            };
        };
        return { pick };
    }
};
exports.QsAccountRouter = QsAccountRouter;
exports.QsAccountRouter = QsAccountRouter = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [qs_account_service_1.QsAccountService,
        qs_gateway_service_1.QsGateway])
], QsAccountRouter);
//# sourceMappingURL=qs-account-router.service.js.map