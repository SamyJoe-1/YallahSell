/* eslint-disable no-console */
/**
 * Pull every product's EXTERNAL media onto our own disk and rewrite the row to
 * point at the local copy.
 *
 *   docker compose exec backend npm run media:localize                  # dry run (default)
 *   docker compose exec backend npm run media:localize -- --yes         # writes
 *   docker compose exec backend npm run media:localize -- --product=79,80 --yes
 *   npm run media:localize -- --limit=20             # first 20 candidates
 *   npm run media:localize -- --concurrency=8        # products in flight (default 4)
 *
 * WHAT IT TOUCHES — the three columns on `products` that carry a media URL:
 *   thumbnail   VarChar   one URL
 *   images      LongText  JSON array of URLs
 *   video       VarChar   one URL
 * (`details` / `varieties` / SKU rows hold no media URLs; checked against the
 * live data before this was written.)
 *
 * "EXTERNAL" means the stored value starts with http(s)://. A value that is
 * already `/uploads/...` is never fetched, so the script is a no-op on a
 * product it has already handled and is safe to run again at any time — a
 * partial run (network drop, Ctrl-C) just resumes where it stopped.
 *
 * STORAGE — `storage/uploads/products/<sha256-prefix>.<ext>`, the same folder
 * and the same `/uploads/products/...` URL shape `MediaResolver` produces. The
 * name is the CONTENT hash rather than a UUID, which buys three things a UUID
 * cannot: re-runs are idempotent (same bytes → same file, no duplicates), two
 * products sharing one source image share one file, and a crash between
 * "download" and "UPDATE" leaves nothing orphaned that the next run won't
 * simply reuse. Content-addressed names are also what makes the static mount's
 * 1-year `immutable` cache correct: bytes at a URL can never change.
 *
 * SAFETY (same rules as MediaResolver.store, applied to a fetch instead of an
 * upload):
 *   • type comes from the MAGIC BYTES, never from the URL, the filename or the
 *     server's Content-Type — an origin that returns an HTML error page with a
 *     200 is rejected, not saved as `.jpg`.
 *   • size is capped WHILE streaming, not after: a hostile or broken origin
 *     cannot make us buffer an unbounded body.
 *   • SVG is refused (executable content; MediaResolver scans it, we simply
 *     leave the original URL in place and report it).
 *   • only http/https; per-request timeout; bounded retries with backoff.
 *
 * ATOMICITY — a product's row is written ONCE, after all of its files are on
 * disk, as a conditional UPDATE (`WHERE id = ? AND thumbnail <=> old AND
 * images <=> old AND video <=> old`). If an admin edited the product while we
 * were downloading, 0 rows match and we skip it rather than overwrite their
 * edit with a stale rewrite; the next run reconsiders it. A file that fails to
 * download keeps its ORIGINAL url in the row (the product is partially
 * localised, never broken) and is retried next run.
 *
 * CACHE (CLAUDE.md §5.1) — one `bumpVersion` per namespace at the END of the
 * run if anything changed (not per product), plus a storefront publish, so the
 * marketplace does not keep serving the old URLs from either cache tier.
 */
import 'dotenv/config';
import { createHash } from 'node:crypto';
import { mkdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';

const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const RETRIES = 2;
const FOLDER = 'products';
const UPLOAD_DIR = path.join(process.cwd(), 'storage', 'uploads', FOLDER);

type Kind = 'image' | 'video';

interface Sniffed {
  ext: string;
  kind: Kind;
}

/** Magic bytes → extension. No SVG on purpose (see header). */
function sniff(b: Buffer): Sniffed | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return { ext: 'jpg', kind: 'image' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return { ext: 'png', kind: 'image' };
  if (b.subarray(0, 3).toString('ascii') === 'GIF')
    return { ext: 'gif', kind: 'image' };
  if (
    b.subarray(0, 4).toString('ascii') === 'RIFF' &&
    b.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return { ext: 'webp', kind: 'image' };
  if (b.subarray(4, 8).toString('ascii') === 'ftyp')
    return { ext: 'mp4', kind: 'video' };
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf)
    return { ext: 'webm', kind: 'video' };
  return null;
}

const isExternal = (v: unknown): v is string =>
  typeof v === 'string' && /^https?:\/\//i.test(v.trim());

const sleep = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

/** Stream a body into a Buffer, aborting the moment it exceeds `max`. */
async function readCapped(res: Response, max: number): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > max) throw new Error(`too large (${declared} bytes declared)`);
  if (!res.body) throw new Error('empty body');
  const chunks: Buffer[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new Error(`too large (>${max} bytes)`);
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function fetchOnce(url: string, max: number): Promise<Buffer> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'yallahsell-media-localizer/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await readCapped(res, max);
  } finally {
    clearTimeout(timer);
  }
}

/** 4xx other than 408/429 will not get better on retry. */
async function download(url: string, max: number): Promise<Buffer> {
  let last: unknown;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      return await fetchOnce(url, max);
    } catch (e) {
      last = e;
      const msg = (e as Error).message;
      if (/HTTP 4(?!08|29)\d\d/.test(msg) || /too large/.test(msg)) break;
      if (attempt < RETRIES) await sleep(500 * 2 ** attempt);
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

interface Stats {
  files: number;
  reused: number;
  bytes: number;
  failed: string[];
  productsChanged: number;
  productsSkipped: number;
  productsRaced: number;
}

/** url → local url, memoised for the run so one source is fetched once. */
const inflight = new Map<string, Promise<string | null>>();

async function localize(
  url: string,
  stats: Stats,
  dry: boolean,
  expect: Kind,
): Promise<string | null> {
  const key = url.trim();
  const hit = inflight.get(key);
  if (hit) return hit;
  const job = (async (): Promise<string | null> => {
    try {
      const buf = await download(
        key,
        expect === 'video' ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES,
      );
      const kind = sniff(buf);
      if (!kind) throw new Error('not a supported image/video (magic bytes)');
      if (kind.kind !== expect)
        throw new Error(`expected ${expect}, got ${kind.kind}`);
      const name = `${createHash('sha256').update(buf).digest('hex').slice(0, 32)}.${kind.ext}`;
      const dest = path.join(UPLOAD_DIR, name);
      const exists = await stat(dest).then(
        () => true,
        () => false,
      );
      if (exists) stats.reused++;
      else {
        stats.files++;
        stats.bytes += buf.length;
        if (!dry) {
          await mkdir(UPLOAD_DIR, { recursive: true });
          // tmp + rename: a crash never leaves a half-written file under a
          // final name that a later run would then trust as complete.
          const tmp = `${dest}.${process.pid}.tmp`;
          await writeFile(tmp, buf);
          await rename(tmp, dest);
        }
      }
      return `/uploads/${FOLDER}/${name}`;
    } catch (e) {
      stats.failed.push(`${key}  →  ${(e as Error).message}`);
      return null;
    }
  })();
  inflight.set(key, job);
  return job;
}

interface Row {
  id: number;
  thumbnail: string | null;
  images: string | null;
  video: string | null;
}

async function processProduct(
  row: Row,
  catalog: CatalogPrismaService,
  stats: Stats,
  dry: boolean,
): Promise<boolean> {
  let thumbnail = row.thumbnail;
  let video = row.video;
  let images = row.images;

  if (isExternal(row.thumbnail)) {
    const local = await localize(row.thumbnail, stats, dry, 'image');
    if (local) thumbnail = local;
  }
  if (isExternal(row.video)) {
    const local = await localize(row.video, stats, dry, 'video');
    if (local) video = local;
  }
  if (row.images && /https?:\/\//i.test(row.images)) {
    let arr: unknown;
    try {
      arr = JSON.parse(row.images);
    } catch {
      arr = null;
    }
    if (!Array.isArray(arr)) {
      stats.failed.push(`#${row.id} images: not a JSON array — left untouched`);
    } else {
      const out: unknown[] = [];
      for (const item of arr as unknown[]) {
        if (isExternal(item)) {
          out.push((await localize(item, stats, dry, 'image')) ?? item);
        } else out.push(item);
      }
      images = JSON.stringify(out);
    }
  }

  if (
    thumbnail === row.thumbnail &&
    video === row.video &&
    images === row.images
  ) {
    stats.productsSkipped++;
    return false;
  }
  if (dry) {
    stats.productsChanged++;
    return true;
  }

  // Conditional on the values we READ: an admin edit made while we were
  // downloading must win over our stale rewrite. `<=>` is NULL-safe equality.
  const n = await catalog.$executeRaw`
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

function argList(name: string): number[] {
  const out: number[] = [];
  for (const a of process.argv) {
    const m = new RegExp(`^--${name}=(.+)$`).exec(a);
    if (m) {
      for (const p of m[1].split(',')) {
        const n = Number(p.trim());
        if (Number.isInteger(n) && n > 0) out.push(n);
      }
    }
  }
  return out;
}

function argNum(name: string, fallback: number): number {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  const n = a ? Number(a.split('=')[1]) : NaN;
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

async function main(): Promise<void> {
  // Safe by default: nothing is written unless --yes is passed (same contract
  // as seed:orders-sa). --dry stays accepted and always wins.
  const dry =
    process.argv.includes('--dry') || !process.argv.includes('--yes');
  const ids = argList('product');
  const limit = argNum('limit', 0);
  const concurrency = Math.min(argNum('concurrency', 4), 16);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const catalog = app.get(CatalogPrismaService);
  const stats: Stats = {
    files: 0,
    reused: 0,
    bytes: 0,
    failed: [],
    productsChanged: 0,
    productsSkipped: 0,
    productsRaced: 0,
  };

  try {
    // Includes soft-deleted rows on purpose: a restored product must not come
    // back pointing at an external host.
    const rows = await catalog.$queryRaw<Row[]>`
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
        console.log(
          `No external media on product(s): ${none.join(', ')} (already local, or no such id).`,
        );
    }
    if (limit) todo = todo.slice(0, limit);

    console.log(
      `${dry ? '[DRY RUN] ' : ''}${todo.length} product(s) with external media` +
        ` · concurrency ${concurrency}\n`,
    );

    let cursor = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const i = cursor++;
        if (i >= todo.length) return;
        const row = { ...todo[i], id: Number(todo[i].id) };
        try {
          await processProduct(row, catalog, stats, dry);
        } catch (e) {
          stats.failed.push(`#${row.id}: ${(e as Error).message}`);
        }
        done++;
        if (done % 25 === 0 || done === todo.length)
          console.log(`  ${done}/${todo.length}`);
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));

    console.log(
      `\n${dry ? 'Would change' : 'Changed'} ${stats.productsChanged} product(s)` +
        ` · ${stats.files} new file(s) (${(stats.bytes / 1024 / 1024).toFixed(1)} MB)` +
        ` · ${stats.reused} reused`,
    );
    if (stats.productsRaced)
      console.log(
        `${stats.productsRaced} product(s) edited mid-run were skipped — re-run to pick them up.`,
      );
    if (stats.failed.length) {
      console.log(
        `\n${stats.failed.length} failure(s) — original URL kept, retried next run:`,
      );
      for (const f of stats.failed.slice(0, 50)) console.log(`  ✗ ${f}`);
      if (stats.failed.length > 50)
        console.log(`  … and ${stats.failed.length - 50} more`);
    }

    if (!dry && stats.productsChanged > 0) {
      const cache = app.get(CacheService);
      await Promise.all(
        ['catalog', 'admincount', 'export', 'reports', 'insights', 'lp'].map(
          (ns) => cache.bumpVersion(ns),
        ),
      );
      app.get(StorefrontPublisherService, { strict: false }).publish(['catalog']);
      // publish() is debounced 1s on an unref'd timer; give it room to fire
      // before the context closes, or the storefront cache never hears about it.
      await sleep(1500);
      console.log('Caches invalidated (Redis + storefront).');
    }
    if (dry) console.log('\nDry run only — re-run with --yes to apply.');
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
