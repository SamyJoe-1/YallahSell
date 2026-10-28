import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CustomPlatformService, type HttpMethod } from './custom-platform.service';
import { feedUrl } from './custom-platform.mapping';

export interface HookConfig {
  /** Key the order object sits under; blank = body is the object itself. */
  wrapper: string;
  /** our field → THEIR key (blank = not sent). */
  keys: { orderNumber: string; orderId: string; status: string; statusAr: string };
  /** our order status → what to tell them. A status not listed is never sent. */
  statusMap: Record<string, { code: string; ar: string }>;
}

export interface Hook {
  id: number;
  platformId: number;
  marketerId: string;
  method: HttpMethod;
  path: string;
  url: string;
  config: HookConfig;
  enabled: boolean;
  pending: number;
  dead: number;
}

export interface Delivery {
  id: number;
  orderId: string;
  status: string;
  state: 'pending' | 'done' | 'dead';
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  createdAt: Date;
}

export const OUR_STATUSES = [
  'pending',
  'processing',
  'no_answer',
  'duplicated',
  'cancelled',
  'confirmed',
  'wfd',
  'dip',
  'delivered',
  'returned',
  'delayed',
] as const;

export const DEFAULT_HOOK_CONFIG: HookConfig = {
  wrapper: 'order',
  keys: {
    orderNumber: 'order_number',
    orderId: 'yallasell_order_id',
    status: 'status',
    statusAr: 'status_ar',
  },
  statusMap: {
    wfd: { code: 'preparing', ar: 'قيد التجهيز' },
    dip: { code: 'shipped', ar: 'تم الشحن' },
    delivered: { code: 'delivered', ar: 'تم التسليم' },
    returned: { code: 'returned', ar: 'مرتجع' },
    cancelled: { code: 'cancelled', ar: 'ملغي' },
  },
};

const KEY_RE = /^[A-Za-z0-9_\-$]+(\.[A-Za-z0-9_\-$]+)*$/;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);
/** Minutes to wait after failed attempt 1, 2, 3…; dead after MAX_ATTEMPTS. */
const BACKOFF_MIN = [1, 5, 30, 120, 360, 720, 1440];
const MAX_ATTEMPTS = 8;

function cleanKey(v: unknown, where: string): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return '';
  if (s.length > 120 || !KEY_RE.test(s) || s.split('.').some((p) => FORBIDDEN.has(p)))
    throw new Error(`"${where}" key "${s}" is invalid.`);
  return s;
}

export function normaliseHookConfig(raw: unknown): HookConfig {
  const r = (raw ?? {}) as Partial<{
    wrapper: unknown;
    keys: Record<string, unknown>;
    statusMap: Record<string, unknown>;
  }>;
  const keys = {
    orderNumber: cleanKey(r.keys?.orderNumber, 'Order number'),
    orderId: cleanKey(r.keys?.orderId, 'Our order ID'),
    status: cleanKey(r.keys?.status, 'Status'),
    statusAr: cleanKey(r.keys?.statusAr, 'Arabic status'),
  };
  if (!keys.status) throw new Error('The Status key is required.');
  const vals = Object.values(keys).filter(Boolean);
  if (new Set(vals).size !== vals.length) throw new Error('Two fields map to the same key.');
  const statusMap: HookConfig['statusMap'] = {};
  for (const [ours, v] of Object.entries(r.statusMap ?? {})) {
    if (!(OUR_STATUSES as readonly string[]).includes(ours)) throw new Error(`Unknown status "${ours}".`);
    const o = (v ?? {}) as { code?: unknown; ar?: unknown };
    const code = typeof o.code === 'string' ? o.code.trim().slice(0, 60) : '';
    if (!code) continue; // blank = this status is not sent
    statusMap[ours] = { code, ar: typeof o.ar === 'string' ? o.ar.trim().slice(0, 100) : '' };
  }
  if (Object.keys(statusMap).length === 0) throw new Error('Map at least one status.');
  return { wrapper: cleanKey(r.wrapper, 'wrapper'), keys, statusMap };
}

function setPath(t: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cur = t;
  for (let i = 0; i < parts.length - 1; i++) {
    const n = cur[parts[i]];
    if (typeof n !== 'object' || n === null || Array.isArray(n)) cur[parts[i]] = {};
    cur = cur[parts[i]] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

/** The request body for one status change, or null when that status is not mapped. */
export function buildHookBody(
  c: HookConfig,
  o: { orderNumber: string | null; orderId: string; ours: string },
): Record<string, unknown> | null {
  const m = c.statusMap[o.ours];
  if (!m) return null;
  const one: Record<string, unknown> = {};
  if (c.keys.orderNumber && o.orderNumber) setPath(one, c.keys.orderNumber, o.orderNumber);
  if (c.keys.orderId) setPath(one, c.keys.orderId, o.orderId);
  setPath(one, c.keys.status, m.code);
  if (c.keys.statusAr && m.ar) setPath(one, c.keys.statusAr, m.ar);
  if (!c.wrapper) return one;
  const out: Record<string, unknown> = {};
  setPath(out, c.wrapper, one);
  return out;
}

interface HookRow {
  id: number;
  platform_id: number;
  marketer_id: bigint;
  method: HttpMethod;
  path: string;
  config_json: unknown;
  enabled: number | boolean;
  cursor_id: bigint;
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
      SELECT id, platform_id, marketer_id, method, path, config_json, enabled, cursor_id
        FROM custom_platform_webhooks WHERE platform_id = ${platformId}`;
    return r[0] ?? null;
  }

  private configOf(r: HookRow): HookConfig {
    const raw = typeof r.config_json === 'string' ? JSON.parse(r.config_json) : r.config_json;
    try {
      return normaliseHookConfig(raw);
    } catch {
      return DEFAULT_HOOK_CONFIG;
    }
  }

  async get(platformId: number): Promise<Hook> {
    const p = await this.platforms.get(platformId); // 404s if missing
    const r = await this.row(platformId);
    if (!r) {
      return {
        id: 0,
        platformId,
        marketerId: '',
        method: 'POST',
        path: '',
        url: feedUrl(p.baseUrl, ''),
        config: DEFAULT_HOOK_CONFIG,
        enabled: false,
        pending: 0,
        dead: 0,
      };
    }
    const c = await this.db.$queryRaw<{ state: string; n: bigint }[]>`
      SELECT state, COUNT(*) AS n FROM custom_platform_hook_queue
       WHERE webhook_id = ${r.id} AND state IN ('pending','dead') GROUP BY state`;
    const n = (s: string): number => Number(c.find((x) => x.state === s)?.n ?? 0);
    return {
      id: Number(r.id),
      platformId,
      marketerId: String(r.marketer_id),
      method: r.method,
      path: r.path,
      url: feedUrl(p.baseUrl, r.path),
      config: this.configOf(r),
      enabled: truthy(r.enabled),
      pending: n('pending'),
      dead: n('dead'),
    };
  }

  async save(
    platformId: number,
    input: { marketerId: string; method: HttpMethod; path: string; config: unknown },
  ): Promise<Hook> {
    const p = await this.platforms.get(platformId);
    let config: HookConfig;
    try {
      config = normaliseHookConfig(input.config);
      feedUrl(p.baseUrl, input.path);
    } catch (e) {
      throw AppException.validation((e as Error).message);
    }
    if (!/^\d{1,18}$/.test(input.marketerId)) throw AppException.validation('Marketer ID must be a number.');
    const marketer = BigInt(input.marketerId);
    const u = await this.db.$queryRaw<{ id: bigint }[]>`SELECT id FROM users WHERE id = ${marketer}`;
    if (!u[0]) throw AppException.validation('No user has that ID.');
    const path = input.path.trim().slice(0, 500);
    await this.db.$executeRaw`
      INSERT INTO custom_platform_webhooks (platform_id, marketer_id, method, path, config_json)
      VALUES (${platformId}, ${marketer}, ${input.method}, ${path}, ${JSON.stringify(config)})
      ON DUPLICATE KEY UPDATE marketer_id = VALUES(marketer_id), method = VALUES(method),
        path = VALUES(path), config_json = VALUES(config_json)`;
    return this.get(platformId);
  }

  async setEnabled(platformId: number, enabled: boolean): Promise<Hook> {
    const r = await this.row(platformId);
    if (!r) throw AppException.validation('Save the webhook settings first.');
    if (enabled) {
      // Start from NOW: never replay old status changes to the outside platform.
      const m = await this.db.$queryRaw<{ m: bigint | null }[]>`SELECT MAX(id) AS m FROM activity_log`;
      await this.db.$executeRaw`
        UPDATE custom_platform_webhooks SET enabled = 1, cursor_id = ${m[0]?.m ?? 0} WHERE id = ${r.id}`;
    } else {
      await this.db.$executeRaw`UPDATE custom_platform_webhooks SET enabled = 0 WHERE id = ${r.id}`;
    }
    return this.get(platformId);
  }

  async deliveries(platformId: number, limit = 50): Promise<Delivery[]> {
    const r = await this.row(platformId);
    if (!r) return [];
    const rows = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT id, order_id, status, state, attempts, http_status, last_error, created_at
        FROM custom_platform_hook_queue WHERE webhook_id = ${r.id}
       ORDER BY id DESC LIMIT ${Math.min(limit, 200)}`;
    return rows.map((x) => ({
      id: Number(x.id),
      orderId: String(x.order_id),
      status: String(x.status),
      state: x.state as Delivery['state'],
      attempts: Number(x.attempts),
      httpStatus: x.http_status === null ? null : Number(x.http_status),
      error: (x.last_error as string | null) ?? null,
      createdAt: x.created_at as Date,
    }));
  }

  // ── worker ────────────────────────────────────────────────────────────────

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const hooks = await this.db.$queryRaw<HookRow[]>`
        SELECT w.id, w.platform_id, w.marketer_id, w.method, w.path, w.config_json, w.enabled, w.cursor_id
          FROM custom_platform_webhooks w
          JOIN custom_platforms p ON p.id = w.platform_id AND p.deleted_at IS NULL
         WHERE w.enabled = 1`;
      for (const h of hooks) {
        try {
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

  /** New `order.status_changed` rows after the cursor → queue those of OUR marketer. */
  private async discover(h: HookRow): Promise<void> {
    const events = await this.db.$queryRaw<{ id: bigint; entity_id: string; diff_json: string | null }[]>`
      SELECT id, entity_id, diff_json FROM activity_log
       WHERE id > ${h.cursor_id} AND occurred_at >= NOW() - INTERVAL 2 DAY
         AND action IN ('order.status_changed', 'order.refunded') AND entity_type = 'order'
       ORDER BY id LIMIT 500`;
    if (events.length === 0) return;
    const cfg = this.configOf(h);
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
      let to: string | undefined;
      try {
        to = (JSON.parse(e.diff_json ?? '{}') as { status?: [string, string] }).status?.[1];
      } catch {
        /* malformed diff: skip */
      }
      if (!to) continue;
      const body = buildHookBody(cfg, {
        orderNumber: mine.get(e.entity_id) ?? null,
        orderId: e.entity_id,
        ours: to,
      });
      if (!body) continue;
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
                 http_status = ${res.status}, last_error = ${res.error} WHERE id = ${q.id}`;
      } else {
        const mins = BACKOFF_MIN[attempts - 1] ?? 1440;
        await this.db.$executeRaw`
          UPDATE custom_platform_hook_queue SET attempts = ${attempts}, http_status = ${res.status},
                 last_error = ${res.error}, next_at = NOW() + INTERVAL ${mins} MINUTE WHERE id = ${q.id}`;
      }
    }
  }
}
