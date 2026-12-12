"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsClient = void 0;
const node_https_1 = require("node:https");
const node_http_1 = require("node:http");
const node_url_1 = require("node:url");
class QsClient {
    creds;
    constructor(creds) {
        this.creds = creds;
    }
    async createOrder(payload) {
        const r = await this.call('POST', '/api/orders/create', {
            params: { orders: payload },
        });
        if (!r.ok)
            return r;
        const data = asObj(asObj(asObj(r.raw).result).data);
        const awb = str(data.awb);
        if (!awb) {
            return failure('protocol', null, 'QS accepted the order but returned no AWB', r.raw);
        }
        return {
            ok: true,
            raw: r.raw,
            data: {
                reference: str(data.reference) ?? payload.reference,
                awb,
                createDate: str(data.create_date),
            },
        };
    }
    async latestStatus(awb) {
        const r = await this.call('GET', '/api/status/latest', {
            params: { orders: { awb } },
        });
        if (!r.ok)
            return r;
        const res = asObj(asObj(r.raw).result);
        if (res.status === 'error') {
            return failure('business', null, `AWB ${awb}: ${str(res.awb) ?? 'not found'}`, r.raw);
        }
        return {
            ok: true,
            raw: r.raw,
            data: {
                awb: str(res.tracking_number) ?? awb,
                code: str(res.status) ?? '',
                substatus: str(res.substatus) ?? '',
                updatedOn: str(res.updated_on),
            },
        };
    }
    async statusHistory(awb) {
        const r = await this.call('GET', '/v2/api/status/history', {
            params: { orders: { awb } },
        });
        if (!r.ok)
            return r;
        const res = asObj(asObj(r.raw).result);
        if (res.status !== 'success') {
            return failure('business', null, str(res.message) ?? 'History unavailable', r.raw);
        }
        const events = asArr(res.history)
            .map((h) => {
            const o = asObj(h);
            return {
                status: str(o.status) ?? '',
                at: str(o.updated_at) ?? '',
                reason: str(o.reason),
                proofUrl: str(o.proof_url),
            };
        })
            .filter((e) => e.status || e.at);
        return {
            ok: true,
            raw: r.raw,
            data: {
                awb: str(res.tracking_number) ?? awb,
                currentCode: str(res.current_status) ?? '',
                currentSubstatus: str(res.current_substatus) ?? '',
                updatedAt: str(res.updated_at),
                events,
            },
        };
    }
    async bulkTracking(waybills) {
        const r = await this.call('POST', '/api/bulk/tracking', { waybills });
        if (!r.ok)
            return r;
        const first = asObj(asArr(asObj(r.raw).result)[0]);
        if (first.success === false || first.error) {
            return failure('business', null, str(first.error) ?? 'bulk tracking failed', r.raw);
        }
        const rows = asArr(asObj(first.msg).status).map((s) => {
            const o = asObj(s);
            return {
                awb: str(o.waybill) ?? '',
                reference: str(o.reference),
                code: str(o.code) ?? '',
                substatus: str(o.status) ?? '',
                updatedOn: str(o.update_date),
            };
        });
        return { ok: true, raw: r.raw, data: rows.filter((x) => x.awb) };
    }
    async productQuantity(sku) {
        const r = await this.call('GET', '/v2/api/product/quantity', {
            params: { product: { sku } },
        });
        if (!r.ok)
            return r;
        const d = asObj(asObj(asObj(r.raw).result).data);
        return {
            ok: true,
            raw: r.raw,
            data: { sku, name: str(d.name), available: Number(d.qty_available ?? 0) },
        };
    }
    async bulkProductQuantity(skus) {
        const r = await this.call('GET', '/v2/api/bulk/product/quantity', {
            params: { product: { sku: skus } },
        });
        if (!r.ok)
            return r;
        const rows = asArr(asObj(asObj(r.raw).result).data).map(asObj);
        const bySku = new Map();
        const errors = [];
        for (const o of rows) {
            const sku = str(o.sku);
            if (sku) {
                bySku.set(sku, {
                    sku,
                    found: true,
                    name: str(o.name),
                    available: Number(o.qty_available ?? 0),
                });
            }
            else if (typeof o.error === 'string') {
                errors.push(o.error);
            }
        }
        for (const s of skus) {
            if (bySku.has(s))
                continue;
            const msg = errors.find((e) => e.includes(s)) ?? 'not found in QS';
            bySku.set(s, { sku: s, found: false, message: msg });
        }
        return { ok: true, raw: r.raw, data: skus.map((s) => bySku.get(s)) };
    }
    async updateProductName(sku, name) {
        const r = await this.call('POST', '/v2/api/product/update', {
            params: { product: { sku, name } },
        });
        if (!r.ok)
            return r;
        const d = asObj(asObj(asObj(r.raw).result).data);
        return {
            ok: true,
            raw: r.raw,
            data: { sku: str(d.sku) ?? sku, name: str(d.name) ?? name },
        };
    }
    async call(method, path, body) {
        let raw;
        try {
            raw = await this.send(method, path, JSON.stringify(body));
        }
        catch (e) {
            return failure('network', null, e instanceof Error ? e.message : String(e), null);
        }
        const res = asObj(asObj(raw).result);
        if (typeof res.error === 'string') {
            const code = typeof res.code === 'string' || typeof res.code === 'number'
                ? String(res.code)
                : null;
            const kind = code === '14' ? 'auth' : 'business';
            const extra = { ...res };
            delete extra.error;
            delete extra.code;
            return { ok: false, kind, code, message: res.error, extra, raw };
        }
        if (!('result' in asObj(raw))) {
            return failure('protocol', null, 'Response was not a QS JSON-RPC envelope', raw);
        }
        return { ok: true, data: undefined, raw };
    }
    send(method, path, body) {
        const url = new node_url_1.URL(path, this.creds.baseUrl);
        const doRequest = url.protocol === 'http:' ? node_http_1.request : node_https_1.request;
        return new Promise((resolve, reject) => {
            const req = doRequest(url, {
                method,
                timeout: this.creds.timeoutMs,
                headers: {
                    'Account-Number': this.creds.accountNumber,
                    'Access-Token': this.creds.accessToken,
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                    'Content-Length': Buffer.byteLength(body),
                },
            }, (res) => {
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => {
                    const text = Buffer.concat(chunks).toString('utf8');
                    if ((res.statusCode ?? 0) >= 500) {
                        return reject(new Error(`QS answered HTTP ${res.statusCode}`));
                    }
                    try {
                        resolve(JSON.parse(text));
                    }
                    catch {
                        reject(new Error(`QS returned non-JSON (HTTP ${res.statusCode})`));
                    }
                });
                res.on('error', reject);
            });
            req.on('timeout', () => req.destroy(new Error(`QS timed out after ${this.creds.timeoutMs}ms`)));
            req.on('error', reject);
            req.end(body);
        });
    }
}
exports.QsClient = QsClient;
function failure(kind, code, message, raw) {
    return { ok: false, kind, code, message, extra: {}, raw };
}
function asObj(v) {
    return v && typeof v === 'object' && !Array.isArray(v)
        ? v
        : {};
}
function asArr(v) {
    return Array.isArray(v) ? v : [];
}
function str(v) {
    if (typeof v === 'string' && v !== '')
        return v;
    if (typeof v === 'number')
        return String(v);
    return null;
}
//# sourceMappingURL=qs-client.js.map