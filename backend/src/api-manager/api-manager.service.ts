import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { AppException } from '../common/errors/app.exception';
import { AuthzService } from '../authz/authz.service';
import { CacheService } from '../cache/cache.service';
import { Locale } from '../catalog/catalog.models';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ApiAccessService } from '../api-access/api-access.service';
import { CustomPlatformService, type Platform } from '../custom-platform/custom-platform.service';
import { CustomPlatformHooks } from '../custom-platform/custom-platform.hooks';
import { IntegrationsService } from '../integrations/integrations.service';

/** One test request per store per tab per minute, for merchants. Admins are never limited. */
export const TEST_COOLDOWN_SEC = 60;
export type TestKind = 'products' | 'order' | 'status';

type HeaderIn = { key: string; value: string };

/**
 * API Manager — the MERCHANT's own view of API Access + Custom Platform.
 *
 * Every method takes the caller and derives the merchant from `me` (a merchant's
 * user id IS their `marketer_id`). Nothing accepts a merchant id from the client,
 * and every platform/integration id is ownership-checked first, answering
 * NOT FOUND for a stranger's id so the id space is not an oracle. Admin-only
 * actions (enable/disable, limits, unblock, feed on/off, push-all) are
 * deliberately NOT here — they stay on the staff resolvers.
 *
 * Cache policy: no cache. Cold, per-merchant page; every read hits an indexed row.
 */
@Injectable()
export class ApiManagerService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly access: ApiAccessService,
    private readonly platforms: CustomPlatformService,
    readonly hooks: CustomPlatformHooks,
    private readonly integrations: IntegrationsService,
  ) {}

  // ── scope helpers ──────────────────────────────────────────────────────────

  private async isStaff(me: bigint): Promise<boolean> {
    return this.authz.hasAll(me, ['api-access.manage']);
  }

  /** My live key id, or null. */
  private async keyId(me: bigint): Promise<bigint | null> {
    const r = await this.db.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM api_access_keys WHERE merchant_id = ${me} AND deleted_at IS NULL LIMIT 1`;
    return r[0]?.id ?? null;
  }

  private async myStoreId(me: bigint): Promise<number | null> {
    const r = await this.db.$queryRaw<{ id: number }[]>`
      SELECT id FROM custom_platforms WHERE marketer_id = ${me} AND deleted_at IS NULL ORDER BY id LIMIT 1`;
    return r[0] ? Number(r[0].id) : null;
  }

  /** Throws NOT FOUND unless the platform is mine. */
  async assertMine(me: bigint, platformId: number): Promise<void> {
    const r = await this.db.$queryRaw<{ id: number }[]>`
      SELECT id FROM custom_platforms
       WHERE id = ${platformId} AND marketer_id = ${me} AND deleted_at IS NULL`;
    if (!r[0]) throw AppException.notFound('Platform not found');
  }

  /**
   * Merchant cooldown. SET NX with a TTL is atomic: two simultaneous clicks cannot
   * both pass. Redis down ⇒ setNx fails open to "allowed"? No — we fail CLOSED here
   * is not needed (a test request is harmless), so a cache error simply propagates.
   */
  async cooldown(me: bigint, kind: TestKind, scopeId: string | number): Promise<void> {
    if (await this.isStaff(me)) return;
    const ok = await this.cache.setNx(`apimgr:test:${kind}:${scopeId}`, '1', TEST_COOLDOWN_SEC);
    if (!ok) {
      throw AppException.validation(
        `You can send one test request per minute. Please wait ${TEST_COOLDOWN_SEC} seconds and try again.`,
      );
    }
  }

  // ── overview / key ─────────────────────────────────────────────────────────

  async overview(me: bigint) {
    const id = await this.keyId(me);
    const page = id
      ? await this.access.list({ page: 1, perPage: 5, search: String(me), dir: 'desc' })
      : null;
    const key = page?.rows.find((r) => r.merchantId === String(me)) ?? null;
    const storeId = await this.myStoreId(me);
    const store = storeId ? await this.platforms.get(storeId) : null;
    return { key, store };
  }

  async regenerateKey(me: bigint): Promise<{ id: string; key: string }> {
    const id = await this.keyId(me);
    if (!id) throw AppException.notFound('You have no API key.');
    return this.access.regenerate(id, me);
  }

  /** Call log of MY key only. */
  async logs(me: bigint, page: number, perPage: number, status?: number | null) {
    const id = await this.keyId(me);
    if (!id) throw AppException.notFound('You have no API key.');
    return this.access.logs(id, page, perPage, status);
  }

  async deleteKey(me: bigint): Promise<void> {
    const id = await this.keyId(me);
    if (!id) throw AppException.notFound('You have no API key.');
    await this.access.remove(id, me);
  }

  // ── store (ONE per merchant, ever) ─────────────────────────────────────────

  async saveStore(
    me: bigint,
    i: { name: string; baseUrl: string; headers: HeaderIn[] },
  ): Promise<Platform> {
    // Serialise first-time creation so a double-click cannot create two stores.
    const lock = await this.cache.setNx(`apimgr:create:${me}`, '1', 10);
    if (!lock) throw AppException.conflict('Your store is already being saved. Wait a moment.');
    const existing = await this.myStoreId(me);
    const keep = existing ? (await this.platforms.get(existing)).locale : Locale.en;
    return this.platforms.save(
      {
        id: existing ?? undefined,
        name: i.name,
        baseUrl: i.baseUrl,
        locale: keep,
        marketerId: String(me),
        headers: i.headers,
      },
      me,
    );
  }

  async deleteStore(me: bigint, platformId: number): Promise<void> {
    await this.assertMine(me, platformId);
    await this.platforms.remove(platformId);
  }

  async signingSecret(me: bigint, platformId: number): Promise<string> {
    await this.assertMine(me, platformId);
    return this.platforms.signingSecret(platformId);
  }

  // ── feed / hook (read + test only) ─────────────────────────────────────────

  async feed(me: bigint, platformId: number) {
    await this.assertMine(me, platformId);
    return this.platforms.feed(platformId, 'products');
  }

  async testProducts(me: bigint, platformId: number) {
    await this.assertMine(me, platformId);
    await this.cooldown(me, 'products', platformId);
    return this.platforms.test(platformId);
  }

  async saveFeed(me: bigint, platformId: number, i: { method: 'POST' | 'PUT' | 'PATCH'; path: string; mapping: unknown; filters?: unknown }) {
    await this.assertMine(me, platformId);
    return this.platforms.saveFeed(platformId, 'products', i);
  }

  async preview(me: bigint, platformId: number, filters?: unknown) {
    await this.assertMine(me, platformId);
    return this.platforms.preview(platformId, filters);
  }

  filterOptions() {
    return this.platforms.filterOptions();
  }

  async runs(me: bigint, platformId: number, limit: number) {
    await this.assertMine(me, platformId);
    const f = await this.platforms.feed(platformId, 'products');
    return this.platforms.runs(f.id, limit);
  }

  async saveHook(me: bigint, platformId: number, i: { method: 'POST' | 'PUT' | 'PATCH'; path: string }) {
    await this.assertMine(me, platformId);
    return this.hooks.save(platformId, i);
  }

  async hook(me: bigint, platformId: number) {
    await this.assertMine(me, platformId);
    return this.hooks.get(platformId);
  }

  async testHook(me: bigint, platformId: number, body?: string | null) {
    await this.assertMine(me, platformId);
    await this.cooldown(me, 'status', platformId);
    return this.hooks.test(platformId, body);
  }

  async deliveries(me: bigint, platformId: number, limit: number) {
    await this.assertMine(me, platformId);
    return this.hooks.deliveries(platformId, limit);
  }

  // ── Insert Order: send a test order through the REAL custom door ───────────

  /**
   * POSTs `bodyJson` to this server's own `/webhook/custom/:id?t=<token>` exactly
   * as the merchant's system would (signed when a signing secret is given), so the
   * token, signature, mapping, dedup and ingest rules are all really exercised.
   * Ownership comes from `IntegrationsService.detail` (not-found for a stranger).
   * The token / secret are used for this one request and never stored or logged.
   */
  async sendTestOrder(
    me: bigint,
    a: { integrationId: string; token: string; signingSecret?: string | null; bodyJson: string },
  ): Promise<{ ok: boolean; httpStatus: number | null; response: string | null; error: string | null }> {
    const d = await this.integrations.detail(a.integrationId, me);
    if (String(d.integration.type) !== 'custom') {
      throw AppException.validation('Only Custom integrations can receive an API test order.');
    }
    let body: string;
    try {
      body = JSON.stringify(JSON.parse(a.bodyJson));
    } catch {
      throw AppException.validation('The payload is not valid JSON.');
    }
    if (body.length > 100_000) throw AppException.validation('The payload is too large.');
    if (!/^[A-Za-z0-9_-]{8,200}$/.test(a.token)) throw AppException.validation('The token looks invalid.');

    await this.cooldown(me, 'order', a.integrationId);

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (a.signingSecret) {
      const ts = String(Math.floor(Date.now() / 1000));
      headers['X-Timestamp'] = ts;
      headers['X-Signature'] = createHmac('sha256', a.signingSecret).update(`${ts}.${body}`).digest('hex');
    }
    const port = process.env.PORT ?? '4000';
    const url = `http://127.0.0.1:${port}/webhook/custom/${encodeURIComponent(a.integrationId)}?t=${encodeURIComponent(a.token)}`;
    try {
      const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
      const text = (await res.text()).slice(0, 2000);
      return { ok: res.ok, httpStatus: res.status, response: text, error: res.ok ? null : `HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, httpStatus: null, response: null, error: (e as Error).message };
    }
  }
}
