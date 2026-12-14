import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CustomPlatformService, type HttpMethod, type SendResult } from './custom-platform.service';
import { feedUrl } from './custom-platform.mapping';

/**
 * The order-status webhook body. FIXED — the integration is English-only and the
 * outside platform gets exactly these four keys, for EVERY status change:
 *   reference     our order id
 *   ext_reference their own order number (null when the order has none)
 *   status_from   the status it left   (our raw status name)
 *   status_to     the status it entered
 */
export interface HookBody {
  reference: string;
  ext_reference: string | null;
  status_from: string;
  status_to: string;
}

export interface Hook {
  platformId: number;
  marketerId: string;
  method: HttpMethod;
  path: string;
  url: string;
  enabled: boolean;
  /** The current settings are the ones that passed the last test request. */
  tested: boolean;
  testedAt: Date | null;
  pending: number;
  dead: number;
  /** What the test request sends. */
  sample: HookBody;
}

export interface Delivery {
  id: number;
  orderId: string;
  statusFrom: string;
  status: string;
  state: 'pending' | 'done' | 'dead';
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  payloadJson: string | null;
  createdAt: Date;
}

export const SAMPLE_BODY: HookBody = {
  reference: 'TEST',
  ext_reference: 'TEST-EXT',
  status_from: 'pending',
  status_to: 'confirmed',
};

/** Minutes to wait after failed attempt 1, 2, 3…; dead after MAX_ATTEMPTS. */
const BACKOFF_MIN = [1, 5, 30, 120, 360, 720, 1440];
const MAX_ATTEMPTS = 8;

export function buildHookBody(o: {
  orderId: string;
  extReference: string | null;
  from: string;
  to: string;
}): HookBody {
  return { reference: o.orderId, ext_reference: o.extReference || null, status_from: o.from, status_to: o.to };
}

interface HookRow {
  id: number;
  platform_id: number;
  marketer_id: bigint | null;
  method: HttpMethod;
  path: string;
  enabled: number | boolean;
  tested_hash: string | null;
  tested_at: Date | null;
  cursor_id: bigint;
}

function assertJsonObject(text: string): void {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    v = null;
  }
  if (text.length > 4000 || typeof v !== 'object' || v === null || Array.isArray(v))
    throw AppException.validation('The test body must be a JSON object of at most 4000 characters.');
}

const truthy = (v: unknown): boolean => v === true || Number(v) === 1;

/**
 * Order-status webhook for a Custom Platform. It only READS orders: it never
 * writes an order, stock or report row. Status changes are found in
 * `activity_log` by cursor (committed rows only), queued, and delivered with
 * backoff. If anything here breaks, orders carry on untouched.
 *
 * CACHE POLICY: none — a handful of admin rows plus a queue; every read must
 * be current and runs off the request path.
 */
@Injectable()
export class CustomPlatformHooks implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CustomPlatformHooks.name);
  private static readonly TICK_MS = 15_000;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly platforms: CustomPlatformService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), CustomPlatformHooks.TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ── config ────────────────────────────────────────────────────────────────

  private async row(platformId: number): Promise<HookRow | null> {
    const r = await this.db.$queryRaw<HookRow[]>`
      SELECT w.id, w.platform_id, p.marketer_id, w.method, w.path, w.enabled, w.tested_hash, w.tested_at, w.cursor_id
        FROM custom_platform_webhooks w
        JOIN custom_platforms p ON p.id = w.platform_id
       WHERE w.platform_id = ${platformId}`;
    return r[0] ?? null;
  }

  private currentHash(platformId: number, method: string, path: string): Promise<string> {
    return this.platforms.fingerprint(platformId, ['webhook', method, path]);
  }

  async get(platformId: number): Promise<Hook> {
    const p = await this.platforms.get(platformId); // 404s if missing
    const r = await this.row(platformId);
    if (!r) {
      return {
        platformId,
        marketerId: p.marketerId ?? '',
        method: 'POST',
        path: '',
        url: feedUrl(p.baseUrl, ''),
        enabled: false,
        tested: false,
        testedAt: null,
        pending: 0,
        dead: 0,
        sample: SAMPLE_BODY,
      };
    }
    const c = await this.db.$queryRaw<{ state: string; n: bigint }[]>`
      SELECT state, COUNT(*) AS n FROM custom_platform_hook_queue
       WHERE webhook_id = ${r.id} AND state IN ('pending','dead') GROUP BY state`;
    const n = (s: string): number => Number(c.find((x) => x.state === s)?.n ?? 0);
    const tested = !!r.tested_hash && r.tested_hash === (await this.currentHash(platformId, r.method, r.path));
    return {
      platformId,
      marketerId: p.marketerId ?? '',
      method: r.method,
      path: r.path,
      url: feedUrl(p.baseUrl, r.path),
      enabled: truthy(r.enabled) && tested,
      tested,
      testedAt: r.tested_at,
      pending: n('pending'),
      dead: n('dead'),
      sample: SAMPLE_BODY,
    };
  }

  async save(platformId: number, input: { method: HttpMethod; path: string }): Promise<Hook> {
    const p = await this.platforms.get(platformId);
    try {
      feedUrl(p.baseUrl, input.path);
    } catch (e) {
      throw AppException.validation((e as Error).message);
    }
    if (!p.marketerId) throw AppException.validation('Link this store to a merchant first (Edit store).');
    const path = input.path.trim().slice(0, 500);
    const old = await this.row(platformId);
    const changed = !old || old.method !== input.method || old.path !== path;
    await this.db.$executeRaw`
      INSERT INTO custom_platform_webhooks (platform_id, marketer_id, method, path, config_json)
      VALUES (${platformId}, ${BigInt(p.marketerId)}, ${input.method}, ${path}, JSON_OBJECT())
      ON DUPLICATE KEY UPDATE marketer_id = VALUES(marketer_id), method = VALUES(method), path = VALUES(path),
        enabled = IF(${changed ? 1 : 0} = 1, 0, enabled)`;
    return this.get(platformId);
  }

  /** ONE test request (the caller's edited JSON, else the sample). Success stamps the config hash → may be enabled. */
  async test(platformId: number, body?: string | null): Promise<{ hook: Hook; result: SendResult; sent: string }> {
    const sent = body?.trim() || JSON.stringify(SAMPLE_BODY);
    assertJsonObject(sent);
    const r = await this.row(platformId);
    if (!r) throw AppException.validation('Save the webhook endpoint first.');
    const result = await this.platforms.sendOnce(platformId, r.method, r.path, sent);
    if (result.ok) {
      const h = await this.currentHash(platformId, r.method, r.path);
      await this.db.$executeRaw`
        UPDATE custom_platform_webhooks SET tested_hash = ${h}, tested_at = NOW() WHERE id = ${r.id}`;
    }
    return { hook: await this.get(platformId), result, sent };
  }

  async setEnabled(platformId: number, enabled: boolean): Promise<Hook> {
    const r = await this.row(platformId);
    if (!r) throw AppException.validation('Save the webhook endpoint first.');
    if (enabled) {
      const hash = await this.currentHash(platformId, r.method, r.path);
      if (r.tested_hash !== hash)
        throw AppException.validation('Send a successful test request with the current settings first.', {
          rule: 'custom_platform_untested',
        });
      // Start from NOW: never replay old status changes to the outside platform.
      const m = await this.db.$queryRaw<{ m: bigint | null }[]>`SELECT MAX(id) AS m FROM activity_log`;
      await this.db.$executeRaw`
        UPDATE custom_platform_webhooks SET enabled = 1, cursor_id = ${m[0]?.m ?? 0}
         WHERE id = ${r.id} AND tested_hash = ${hash}`;
    } else {
      await this.db.$executeRaw`UPDATE custom_platform_webhooks SET enabled = 0 WHERE id = ${r.id}`;
    }
    return this.get(platformId);
  }

  async deliveries(platformId: number, limit = 50): Promise<Delivery[]> {
    const r = await this.row(platformId);
    if (!r) return [];
    const rows = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT id, order_id, status, state, attempts, http_status, last_error, created_at, body_json,
             JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.status_from')) AS status_from
        FROM custom_platform_hook_queue WHERE webhook_id = ${r.id}
       ORDER BY id DESC LIMIT ${Math.min(limit, 200)}`;
    return rows.map((x) => ({
      id: Number(x.id),
      orderId: String(x.order_id),
      statusFrom: String(x.status_from ?? ''),
      status: String(x.status),
      state: x.state as Delivery['state'],
      attempts: Number(x.attempts),
      httpStatus: x.http_status === null ? null : Number(x.http_status),
      error: (x.last_error as string | null) ?? null,
      payloadJson: x.body_json == null ? null : typeof x.body_json === 'string' ? x.body_json : JSON.stringify(x.body_json),
      createdAt: x.created_at as Date,
    }));
  }

  // ── worker ────────────────────────────────────────────────────────────────

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const hooks = await this.db.$queryRaw<HookRow[]>`
        SELECT w.id, w.platform_id, p.marketer_id, w.method, w.path, w.enabled, w.tested_hash, w.tested_at, w.cursor_id
          FROM custom_platform_webhooks w
          JOIN custom_platforms p ON p.id = w.platform_id AND p.deleted_at IS NULL
         WHERE w.enabled = 1 AND p.marketer_id IS NOT NULL`;
      for (const h of hooks) {
        try {
          // URL / credentials / endpoint changed since the test → switch off, never send untested.
          const hash = await this.currentHash(Number(h.platform_id), h.method, h.path);
          if (h.tested_hash !== hash) {
            await this.db.$executeRaw`UPDATE custom_platform_webhooks SET enabled = 0 WHERE id = ${h.id}`;
            continue;
          }
          await this.discover(h);
          await this.deliver(h);
        } catch (e) {
          this.logger.warn(`webhook ${h.id} tick failed (orders unaffected): ${(e as Error).message}`);
        }
      }
      await this.db.$executeRaw`
        DELETE FROM custom_platform_hook_queue
         WHERE state <> 'pending' AND created_at < NOW() - INTERVAL 30 DAY LIMIT 5000`;
    } catch (e) {
      this.logger.warn(`webhook tick failed (orders unaffected): ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /** New status-change rows after the cursor → queue those of OUR merchant, EVERY status. */
  private async discover(h: HookRow): Promise<void> {
    const events = await this.db.$queryRaw<{ id: bigint; entity_id: string; diff_json: string | null }[]>`
      SELECT id, entity_id, diff_json FROM activity_log
       WHERE id > ${h.cursor_id} AND occurred_at >= NOW() - INTERVAL 2 DAY
         AND action IN ('order.status_changed', 'order.reset', 'order.refunded') AND entity_type = 'order'
       ORDER BY id LIMIT 500`;
    if (events.length === 0) return;
    const ids = [
      ...new Set(events.map((e) => e.entity_id).filter((x) => /^\d+$/.test(x))),
    ].map((x) => BigInt(x));
    const mine = new Map<string, string | null>();
    if (ids.length) {
      const os = await this.db.$queryRaw<{ id: bigint; reference: string | null }[]>`
        SELECT id, reference FROM orders
         WHERE id IN (${Prisma.join(ids)}) AND merchant_id = ${h.marketer_id}`;
      for (const o of os) mine.set(String(o.id), o.reference);
    }
    for (const e of events) {
      if (!mine.has(e.entity_id)) continue;
      let from: string | undefined;
      let to: string | undefined;
      try {
        const st = (JSON.parse(e.diff_json ?? '{}') as { status?: [string | null, string | null] }).status;
        from = st?.[0] ?? undefined;
        to = st?.[1] ?? undefined;
      } catch {
        /* malformed diff: skip */
      }
      if (!from || !to || from === to) continue;
      const body = buildHookBody({
        orderId: e.entity_id,
        extReference: mine.get(e.entity_id) ?? null,
        from,
        to,
      });
      await this.db.$executeRaw`
        INSERT IGNORE INTO custom_platform_hook_queue (webhook_id, activity_id, order_id, status, body_json)
        VALUES (${h.id}, ${e.id}, ${BigInt(e.entity_id)}, ${to}, ${JSON.stringify(body)})`;
    }
    // Advance only after the batch is queued; a crash re-reads and INSERT IGNORE dedupes.
    const last = events[events.length - 1].id;
    await this.db.$executeRaw`
      UPDATE custom_platform_webhooks SET cursor_id = ${last} WHERE id = ${h.id} AND cursor_id < ${last}`;
  }

  private async deliver(h: HookRow): Promise<void> {
    const due = await this.db.$queryRaw<{ id: bigint; attempts: number; body_json: unknown }[]>`
      SELECT id, attempts, body_json FROM custom_platform_hook_queue
       WHERE webhook_id = ${h.id} AND state = 'pending' AND next_at <= NOW()
       ORDER BY id LIMIT 50`;
    for (const q of due) {
      // Claim: pushes next_at out first so a second replica skips it.
      const claimed = await this.db.$executeRaw`
        UPDATE custom_platform_hook_queue SET next_at = NOW() + INTERVAL 5 MINUTE
         WHERE id = ${q.id} AND state = 'pending' AND next_at <= NOW()`;
      if (claimed === 0) continue;
      const body = typeof q.body_json === 'string' ? q.body_json : JSON.stringify(q.body_json);
      const res = await this.platforms.sendOnce(Number(h.platform_id), h.method, h.path, body);
      const attempts = Number(q.attempts) + 1;
      // Keep the endpoint's own answer (first part) so a 500 can be diagnosed from the dashboard.
      const detail = [res.error, res.excerpt ? `response: ${res.excerpt}` : null]
        .filter(Boolean).join(' | ').slice(0, 990) || null;
      if (res.ok) {
        await this.db.$executeRaw`
          UPDATE custom_platform_hook_queue SET state = 'done', attempts = ${attempts},
                 http_status = ${res.status}, last_error = NULL, done_at = NOW() WHERE id = ${q.id}`;
        continue;
      }
      const permanent =
        res.status !== null && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429;
      if (permanent || attempts >= MAX_ATTEMPTS) {
        await this.db.$executeRaw`
          UPDATE custom_platform_hook_queue SET state = 'dead', attempts = ${attempts},
                 http_status = ${res.status}, last_error = ${detail} WHERE id = ${q.id}`;
      } else {
        const mins = BACKOFF_MIN[attempts - 1] ?? 1440;
        await this.db.$executeRaw`
          UPDATE custom_platform_hook_queue SET attempts = ${attempts}, http_status = ${res.status},
                 last_error = ${detail}, next_at = NOW() + INTERVAL ${mins} MINUTE WHERE id = ${q.id}`;
      }
    }
  }
}
