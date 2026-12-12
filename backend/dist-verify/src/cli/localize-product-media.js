"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const RETRIES = 2;
const FOLDER = 'products';
const UPLOAD_DIR = node_path_1.default.join(process.cwd(), 'storage', 'uploads', FOLDER);
function sniff(b) {
    if (b.length < 12)
        return null;
    if (b[0] === 0xff && b[1] === 0xd8)
        return { ext: 'jpg', kind: 'image' };
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
        return { ext: 'png', kind: 'image' };
    if (b.subarray(0, 3).toString('ascii') === 'GIF')
        return { ext: 'gif', kind: 'image' };
    if (b.subarray(0, 4).toString('ascii') === 'RIFF' &&
        b.subarray(8, 12).toString('ascii') === 'WEBP')
        return { ext: 'webp', kind: 'image' };
    if (b.subarray(4, 8).toString('ascii') === 'ftyp')
        return { ext: 'mp4', kind: 'video' };
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf)
        return { ext: 'webm', kind: 'video' };
    return null;
}
const isExternal = (v) => typeof v === 'string' && /^https?:\/\//i.test(v.trim());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function readCapped(res, max) {
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > max)
        throw new Error(`too large (${declared} bytes declared)`);
    if (!res.body)
        throw new Error('empty body');
    const chunks = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        total += value.byteLength;
        if (total > max) {
            await reader.cancel();
            throw new Error(`too large (>${max} bytes)`);
        }
        chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
}
async function fetchOnce(url, max) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
        const res = await fetch(url, {
            signal: ctl.signal,
            redirect: 'follow',
            headers: { 'user-agent': 'yallahsell-media-localizer/1.0' },
        });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        return await readCapped(res, max);
    }
    finally {
        clearTimeout(timer);
    }
}
async function download(url, max) {
    let last;
    for (let attempt = 0; attempt <= RETRIES; attempt++) {
        try {
            return await fetchOnce(url, max);
        }
        catch (e) {
            last = e;
            const msg = e.message;
            if (/HTTP 4(?!08|29)\d\d/.test(msg) || /too large/.test(msg))
                break;
            if (attempt < RETRIES)
                await sleep(500 * 2 ** attempt);
        }
    }
    throw last instanceof Error ? last : new Error(String(last));
}
const inflight = new Map();
async function localize(url, stats, dry, expect) {
    const key = url.trim();
    const hit = inflight.get(key);
    if (hit)
        return hit;
    const job = (async () => {
        try {
            const buf = await download(key, expect === 'video' ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES);
            const kind = sniff(buf);
            if (!kind)
                throw new Error('not a supported image/video (magic bytes)');
            if (kind.kind !== expect)
                throw new Error(`expected ${expect}, got ${kind.kind}`);
            const name = `${(0, node_crypto_1.createHash)('sha256').update(buf).digest('hex').slice(0, 32)}.${kind.ext}`;
            const dest = node_path_1.default.join(UPLOAD_DIR, name);
            const exists = await (0, promises_1.stat)(dest).then(() => true, () => false);
            if (exists)
                stats.reused++;
            else {
                stats.files++;
                stats.bytes += buf.length;
                if (!dry) {
                    await (0, promises_1.mkdir)(UPLOAD_DIR, { recursive: true });
                    const tmp = `${dest}.${process.pid}.tmp`;
                    await (0, promises_1.writeFile)(tmp, buf);
                    await (0, promises_1.rename)(tmp, dest);
                }
            }
            return `/uploads/${FOLDER}/${name}`;
        }
        catch (e) {
            stats.failed.push(`${key}  →  ${e.message}`);
            return null;
        }
    })();
    inflight.set(key, job);
    return job;
}
async function processProduct(row, catalog, stats, dry) {
    let thumbnail = row.thumbnail;
    let video = row.video;
    let images = row.images;
    if (isExternal(row.thumbnail)) {
        const local = await localize(row.thumbnail, stats, dry, 'image');
        if (local)
            thumbnail = local;
    }
    if (isExternal(row.video)) {
        const local = await localize(row.video, stats, dry, 'video');
        if (local)
            video = local;
    }
    if (row.images && /https?:\/\//i.test(row.images)) {
        let arr;
        try {
            arr = JSON.parse(row.images);
        }
        catch {
            arr = null;
        }
        if (!Array.isArray(arr)) {
            stats.failed.push(`#${row.id} images: not a JSON array — left untouched`);
        }
        else {
            const out = [];
            for (const item of arr) {
                if (isExternal(item)) {
                    out.push((await localize(item, stats, dry, 'image')) ?? item);
                }
                else
                    out.push(item);
            }
            images = JSON.stringify(out);
        }
    }
    if (thumbnail === row.thumbnail &&
        video === row.video &&
        images === row.images) {
        stats.productsSkipped++;
        return false;
    }
    if (dry) {
        stats.productsChanged++;
        return true;
    }
    const n = await catalog.$executeRaw `
    UPDATE products
       SET thumbnail = ${thumbnail}, images = ${images}, video = ${video}
     WHERE id = ${row.id}
       AND thumbnail <=> ${row.thumbnail}
       AND images    <=> ${row.images}
       AND video     <=> ${row.video}`;
    if (n === 0) {
        stats.productsRaced++;
        return false;
    }
    stats.productsChanged++;
    return true;
}
function argList(name) {
    const out = [];
    for (const a of process.argv) {
        const m = new RegExp(`^--${name}=(.+)$`).exec(a);
        if (m) {
            for (const p of m[1].split(',')) {
                const n = Number(p.trim());
                if (Number.isInteger(n) && n > 0)
                    out.push(n);
            }
        }
    }
    return out;
}
function argNum(name, fallback) {
    const a = process.argv.find((x) => x.startsWith(`--${name}=`));
    const n = a ? Number(a.split('=')[1]) : NaN;
    return Number.isInteger(n) && n > 0 ? n : fallback;
}
async function main() {
    const dry = process.argv.includes('--dry') || !process.argv.includes('--yes');
    const ids = argList('product');
    const limit = argNum('limit', 0);
    const concurrency = Math.min(argNum('concurrency', 4), 16);
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const catalog = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const stats = {
        files: 0,
        reused: 0,
        bytes: 0,
        failed: [],
        productsChanged: 0,
        productsSkipped: 0,
        productsRaced: 0,
    };
    try {
        const rows = await catalog.$queryRaw `
      SELECT id, thumbnail, images, video
        FROM products
       WHERE (thumbnail REGEXP '^https?://'
           OR video     REGEXP '^https?://'
           OR images    LIKE '%http%')
       ORDER BY id`;
        let todo = ids.length ? rows.filter((r) => ids.includes(Number(r.id))) : rows;
        if (ids.length) {
            const found = new Set(todo.map((r) => Number(r.id)));
            const none = ids.filter((i) => !found.has(i));
            if (none.length)
                console.log(`No external media on product(s): ${none.join(', ')} (already local, or no such id).`);
        }
        if (limit)
            todo = todo.slice(0, limit);
        console.log(`${dry ? '[DRY RUN] ' : ''}${todo.length} product(s) with external media` +
            ` · concurrency ${concurrency}\n`);
        let cursor = 0;
        let done = 0;
        const worker = async () => {
            for (;;) {
                const i = cursor++;
                if (i >= todo.length)
                    return;
                const row = { ...todo[i], id: Number(todo[i].id) };
                try {
                    await processProduct(row, catalog, stats, dry);
                }
                catch (e) {
                    stats.failed.push(`#${row.id}: ${e.message}`);
                }
                done++;
                if (done % 25 === 0 || done === todo.length)
                    console.log(`  ${done}/${todo.length}`);
            }
        };
        await Promise.all(Array.from({ length: concurrency }, worker));
        console.log(`\n${dry ? 'Would change' : 'Changed'} ${stats.productsChanged} product(s)` +
            ` · ${stats.files} new file(s) (${(stats.bytes / 1024 / 1024).toFixed(1)} MB)` +
            ` · ${stats.reused} reused`);
        if (stats.productsRaced)
            console.log(`${stats.productsRaced} product(s) edited mid-run were skipped — re-run to pick them up.`);
        if (stats.failed.length) {
            console.log(`\n${stats.failed.length} failure(s) — original URL kept, retried next run:`);
            for (const f of stats.failed.slice(0, 50))
                console.log(`  ✗ ${f}`);
            if (stats.failed.length > 50)
                console.log(`  … and ${stats.failed.length - 50} more`);
        }
        if (!dry && stats.productsChanged > 0) {
            const cache = app.get(cache_service_1.CacheService);
            await Promise.all(['catalog', 'admincount', 'export', 'reports', 'insights', 'lp'].map((ns) => cache.bumpVersion(ns)));
            app.get(storefront_publisher_service_1.StorefrontPublisherService, { strict: false }).publish(['catalog']);
            await sleep(1500);
            console.log('Caches invalidated (Redis + storefront).');
        }
        if (dry)
            console.log('\nDry run only — re-run with --yes to apply.');
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=localize-product-media.js.map