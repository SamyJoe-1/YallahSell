"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var StoreDomainProvisioner_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StoreDomainProvisioner = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
let StoreDomainProvisioner = class StoreDomainProvisioner {
    static { StoreDomainProvisioner_1 = this; }
    logger = new common_1.Logger(StoreDomainProvisioner_1.name);
    static WAIT_MS = 150_000;
    static POLL_MS = 500;
    get dir() {
        return (process.env.STORE_QUEUE_DIR ?? '').trim().replace(/\/+$/, '');
    }
    get enabled() {
        return this.dir !== '';
    }
    provision(host) {
        return this.ask('add', host);
    }
    async deprovision(host) {
        if (!this.enabled)
            return;
        const r = await this.ask('remove', host);
        if (!r.ok)
            this.logger.warn(`deprovision ${host}: ${r.error}`);
    }
    async ask(op, host) {
        const id = (0, node_crypto_1.randomBytes)(12).toString('hex');
        const tmp = `${this.dir}/tmp/${id}`;
        const req = `${this.dir}/req/${id}`;
        const res = `${this.dir}/res/${id}`;
        try {
            await (0, promises_1.writeFile)(tmp, `${op} ${host}\n`, { mode: 0o644 });
            await (0, promises_1.rename)(tmp, req);
        }
        catch (e) {
            this.logger.error(`provision queue not writable (${this.dir}): ${e.message}`);
            return { ok: false, error: 'Secure setup is not available right now. Please contact support.' };
        }
        const deadline = Date.now() + StoreDomainProvisioner_1.WAIT_MS;
        while (Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, StoreDomainProvisioner_1.POLL_MS));
            let body;
            try {
                body = await (0, promises_1.readFile)(res, 'utf8');
            }
            catch {
                continue;
            }
            const first = body.split('\n', 1)[0].trim();
            if (first === 'OK')
                return { ok: true, error: null };
            return {
                ok: false,
                error: first.startsWith('ERROR: ')
                    ? first.slice(7)
                    : 'Could not set up the secure certificate yet. Try Check again in a minute.',
            };
        }
        await (0, promises_1.unlink)(req).catch(() => undefined);
        this.logger.warn(`provision ${op} ${host}: no answer from the host worker (is store-domains.path active?)`);
        return { ok: false, error: 'Secure setup is taking longer than usual. Try Check again in a minute.' };
    }
};
exports.StoreDomainProvisioner = StoreDomainProvisioner;
exports.StoreDomainProvisioner = StoreDomainProvisioner = StoreDomainProvisioner_1 = __decorate([
    (0, common_1.Injectable)()
], StoreDomainProvisioner);
//# sourceMappingURL=store-domain.provisioner.js.map