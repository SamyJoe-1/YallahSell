"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv_1 = require("dotenv");
const node_path_1 = require("node:path");
const ioredis_1 = __importDefault(require("ioredis"));
const cache_registry_1 = require("../cache-admin/cache-registry");
(0, dotenv_1.config)({ path: (0, node_path_1.join)(__dirname, '..', '..', '.env'), quiet: true, override: true });
function family(key) {
    return key
        .split(':')
        .slice(0, 4)
        .map((s) => /^v\d+$/.test(s) ? 'v{N}' : /^[uU]?\d+$/.test(s) || /^[0-9a-f]{12,}$/i.test(s) ? '{id}' : s)
        .join(':');
}
async function main() {
    const url = process.env.REDIS_URL || 'redis://localhost:6379';
    const redis = new ioredis_1.default(url);
    const ctx = {
        version: async (ns) => Number((await redis.get(`ver:${ns}`)) ?? 0),
    };
    const byGroup = new Map();
    const byState = new Map();
    const unknown = new Map();
    let total = 0;
    let cursor = '0';
    do {
        const [next, keys] = await redis.scan(cursor, 'COUNT', 2000);
        cursor = next;
        for (const key of keys) {
            total += 1;
            const c = await (0, cache_registry_1.classifyKey)(key, ctx);
            if (c.kind === 'group')
                byGroup.set(c.id, (byGroup.get(c.id) ?? 0) + 1);
            else if (c.kind === 'state')
                byState.set(c.why, (byState.get(c.why) ?? 0) + 1);
            else {
                const f = family(key);
                const cur = unknown.get(f) ?? { n: 0, sample: key };
                cur.n += 1;
                unknown.set(f, cur);
            }
        }
    } while (cursor !== '0');
    await redis.quit();
    console.log(`\nScanned ${total} keys.\n`);
    console.log('Reached by a flush group:');
    for (const [id, n] of [...byGroup].sort())
        console.log(`  ${String(n).padStart(6)}  ${id}`);
    console.log('\nDeliberately NOT flushed (state, not cache):');
    for (const [why, n] of [...byState].sort((a, b) => b[1] - a[1]))
        console.log(`  ${String(n).padStart(6)}  ${why}`);
    if (unknown.size === 0) {
        console.log('\nOK - every key is either flushable or deliberately state. Nothing is missing.');
        return;
    }
    console.log('\nUNKNOWN - neither registered nor classified as state:');
    for (const [f, v] of [...unknown].sort())
        console.log(`  ${String(v.n).padStart(6)}  ${f}    e.g. ${v.sample.slice(0, 90)}`);
    console.log('\nAdd a group to cache-registry.ts (it is a cache) or a NON_CACHE_KEYS entry (it is state).');
    process.exitCode = 1;
}
main().catch((e) => {
    console.error(e);
    process.exit(2);
});
//# sourceMappingURL=cache-audit.js.map