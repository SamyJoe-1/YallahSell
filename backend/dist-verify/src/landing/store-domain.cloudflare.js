"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var StoreDomainCloudflare_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StoreDomainCloudflare = exports.CloudflareError = void 0;
const common_1 = require("@nestjs/common");
class CloudflareError extends Error {
    httpStatus;
    cfCodes;
    constructor(message, httpStatus, cfCodes = []) {
        super(message);
        this.httpStatus = httpStatus;
        this.cfCodes = cfCodes;
    }
}
exports.CloudflareError = CloudflareError;
let StoreDomainCloudflare = class StoreDomainCloudflare {
    static { StoreDomainCloudflare_1 = this; }
    logger = new common_1.Logger(StoreDomainCloudflare_1.name);
    token = (process.env.CLOUDFLARE_API_TOKEN ?? '').trim();
    zone = (process.env.CLOUDFLARE_ZONE_ID ?? '').trim();
    static TIMEOUT_MS = 10_000;
    get enabled() {
        return Boolean(this.token && this.zone);
    }
    async create(hostname) {
        return this.call('POST', '', {
            hostname,
            ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
        });
    }
    async get(id) {
        try {
            return await this.call('GET', `/${encodeURIComponent(id)}`);
        }
        catch (e) {
            if (e instanceof CloudflareError && e.httpStatus === 404)
                return null;
            throw e;
        }
    }
    async find(hostname) {
        const list = await this.call('GET', `?hostname=${encodeURIComponent(hostname)}`);
        return list.find((h) => h.hostname === hostname) ?? null;
    }
    async remove(id) {
        try {
            await this.call('DELETE', `/${encodeURIComponent(id)}`);
        }
        catch (e) {
            if (e instanceof CloudflareError && e.httpStatus === 404)
                return;
            throw e;
        }
    }
    async call(method, path, body) {
        const url = `https://api.cloudflare.com/client/v4/zones/${this.zone}/custom_hostnames${path}`;
        let res;
        try {
            res = await fetch(url, {
                method,
                headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(StoreDomainCloudflare_1.TIMEOUT_MS),
            });
        }
        catch (e) {
            this.logger.warn(`cloudflare ${method} custom_hostnames failed: ${e.message}`);
            throw new CloudflareError(`Cloudflare unreachable: ${e.message}`);
        }
        const json = (await res.json().catch(() => null));
        if (!res.ok || !json?.success) {
            const errs = json?.errors ?? [];
            const msg = errs.map((x) => `${x.code} ${x.message}`).join('; ') || `HTTP ${res.status}`;
            this.logger.warn(`cloudflare ${method} custom_hostnames → ${msg}`);
            throw new CloudflareError(msg, res.status, errs.map((x) => x.code));
        }
        return json.result;
    }
};
exports.StoreDomainCloudflare = StoreDomainCloudflare;
exports.StoreDomainCloudflare = StoreDomainCloudflare = StoreDomainCloudflare_1 = __decorate([
    (0, common_1.Injectable)()
], StoreDomainCloudflare);
//# sourceMappingURL=store-domain.cloudflare.js.map