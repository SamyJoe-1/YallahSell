import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { deriveSecret, open, seal, secretBoxReady } from '../common/crypto/secret-box';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, safeRequest, signBody } from '../common/net/outbound';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Locale } from '../catalog/catalog.models';
import { CustomPlatformSource, type FeedScope } from './custom-platform.source';
import {
  filterTag,
  normaliseFilters,
  passesAvailability,
  tagHash,
  type FeedFilters,
} from './custom-platform.filters';
import {
  buildBody,
  mapProduct,
  DEFAULT_MAPPING,
  feedUrl,
  normaliseMapping,
  fingerprintMapping,
  ADDED_PRODUCT_FIELDS,
  ADDED_SKU_FIELDS,
  type CanonicalProduct,
  type FieldMapping,
} from './custom-platform.mapping';

export type FeedKind = 'products' | 'orders';
export type HttpMethod = 'POST' | 'PUT' | 'PATCH';

export interface HeaderPair {
  key: string;
  value: string;
}

export interface Platform {
  id: number;
  name: string;
  baseUrl: string;
  locale: Locale;
  /** users.id of the merchant this platform belongs to (null = legacy, not linked yet). */
  marketerId: string | null;
  marketerName: string | null;
  /** Key names + masked tails only — values never leave the server. */
  headers: { key: string; masked: string }[];
  productsEnabled: boolean;
  webhookEnabled: boolean;
  createdAt: Date;
}

export interface Feed {
  id: number;
  platformId: number;
  kind: FeedKind;
  method: HttpMethod;
  path: string;
  url: string;
  mapping: FieldMapping;
  filters: FeedFilters;
  enabled: boolean;
  /** The current config is the one that passed the test. */
  tested: boolean;
  testedAt: Date | null;
  lastRunAt: Date | null;
  lastRunOk: boolean | null;
}

export interface Run {
  id: number;
  trigger: 'cron' | 'test';
  productCount: number;
  skuCount: number;
  payloadBytes: number;
  attempts: number;
  httpStatus: number | null;
  ok: boolean;
  durationMs: number;
  responseExcerpt: string | null;
  hasPayload: boolean;
  error: string | null;
  createdAt: Date;
}

export interface SendResult {
  ok: boolean;
  status: number | null;
  attempts: number;
  durationMs: number;
  excerpt: string | null;
  error: string | null;
}

interface PlatformRow {
  id: number;
  name: string;
  base_url: string;
  headers_enc: Buffer | null;
  locale: Locale;
  marketer_id: bigint | null;
  products_enabled?: number | boolean | null;
  webhook_enabled?: number | boolean | null;
  created_at: Date;
}

interface FeedRow {
  id: number;
  platform_id: number;
  kind: FeedKind;
  method: HttpMethod;
  path: string;
  mapping_json: unknown;
  filters_json: unknown;
  tested_hash: string | null;
  tested_at: Date | null;
  enabled: number | boolean;
  last_run_at: Date | null;
  last_run_ok: number | boolean | null;
}

const truthy = (v: unknown): boolean => v === true || Number(v) === 1;
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;
/** Hop-by-hop / transport headers the admin may not override. */
const RESERVED = new Set(['host', 'content-length', 'content-type', 'connection', 'transfer-encoding']);

/**
 * Website Integration → Custom Platform (082).
 *
 * CACHE POLICY: none, on purpose. A handful of admin-only rows that carry
 * decryptable credentials (same call as QsAccountService: secrets do not go to
 * Redis), read on an admin page and once a day by the cron.
 */
@Injectable()
export class CustomPlatformService {
  private readonly logger = new Logger(CustomPlatformService.name);
  private readonly pushing = new Set<number>();
  static readonly TEST_TIMEOUT_MS = 30_000;
  static readonly PUSH_TIMEOUT_MS = 180_000;
  /** Readable copy of every pushed body: logs/custom-platform/feed-<id>/<day>/. */
  static readonly PAYLOAD_DIR = process.env.CUSTOM_PLATFORM_PAYLOAD_DIR ?? join(process.cwd(), 'logs', 'custom-platform');
  static readonly MAX_ATTEMPTS = 3;
  /** Max products per request — what the receiving platforms accept. */
  static readonly BATCH_SIZE = 50;
  /** Pause between two batches to the same platform (rate-limit friendly). */
  static readonly BATCH_GAP_MS = 1_000;
  /** Products shown in the preview. */
  static readonly SAMPLE_SIZE = 10;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly source: CustomPlatformSource,
  ) {}

  // ── platforms ─────────────────────────────────────────────────────────────

  private headersOf(r: PlatformRow): HeaderPair[] {
    if (!r.headers_enc || r.headers_enc.length === 0) return [];
    try {
      return JSON.parse(open(r.headers_enc)) as HeaderPair[];
    } catch (e) {
      this.logger.error(`custom platform ${r.id}: cannot open headers — ${(e as Error).message}`);
      return [];
    }
  }

  private toPlatform(r: PlatformRow, names?: Map<string, string>): Platform {
    const mid = r.marketer_id === null || r.marketer_id === undefined ? null : String(r.marketer_id);
    return {
      id: Number(r.id),
      name: r.name,
      baseUrl: r.base_url,
      locale: r.locale,
      marketerId: mid,
      marketerName: mid ? (names?.get(mid) ?? `#${mid}`) : null,
      productsEnabled: truthy(r.products_enabled),
      webhookEnabled: truthy(r.webhook_enabled),
      headers: this.headersOf(r).map((h) => ({
        key: h.key,
        masked: h.value.length <= 4 ? '••••' : `••••${h.value.slice(-4)}`,
      })),
      createdAt: r.created_at,
    };
  }

  private async platformRow(id: number): Promise<PlatformRow> {
    const rows = await this.db.$queryRaw<PlatformRow[]>`
      SELECT id, name, base_url, headers_enc, locale, marketer_id, created_at
        FROM custom_platforms WHERE id = ${id} AND deleted_at IS NULL`;
    if (!rows[0]) throw AppException.notFound('Platform not found');
    return rows[0];
  }

  private async merchantNames(rows: PlatformRow[]): Promise<Map<string, string>> {
    const ids = [...new Set(rows.map((r) => r.marketer_id).filter((x): x is bigint => x !== null && x !== undefined))];
    const out = new Map<string, string>();
    if (ids.length === 0) return out;
    const us = await this.db.$queryRaw<{ id: bigint; username: string | null; email: string | null }[]>`
      SELECT id, username, email FROM users WHERE id IN (${Prisma.join(ids)})`;
    for (const u of us) out.set(String(u.id), u.username || u.email || `#${u.id}`);
    return out;
  }

  /** Admin list (cold path, a handful of rows): the table filters/pages it in memory. */
  async list(): Promise<Platform[]> {
    const rows = await this.db.$queryRaw<PlatformRow[]>`
      SELECT p.id, p.name, p.base_url, p.headers_enc, p.locale, p.marketer_id, p.created_at,
             (SELECT MAX(f.enabled) FROM custom_platform_feeds f WHERE f.platform_id = p.id) AS products_enabled,
             (SELECT MAX(w.enabled) FROM custom_platform_webhooks w WHERE w.platform_id = p.id) AS webhook_enabled
        FROM custom_platforms p WHERE p.deleted_at IS NULL ORDER BY p.name, p.id LIMIT 500`;
    const names = await this.merchantNames(rows);
    return rows.map((r) => this.toPlatform(r, names));
  }

  async get(id: number): Promise<Platform> {
    const r = await this.platformRow(id);
    return this.toPlatform(r, await this.merchantNames([r]));
  }

  /** sha256 of the connection (url + credentials) plus caller parts — a test is valid only for this. */
  async fingerprint(platformId: number, parts: unknown[]): Promise<string> {
    const p = await this.platformRow(platformId);
    return createHash('sha256')
      .update(JSON.stringify([p.base_url, this.headersOf(p), ...parts]))
      .digest('hex');
  }

  /**
   * Create or edit. `headers` = the full intended list; a pair with an empty
   * value on an EXISTING key keeps the stored value (values are write-only).
   */
  async save(
    input: { id?: number; name: string; baseUrl: string; locale: Locale; marketerId: string; headers: HeaderPair[] },
    actorId: bigint,
  ): Promise<Platform> {
    const name = input.name.trim();
    if (!name || name.length > 120) throw AppException.validation('Name is required (max 120).');
    let baseUrl: string;
    try {
      baseUrl = feedUrl(input.baseUrl, '').replace(/\/+$/, '');
    } catch (e) {
      throw AppException.validation(`Base URL: ${(e as Error).message}`);
    }
    if (baseUrl.length > 500) throw AppException.validation('Base URL is too long.');
    if (!/^\d{1,18}$/.test(input.marketerId)) throw AppException.validation('Pick the merchant this store belongs to.');
    const marketer = BigInt(input.marketerId);
    const u = await this.db.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE id = ${marketer}`;
    if (!u[0]) throw AppException.validation('No user has that ID.');

    const old = input.id ? this.headersOf(await this.platformRow(input.id)) : [];
    const seen = new Set<string>();
    const headers: HeaderPair[] = [];
    for (const h of input.headers) {
      const key = h.key.trim();
      if (!key) continue;
      const lk = key.toLowerCase();
      if (!HEADER_NAME.test(key)) throw AppException.validation(`Header "${key}" is not a valid name.`);
      if (RESERVED.has(lk)) throw AppException.validation(`Header "${key}" is set by us and cannot be overridden.`);
      if (seen.has(lk)) throw AppException.validation(`Header "${key}" appears twice.`);
      seen.add(lk);
      const value = h.value === '' ? (old.find((o) => o.key.toLowerCase() === lk)?.value ?? '') : h.value;
      if (!value) throw AppException.validation(`Header "${key}" needs a value.`);
      if (value.length > 1000 || /[\r\n]/.test(value))
        throw AppException.validation(`Header "${key}" value is invalid.`);
      headers.push({ key, value });
    }
    if (headers.length > 10) throw AppException.validation('At most 10 credential headers.');
    if (headers.length && !secretBoxReady())
      throw AppException.validation('Server secret key is not configured; credentials cannot be stored.');
    const enc = headers.length ? seal(JSON.stringify(headers)) : null;

    let id = input.id;
    if (id) {
      await this.db.$executeRaw`
        UPDATE custom_platforms SET name = ${name}, base_url = ${baseUrl},
               headers_enc = ${enc}, locale = ${input.locale}, marketer_id = ${marketer}
         WHERE id = ${id} AND deleted_at IS NULL`;
    } else {
      await this.db.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO custom_platforms (name, base_url, headers_enc, locale, marketer_id, created_by)
          VALUES (${name}, ${baseUrl}, ${enc}, ${input.locale}, ${marketer}, ${actorId})`;
        const r = await tx.$queryRaw<{ id: bigint }[]>`SELECT LAST_INSERT_ID() AS id`;
        id = Number(r[0].id);
        await tx.$executeRaw`
          INSERT INTO custom_platform_feeds (platform_id, kind, method, path, mapping_json)
          VALUES (${id}, 'products', 'POST', '', ${JSON.stringify(DEFAULT_MAPPING)})`;
      });
    }
    // Credentials / URL / language are part of every feed's tested config.
    await this.reconcileEnabled(id!);
    return this.get(id!);
  }

  async remove(id: number): Promise<void> {
    await this.db.$transaction([
      this.db.$executeRaw`UPDATE custom_platforms SET deleted_at = NOW() WHERE id = ${id} AND deleted_at IS NULL`,
      this.db.$executeRaw`UPDATE custom_platform_feeds SET enabled = 0 WHERE platform_id = ${id}`,
    ]);
  }

  // ── feeds ─────────────────────────────────────────────────────────────────

  private hashOf(p: PlatformRow, f: { method: string; path: string; mapping: FieldMapping }): string {
    return createHash('sha256')
      .update(
        JSON.stringify([
          f.method,
          feedUrl(p.base_url, f.path),
          this.headersOf(p),
          p.locale,
          fingerprintMapping(f.mapping),
        ]),
      )
      .digest('hex');
  }

  private async feedRow(platformId: number, kind: FeedKind): Promise<FeedRow> {
    const rows = await this.db.$queryRaw<FeedRow[]>`
      SELECT id, platform_id, kind, method, path, mapping_json, filters_json, tested_hash, tested_at,
             enabled, last_run_at, last_run_ok
        FROM custom_platform_feeds WHERE platform_id = ${platformId} AND kind = ${kind}`;
    if (!rows[0]) throw AppException.notFound('Feed not found');
    return rows[0];
  }

  private mappingOf(r: FeedRow): FieldMapping {
    const raw = typeof r.mapping_json === 'string' ? JSON.parse(r.mapping_json) : r.mapping_json;
    try {
      return normaliseMapping(raw);
    } catch {
      return DEFAULT_MAPPING;
    }
  }

  private filtersOf(r: FeedRow): FeedFilters {
    return normaliseFilters(typeof r.filters_json === 'string' ? JSON.parse(r.filters_json) : r.filters_json);
  }

  private scopeOf(p: PlatformRow, filters: FeedFilters): FeedScope {
    return { locale: p.locale, merchantId: p.marketer_id ?? null, filters };
  }

  private toFeed(p: PlatformRow, r: FeedRow): Feed {
    const mapping = this.mappingOf(r);
    const cur = this.hashOf(p, { method: r.method, path: r.path, mapping });
    return {
      id: Number(r.id),
      platformId: Number(r.platform_id),
      kind: r.kind,
      method: r.method,
      path: r.path,
      url: feedUrl(p.base_url, r.path),
      mapping,
      filters: this.filtersOf(r),
      enabled: truthy(r.enabled),
      tested: r.tested_hash === cur,
      testedAt: r.tested_at,
      lastRunAt: r.last_run_at,
      lastRunOk: r.last_run_ok === null ? null : truthy(r.last_run_ok),
    };
  }

  async feed(platformId: number, kind: FeedKind): Promise<Feed> {
    if (kind !== 'products') throw AppException.validation('Coming soon.');
    const p = await this.platformRow(platformId);
    return this.toFeed(p, await this.feedRow(platformId, kind));
  }

  /**
   * Save method/path/mapping. A changed config is no longer tested → off. The filters pick
   * WHICH products go, not how they look or where, so they need no new test. Left out = kept.
   */
  async saveFeed(
    platformId: number,
    kind: FeedKind,
    input: { method: HttpMethod; path: string; mapping: unknown; filters?: unknown },
  ): Promise<Feed> {
    if (kind !== 'products') throw AppException.validation('Coming soon.');
    let mapping: FieldMapping;
    try {
      mapping = normaliseMapping(input.mapping);
      feedUrl((await this.platformRow(platformId)).base_url, input.path);
    } catch (e) {
      throw AppException.validation((e as Error).message);
    }
    const path = input.path.trim();
    if (path.length > 500) throw AppException.validation('Path is too long.');
    const filters = normaliseFilters(input.filters);
    const setFilters = input.filters
      ? Prisma.sql`, filters_json = ${filterTag(filters) ? JSON.stringify(filters) : null}`
      : Prisma.empty;
    await this.db.$executeRaw`
      UPDATE custom_platform_feeds
         SET method = ${input.method}, path = ${path}, mapping_json = ${JSON.stringify(mapping)}${setFilters}
       WHERE platform_id = ${platformId} AND kind = ${kind}`;
    await this.reconcileEnabled(platformId);
    return this.feed(platformId, kind);
  }

  /** Turns off every feed of a platform whose config no longer matches its test. */
  private async reconcileEnabled(platformId: number): Promise<void> {
    const p = await this.platformRow(platformId);
    const feeds = await this.db.$queryRaw<FeedRow[]>`
      SELECT id, platform_id, kind, method, path, mapping_json, filters_json, tested_hash, tested_at,
             enabled, last_run_at, last_run_ok
        FROM custom_platform_feeds WHERE platform_id = ${platformId} AND enabled = 1`;
    for (const f of feeds) {
      if (!this.toFeed(p, f).tested) {
        await this.db.$executeRaw`UPDATE custom_platform_feeds SET enabled = 0 WHERE id = ${f.id}`;
      }
    }
  }

  async setEnabled(platformId: number, kind: FeedKind, enabled: boolean): Promise<Feed> {
    const f = await this.feed(platformId, kind);
    if (enabled && !f.tested)
      throw AppException.validation('Run a successful test request with the current settings first.', {
        rule: 'custom_platform_untested',
      });
    const p = await this.platformRow(platformId);
    const hash = this.hashOf(p, f);
    // Conditional: refuses if the config changed between the read and here.
    const n = await this.db.$executeRaw`
      UPDATE custom_platform_feeds SET enabled = ${enabled ? 1 : 0}
       WHERE id = ${f.id} AND (${enabled ? 0 : 1} = 1 OR tested_hash = ${hash})`;
    if (n === 0) throw AppException.conflict('Settings changed — test again.');
    return this.feed(platformId, kind);
  }

  // ── preview / test / push ─────────────────────────────────────────────────

  /** What would be sent with `filters` (not saved yet), or with the saved ones. */
  async preview(
    platformId: number,
    filters?: unknown,
  ): Promise<{ product: CanonicalProduct | null; body: unknown; total: number; samples: CanonicalProduct[] }> {
    const p = await this.platformRow(platformId);
    const f = this.toFeed(p, await this.feedRow(platformId, 'products'));
    const scope = this.scopeOf(p, filters ? normaliseFilters(filters) : f.filters);
    const [samples, total] = await Promise.all([
      this.source.sample(scope, CustomPlatformService.SAMPLE_SIZE),
      this.source.count(scope),
    ]);
    const product = samples[0] ?? null;
    return { product, body: product ? buildBody([product], f.mapping) : null, total, samples };
  }

  /** Choices for the country and category filters. */
  async filterOptions(): Promise<{
    countries: { value: string; label: string }[];
    categories: { value: string; label: string }[];
  }> {
    const [countries, categories] = await Promise.all([
      this.db.country.findMany({ where: { active: true }, orderBy: { nameEn: 'asc' }, select: { code: true, nameEn: true } }),
      this.db.category.findMany({ where: { deletedAt: null }, orderBy: { nameEn: 'asc' }, select: { id: true, nameEn: true } }),
    ]);
    return {
      countries: countries.map((c) => ({ value: c.code, label: c.nameEn })),
      categories: categories.map((c) => ({ value: String(c.id), label: c.nameEn })),
    };
  }

  /** Sends ONE product. Success stamps the config hash → may be enabled. */
  async test(platformId: number): Promise<{ run: Run; feed: Feed }> {
    const p = await this.platformRow(platformId);
    const row = await this.feedRow(platformId, 'products');
    const f = this.toFeed(p, row);
    const [product] = await this.source.sample(this.scopeOf(p, f.filters), 1);
    if (!product) throw AppException.validation('No product matches the filters, so there is nothing to test with.');
    const body = JSON.stringify(buildBody([product], f.mapping));
    const res = await this.send(p, f, body, CustomPlatformService.TEST_TIMEOUT_MS, 1);
    const run = await this.logRun(f.id, 'test', [product], Buffer.byteLength(body), res, body);
    if (res.ok) {
      const hash = this.hashOf(p, f);
      await this.db.$executeRaw`
        UPDATE custom_platform_feeds SET tested_hash = ${hash}, tested_at = NOW() WHERE id = ${f.id}`;
    }
    return { run, feed: await this.feed(platformId, 'products') };
  }

  /** The daily push: every product that changed since the last accepted push, 50 per request. */
  async pushAll(feedId: number, manual = false): Promise<Run | null> {
    // One push per feed at a time (cron + manual button share this guard).
    if (this.pushing.has(feedId)) return null;
    this.pushing.add(feedId);
    try {
      return await this.doPush(feedId, manual);
    } finally {
      this.pushing.delete(feedId);
    }
  }

  isPushing(feedId: number): boolean {
    return this.pushing.has(feedId);
  }

  /** Manual "Push now": same delta push as the cron, started in the background. */
  async pushNow(platformId: number): Promise<void> {
    const p = await this.platformRow(platformId);
    const f = this.toFeed(p, await this.feedRow(platformId, 'products'));
    if (!f.tested)
      throw AppException.validation('Run a successful test request with the current settings first.', {
        rule: 'custom_platform_untested',
      });
    if (this.pushing.has(f.id)) throw AppException.conflict('A push is already running for this store.');
    void this.pushAll(f.id, true).catch((e) =>
      this.logger.error(`custom platform feed ${f.id} manual push crashed: ${(e as Error).message}`),
    );
  }

  private async doPush(feedId: number, manual: boolean): Promise<Run | null> {
    const rows = await this.db.$queryRaw<(FeedRow & { deleted_at: Date | null })[]>`
      SELECT f.id, f.platform_id, f.kind, f.method, f.path, f.mapping_json, f.filters_json, f.tested_hash,
             f.tested_at, f.enabled, f.last_run_at, f.last_run_ok, p.deleted_at
        FROM custom_platform_feeds f JOIN custom_platforms p ON p.id = f.platform_id
       WHERE f.id = ${feedId}`;
    const row = rows[0];
    if (!row || row.deleted_at || (!manual && !truthy(row.enabled))) return null;
    const p = await this.platformRow(Number(row.platform_id));
    const f = this.toFeed(p, row);
    if (!f.tested) {
      await this.db.$executeRaw`UPDATE custom_platform_feeds SET enabled = 0 WHERE id = ${f.id}`;
      return null;
    }
    const all = await this.source.all(this.scopeOf(p, f.filters));
    // Delta: only products whose mapped payload differs from what the other side
    // last accepted. No stored rows for this feed = first push = everything.
    const prev = await this.pushedHashes(f.id);
    // The fields added after release (countries / currency / variants) must NEVER make
    // a product look changed by themselves — adding them once re-sent the whole catalogue.
    // A product is unchanged when its stored hash equals the hash WITHOUT those fields
    // (what every feed stored before they existed) or WITH them (what a push made after
    // the release stored). New hashes are stored without them.
    const base: FieldMapping = {
      ...f.mapping,
      product: { ...f.mapping.product, ...Object.fromEntries(ADDED_PRODUCT_FIELDS.map((k) => [k, ''])) },
      sku: { ...f.mapping.sku, ...Object.fromEntries(ADDED_SKU_FIELDS.map((k) => [k, ''])) },
    };
    const sha = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex');
    // The filters are part of the hash: changing them sends every matching product again.
    const tag = filterTag(f.filters);
    const hashes = new Map<number, string>();
    const changed = all.filter((prod) => {
      const old = prev.get(Number(prod.id));
      if (!passesAvailability(prod.stock, f.filters, old)) return false;
      const h = tagHash(tag, sha(mapProduct(prod, base)));
      hashes.set(Number(prod.id), h);
      return old !== h && old !== tagHash(tag, sha(mapProduct(prod, f.mapping)));
    });
    if (changed.length === 0) {
      return this.logRun(f.id, 'cron', [], 0, {
        ok: true, status: null, attempts: 0, durationMs: 0, excerpt: null, error: null,
      });
    }
    // Receivers cap a call at BATCH_SIZE products: send the delta in sequential
    // batches (never parallel — this loop plus the cron's one-feed-at-a-time loop is
    // the queue, so two stores integrating in the same second never fan out at once).
    // Each accepted batch is remembered immediately; the first rejected batch stops
    // the run and the rest of the delta goes out on the next push.
    let last: Run | null = null;
    for (let i = 0; i < changed.length; i += CustomPlatformService.BATCH_SIZE) {
      if (i > 0) await new Promise((r) => setTimeout(r, CustomPlatformService.BATCH_GAP_MS));
      const batch = changed.slice(i, i + CustomPlatformService.BATCH_SIZE);
      const body = JSON.stringify(buildBody(batch, f.mapping));
      const res = await this.send(p, f, body, CustomPlatformService.PUSH_TIMEOUT_MS, CustomPlatformService.MAX_ATTEMPTS);
      if (res.ok) await this.rememberPushed(f.id, batch.map((c) => [Number(c.id), hashes.get(Number(c.id))!]));
      last = await this.logRun(f.id, 'cron', batch, Buffer.byteLength(body), res, body);
      if (!res.ok) break;
    }
    return last;
  }

  private async pushedHashes(feedId: number): Promise<Map<number, string>> {
    const rows = await this.db.$queryRaw<{ product_id: number; payload_hash: string }[]>`
      SELECT product_id, payload_hash FROM custom_platform_pushed WHERE feed_id = ${feedId}`;
    return new Map(rows.map((r) => [Number(r.product_id), r.payload_hash]));
  }

  private async rememberPushed(feedId: number, rows: Array<[number, string]>): Promise<void> {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await this.db.$executeRaw`
        INSERT INTO custom_platform_pushed (feed_id, product_id, payload_hash)
        VALUES ${Prisma.join(chunk.map(([id, h]) => Prisma.sql`(${feedId}, ${id}, ${h})`))}
        ON DUPLICATE KEY UPDATE payload_hash = VALUES(payload_hash)`;
    }
  }

  /** One authenticated JSON call to a platform (used by the order-status webhook). */
  async sendOnce(platformId: number, method: HttpMethod, path: string, body: string): Promise<SendResult> {
    const p = await this.platformRow(platformId);
    return this.send(p, { url: feedUrl(p.base_url, path), method }, body, CustomPlatformService.TEST_TIMEOUT_MS, 1);
  }

  /** Per-store HMAC secret, derived from SECRETS_KEY — never stored. Receivers verify with it. */
  signingSecretFor(platformId: number | bigint): string {
    return `whsec_${deriveSecret(`custom-platform-sign-v1:${platformId}`)}`;
  }

  async signingSecret(platformId: number): Promise<string> {
    await this.platformRow(platformId); // 404s if missing
    return this.signingSecretFor(platformId);
  }

  private async send(
    p: PlatformRow,
    f: { url: string; method: HttpMethod },
    body: string,
    timeoutMs: number,
    maxAttempts: number,
  ): Promise<SendResult> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    for (const h of this.headersOf(p)) headers[h.key] = h.value;
    // Set AFTER the merchant's own headers so they can never override the signature.
    const ts = String(Math.floor(Date.now() / 1000));
    headers[TIMESTAMP_HEADER] = ts;
    headers[SIGNATURE_HEADER] = signBody(this.signingSecretFor(p.id), ts, body);
    const started = Date.now();
    let last: SendResult = { ok: false, status: null, attempts: 0, durationMs: 0, excerpt: null, error: null };
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const res = await safeRequest(f.url, { method: f.method, headers, body, signal: ctl.signal });
        const text = res.text;
        last = {
          ok: res.status >= 200 && res.status < 300,
          status: res.status,
          attempts: attempt,
          durationMs: Date.now() - started,
          excerpt: text || null,
          error: res.status >= 200 && res.status < 300 ? null : `HTTP ${res.status}`,
        };
        // 4xx (except 408/429) is their verdict on our body — retrying won't change it.
        const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
        if (last.ok || !retryable) return last;
      } catch (e) {
        const err = e as Error;
        last = {
          ok: false,
          status: null,
          attempts: attempt,
          durationMs: Date.now() - started,
          excerpt: null,
          error: err.name === 'AbortError' ? `Timed out after ${timeoutMs / 1000}s` : err.message.slice(0, 1000),
        };
      } finally {
        clearTimeout(t);
      }
      if (attempt < maxAttempts) await new Promise((r) => setTimeout(r, [5_000, 30_000][attempt - 1] ?? 60_000));
    }
    return last;
  }

  private async logRun(
    feedId: number,
    trigger: 'cron' | 'test',
    products: CanonicalProduct[],
    bytes: number,
    r: SendResult,
    body?: string,
  ): Promise<Run> {
    const skuCount = products.reduce((n, p) => n + p.skus.length, 0);
    await this.db.$executeRaw`
      INSERT INTO custom_platform_runs
        (feed_id, \`trigger\`, product_count, sku_count, payload_bytes, attempts, http_status,
         ok, duration_ms, response_excerpt, error)
      VALUES (${feedId}, ${trigger}, ${products.length}, ${skuCount}, ${bytes}, ${r.attempts},
              ${r.status}, ${r.ok ? 1 : 0}, ${r.durationMs}, ${r.excerpt}, ${r.error})`;
    await this.db.$executeRaw`
      UPDATE custom_platform_feeds SET last_run_at = NOW(), last_run_ok = ${r.ok ? 1 : 0} WHERE id = ${feedId}`;
    const level = r.ok ? 'log' : 'warn';
    this.logger[level](
      `custom platform feed ${feedId} ${trigger}: ${r.ok ? 'OK' : 'FAILED'} status=${r.status ?? '-'} ` +
        `products=${products.length} bytes=${bytes} attempts=${r.attempts}${r.error ? ` error=${r.error}` : ''}`,
    );
    const run = (await this.runs(feedId, 1))[0];
    if (body === undefined) return run;
    await this.keepPayload(run, feedId, body);
    return { ...run, hasPayload: true };
  }

  /**
   * Keeps the exact body that went out, in two places: the DB (gzip, powers the
   * dashboard "Download") and a readable file under logs/custom-platform/ for
   * anyone reading from the server. Never throws — losing the audit copy must not
   * turn a successful push into a failed one.
   */
  private async keepPayload(run: Run, feedId: number, body: string): Promise<void> {
    try {
      await this.db.$executeRaw`
        INSERT INTO custom_platform_run_payloads (run_id, body_gzip)
        VALUES (${run.id}, ${gzipSync(Buffer.from(body, 'utf8'))})
        ON DUPLICATE KEY UPDATE body_gzip = VALUES(body_gzip)`;
    } catch (e) {
      this.logger.error(`custom platform run ${run.id} payload not stored in DB: ${(e as Error).message}`);
    }
    try {
      const at = new Date(run.createdAt);
      const pad = (n: number): string => String(n).padStart(2, '0');
      const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
      const dir = join(CustomPlatformService.PAYLOAD_DIR, `feed-${feedId}`, day);
      await mkdir(dir, { recursive: true });
      await writeFile(
        join(dir, `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}-run${run.id}-${run.trigger}.json`),
        body,
      );
    } catch (e) {
      this.logger.error(`custom platform run ${run.id} payload file not written: ${(e as Error).message}`);
    }
  }

  /** The stored request body of one run, or null when none was kept (old runs, empty days). */
  /** The merchant (users.id) that owns the store a feed belongs to, or null. */
  async ownerOfFeed(feedId: number): Promise<bigint | null> {
    const r = await this.db.$queryRaw<{ marketer_id: bigint | null }[]>`
      SELECT p.marketer_id FROM custom_platform_feeds f
        JOIN custom_platforms p ON p.id = f.platform_id
       WHERE f.id = ${feedId} AND p.deleted_at IS NULL`;
    return r[0]?.marketer_id ?? null;
  }

  async payloadOf(runId: number): Promise<{ body: string; feedId: number; createdAt: Date; trigger: string } | null> {
    const rows = await this.db.$queryRaw<{ body_gzip: Buffer; feed_id: number; created_at: Date; trigger: string }[]>`
      SELECT pl.body_gzip, r.feed_id, r.created_at, r.\`trigger\`
        FROM custom_platform_run_payloads pl JOIN custom_platform_runs r ON r.id = pl.run_id
       WHERE pl.run_id = ${runId}`;
    const r = rows[0];
    if (!r) return null;
    return {
      body: gunzipSync(r.body_gzip).toString('utf8'),
      feedId: Number(r.feed_id),
      createdAt: r.created_at,
      trigger: r.trigger,
    };
  }

  async runs(feedId: number, limit = 50): Promise<Run[]> {
    const rows = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT id, \`trigger\`, product_count, sku_count, payload_bytes, attempts, http_status, ok,
             duration_ms, response_excerpt, error, created_at,
             EXISTS (SELECT 1 FROM custom_platform_run_payloads pl WHERE pl.run_id = custom_platform_runs.id) AS has_payload
        FROM custom_platform_runs WHERE feed_id = ${feedId} ORDER BY id DESC LIMIT ${Math.min(limit, 200)}`;
    return rows.map((r) => ({
      id: Number(r.id),
      trigger: r.trigger as 'cron' | 'test',
      productCount: Number(r.product_count),
      skuCount: Number(r.sku_count),
      payloadBytes: Number(r.payload_bytes),
      attempts: Number(r.attempts),
      httpStatus: r.http_status === null ? null : Number(r.http_status),
      ok: truthy(r.ok),
      durationMs: Number(r.duration_ms),
      responseExcerpt: (r.response_excerpt as string | null) ?? null,
      hasPayload: truthy(r.has_payload),
      error: (r.error as string | null) ?? null,
      createdAt: r.created_at as Date,
    }));
  }
}
