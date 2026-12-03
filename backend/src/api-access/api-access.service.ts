/**
 * Website Integration → API Access — key management + the verify/log surface
 * the public `api/` gateway calls.
 *
 * CACHE POLICY: no read cache here, deliberately. This is a staff cold path
 * (a handful of keys, opened occasionally) and the gateway's hot path is
 * protected by ITS OWN Redis layer (verify cache 15 s, per-key counters). A key
 * change therefore reaches the gateway within that 15 s; stated, not hidden.
 *
 * SHARED REDIS KEYS (written by the gateway, read/cleared here — raw keys,
 * integers/flags only):
 *   apiacc:rl:{keyId}:{hour}   fixed-window call counter, TTL 2h
 *   apiacc:blk:{keyId}         auto-block flag (key kept hammering the limit)
 *   apiacc:ipban:{ip}          temporary ban of an IP that spammed bad keys
 */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { paginate } from '../admin/admin.util';
import { generateKey, hashKey } from './api-access.keys';

export const DEFAULT_HOURLY_LIMIT = 20;
const LOG_RETENTION_DAYS = 90;
const PRUNE_EVERY_MS = 6 * 3600_000;

export const hourBucket = (now = Date.now()): number => Math.floor(now / 3_600_000);
export const rlKey = (keyId: bigint | string, hour = hourBucket()): string =>
  `apiacc:rl:${keyId}:${hour}`;
export const blkKey = (keyId: bigint | string): string => `apiacc:blk:${keyId}`;
export const ipBanKey = (ip: string): string => `apiacc:ipban:${ip}`;
export const ipFailKey = (ip: string): string => `apiacc:ipfail:${ip}`;

export interface KeyRow {
  id: string;
  merchantId: string;
  merchantName: string;
  keyLast4: string;
  enabled: boolean;
  canMarketplace: boolean;
  canBulkOrders: boolean;
  hourlyLimit: number;
  usedThisHour: number;
  blocked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  rotatedAt: string | null;
}

export interface VerifiedKey {
  keyId: string;
  merchantId: string;
  enabled: boolean;
  canMarketplace: boolean;
  canBulkOrders: boolean;
  hourlyLimit: number;
}

export interface LogRow {
  id: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  ip: string;
  query: string | null;
  createdAt: string;
}

export interface LogEntryIn {
  keyId: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  ip: string;
  query?: string | null;
}

interface RawKey {
  id: bigint;
  merchant_id: bigint;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  key_last4: string;
  enabled: number;
  can_marketplace: number;
  can_bulk_orders: number;
  hourly_limit: number;
  last_used_at: Date | null;
  created_at: Date;
  rotated_at: Date | null;
}

const SORTS: Record<string, Prisma.Sql> = {
  createdAt: Prisma.sql`k.id`,
  lastUsedAt: Prisma.sql`k.last_used_at`,
  hourlyLimit: Prisma.sql`k.hourly_limit`,
  merchant: Prisma.sql`u.first_name`,
};

@Injectable()
export class ApiAccessService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ApiAccessService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    // Cold-path housekeeping, idempotent and cheap: a DELETE bounded by the
    // (key_id,id) index order is not needed — retention is by id range via
    // created_at, run a few times a day at most. unref so it never holds the
    // process open.
    this.timer = setInterval(() => void this.prune(), PRUNE_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private secret(): string {
    const s = this.config.get<string>('API_KEY_SECRET');
    if (!s || s.length < 32) {
      throw AppException.validation('API_KEY_SECRET is not configured (min 32 chars).');
    }
    return s;
  }

  // ── Admin: list / mutations ────────────────────────────────────────────────

  async list(a: {
    page: number;
    perPage: number;
    search?: string;
    sort?: string;
    dir: 'asc' | 'desc';
    enabled?: boolean | null;
    marketplace?: boolean | null;
  }) {
    const where: Prisma.Sql[] = [Prisma.sql`k.deleted_at IS NULL`];
    const q = a.search?.trim();
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean).slice(0, 5);
      for (const tok of tokens) {
        const like = `%${tok.replace(/[%_\\]/g, '\\$&')}%`;
        where.push(
          /^\d+$/.test(tok)
            ? Prisma.sql`(k.merchant_id = ${BigInt(tok)} OR k.key_last4 LIKE ${like})`
            : Prisma.sql`(u.first_name LIKE ${like} OR u.last_name LIKE ${like} OR u.username LIKE ${like} OR k.key_last4 LIKE ${like})`,
        );
      }
    }
    if (a.enabled !== null && a.enabled !== undefined) {
      where.push(Prisma.sql`k.enabled = ${a.enabled ? 1 : 0}`);
    }
    if (a.marketplace !== null && a.marketplace !== undefined) {
      where.push(Prisma.sql`k.can_marketplace = ${a.marketplace ? 1 : 0}`);
    }
    const w = Prisma.join(where, ' AND ');

    const [{ n }] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM api_access_keys k JOIN users u ON u.id = k.merchant_id WHERE ${w}`;
    const { skip, take, info } = paginate({ page: a.page, perPage: a.perPage }, Number(n));
    const col = SORTS[a.sort ?? ''] ?? SORTS.createdAt;
    const dir = a.dir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;

    const rows = await this.db.$queryRaw<RawKey[]>`
      SELECT k.id, k.merchant_id, u.first_name, u.last_name, u.username, k.key_last4,
             k.enabled, k.can_marketplace, k.can_bulk_orders, k.hourly_limit, k.last_used_at,
             k.created_at, k.rotated_at
        FROM api_access_keys k JOIN users u ON u.id = k.merchant_id
       WHERE ${w}
       ORDER BY ${col} ${dir}, k.id DESC
       LIMIT ${take} OFFSET ${skip}`;

    // One MGET for the page: this hour's counter + block flag per key.
    const hour = hourBucket();
    const keys = rows.flatMap((r) => [rlKey(r.id, hour), blkKey(r.id)]);
    const vals = keys.length ? await this.cache.mgetStrings(keys) : [];
    return {
      rows: rows.map(
        (r, i): KeyRow => ({
          id: r.id.toString(),
          merchantId: r.merchant_id.toString(),
          merchantName:
            `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim() || r.username || `#${r.merchant_id}`,
          keyLast4: r.key_last4,
          enabled: Number(r.enabled) === 1,
          canMarketplace: Number(r.can_marketplace) === 1,
          canBulkOrders: Number(r.can_bulk_orders) === 1,
          hourlyLimit: Number(r.hourly_limit),
          usedThisHour: Number(vals[i * 2] ?? 0) || 0,
          blocked: vals[i * 2 + 1] != null,
          lastUsedAt: r.last_used_at?.toISOString() ?? null,
          createdAt: r.created_at.toISOString(),
          rotatedAt: r.rotated_at?.toISOString() ?? null,
        }),
      ),
      pageInfo: info,
    };
  }

  /** Create the merchant's single key. Returns the plaintext ONCE. */
  async generate(merchantId: bigint, actorId: bigint): Promise<{ id: string; key: string }> {
    const ok = await this.db.users.findFirst({
      where: {
        id: merchantId,
        deleted_at: null,
        user_roles: { some: { roles: { key: { in: ['merchant', 'agency'] } } } },
      },
      select: { id: true },
    });
    if (!ok) throw AppException.validation('That account is not an active merchant.');

    const key = generateKey(this.secret());
    try {
      await this.db.$executeRaw`
        INSERT INTO api_access_keys (merchant_id, key_hash, key_last4, hourly_limit, created_by)
        VALUES (${merchantId}, ${hashKey(key)}, ${key.slice(-4)}, ${DEFAULT_HOURLY_LIMIT}, ${actorId})`;
    } catch (e) {
      // uq_api_key_live_merchant — the DB, not a check-then-insert, is the arbiter.
      if (String((e as Error).message).includes('uq_api_key_live_merchant')) {
        throw AppException.conflict('This merchant already has an access key.');
      }
      throw e;
    }
    const [row] = await this.db.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM api_access_keys WHERE key_hash = ${hashKey(key)} LIMIT 1`;
    this.logger.log(`api key generated: merchant=${merchantId} by=${actorId}`);
    return { id: row.id.toString(), key };
  }

  /** New secret, same row/settings. The old key stops working immediately (≤15 s at the gateway). */
  async regenerate(id: bigint, actorId: bigint): Promise<{ id: string; key: string }> {
    const key = generateKey(this.secret());
    const n = await this.db.$executeRaw`
      UPDATE api_access_keys
         SET key_hash = ${hashKey(key)}, key_last4 = ${key.slice(-4)}, rotated_at = NOW()
       WHERE id = ${id} AND deleted_at IS NULL`;
    if (n === 0) throw AppException.notFound('Access key not found');
    await this.cache.del(rlKey(id), blkKey(id), `apiacc:over:${id}:${hourBucket()}`);
    this.logger.log(`api key regenerated: key=${id} by=${actorId}`);
    return { id: id.toString(), key };
  }

  async setEnabled(id: bigint, enabled: boolean): Promise<void> {
    await this.mustUpdate(
      await this.db.$executeRaw`UPDATE api_access_keys SET enabled = ${enabled ? 1 : 0} WHERE id = ${id} AND deleted_at IS NULL`,
      id,
    );
  }

  async setMarketplace(id: bigint, allowed: boolean): Promise<void> {
    await this.mustUpdate(
      await this.db.$executeRaw`UPDATE api_access_keys SET can_marketplace = ${allowed ? 1 : 0} WHERE id = ${id} AND deleted_at IS NULL`,
      id,
    );
  }

  async setBulkOrders(id: bigint, allowed: boolean): Promise<void> {
    await this.mustUpdate(
      await this.db.$executeRaw`UPDATE api_access_keys SET can_bulk_orders = ${allowed ? 1 : 0} WHERE id = ${id} AND deleted_at IS NULL`,
      id,
    );
  }

  async setLimit(id: bigint, limit: number): Promise<void> {
    await this.mustUpdate(
      await this.db.$executeRaw`UPDATE api_access_keys SET hourly_limit = ${limit} WHERE id = ${id} AND deleted_at IS NULL`,
      id,
    );
  }

  async remove(id: bigint, actorId: bigint): Promise<void> {
    await this.mustUpdate(
      await this.db.$executeRaw`UPDATE api_access_keys SET deleted_at = NOW(), enabled = 0 WHERE id = ${id} AND deleted_at IS NULL`,
      id,
    );
    await this.cache.del(rlKey(id), blkKey(id));
    this.logger.log(`api key deleted: key=${id} by=${actorId}`);
  }

  /** Clear the auto-block flag AND this hour's counter so the merchant can call again now. */
  async unblock(id: bigint): Promise<void> {
    const h = hourBucket();
    await this.cache.del(
      blkKey(id),
      rlKey(id, h),
      rlKey(id, h - 1),
      `apiacc:over:${id}:${h}`,
      `apiacc:over:${id}:${h - 1}`,
    );
  }

  async unblockIp(ip: string): Promise<void> {
    await this.cache.del(ipBanKey(ip), ipFailKey(ip));
  }

  private async mustUpdate(affected: number, id: bigint): Promise<void> {
    if (affected === 0) throw AppException.notFound(`Access key ${id} not found`);
  }

  // ── Admin: logs ────────────────────────────────────────────────────────────

  async logs(keyId: bigint, page: number, perPage: number, status?: number | null) {
    const st = status ? Prisma.sql`AND status = ${status}` : Prisma.empty;
    const [{ n }] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM api_access_logs WHERE key_id = ${keyId} ${st}`;
    const { skip, take, info } = paginate({ page, perPage }, Number(n));
    const rows = await this.db.$queryRaw<
      Array<{ id: bigint; endpoint: string; status: number; latency_ms: number; ip: string; query: string | null; created_at: Date }>
    >`
      SELECT id, endpoint, status, latency_ms, ip, query, created_at
        FROM api_access_logs WHERE key_id = ${keyId} ${st}
       ORDER BY id DESC LIMIT ${take} OFFSET ${skip}`;
    return {
      rows: rows.map(
        (r): LogRow => ({
          id: r.id.toString(),
          endpoint: r.endpoint,
          status: Number(r.status),
          latencyMs: Number(r.latency_ms),
          ip: r.ip,
          query: r.query,
          createdAt: r.created_at.toISOString(),
        }),
      ),
      pageInfo: info,
    };
  }

  // ── Gateway-facing ─────────────────────────────────────────────────────────

  /** One unique-index probe. Returns null for unknown AND deleted keys. */
  async verify(hash: string): Promise<VerifiedKey | null> {
    if (!/^[0-9a-f]{64}$/.test(hash)) return null;
    const [r] = await this.db.$queryRaw<
      Array<{
        id: bigint;
        merchant_id: bigint;
        enabled: number;
        can_marketplace: number;
        can_bulk_orders: number;
        hourly_limit: number;
      }>
    >`
      SELECT id, merchant_id, enabled, can_marketplace, can_bulk_orders, hourly_limit
        FROM api_access_keys WHERE key_hash = ${hash} AND deleted_at IS NULL LIMIT 1`;
    if (!r) return null;
    return {
      keyId: r.id.toString(),
      merchantId: r.merchant_id.toString(),
      enabled: Number(r.enabled) === 1,
      canMarketplace: Number(r.can_marketplace) === 1,
      canBulkOrders: Number(r.can_bulk_orders) === 1,
      hourlyLimit: Number(r.hourly_limit),
    };
  }

  /**
   * Batched log insert from the gateway. Bounded (≤200 per call), values are
   * clamped, keyId must be numeric — this endpoint trusts the gateway for WHO
   * but never for SHAPE.
   */
  async writeLogs(entries: LogEntryIn[]): Promise<number> {
    const clean = entries
      .slice(0, 200)
      .filter((e) => /^\d{1,19}$/.test(e.keyId))
      .map((e) => ({
        keyId: BigInt(e.keyId),
        endpoint: String(e.endpoint).slice(0, 40),
        status: Math.min(599, Math.max(100, Math.trunc(e.status) || 500)),
        latency: Math.min(3_600_000, Math.max(0, Math.trunc(e.latencyMs) || 0)),
        ip: String(e.ip).slice(0, 45),
        query: e.query ? String(e.query).slice(0, 300) : null,
      }));
    if (!clean.length) return 0;

    // merchant_id is resolved from the key row, never taken from the caller.
    const ids = [...new Set(clean.map((c) => c.keyId))];
    const owners = await this.db.$queryRaw<Array<{ id: bigint; merchant_id: bigint }>>`
      SELECT id, merchant_id FROM api_access_keys WHERE id IN (${Prisma.join(ids)})`;
    const owner = new Map(owners.map((o) => [o.id.toString(), o.merchant_id]));
    const values = clean
      .filter((c) => owner.has(c.keyId.toString()))
      .map(
        (c) =>
          Prisma.sql`(${c.keyId}, ${owner.get(c.keyId.toString())}, ${c.endpoint}, ${c.status}, ${c.latency}, ${c.ip}, ${c.query})`,
      );
    if (!values.length) return 0;
    await this.db.$executeRaw`
      INSERT INTO api_access_logs (key_id, merchant_id, endpoint, status, latency_ms, ip, query)
      VALUES ${Prisma.join(values)}`;
    // last_used_at: touch at most once per 5 minutes per key (conditional UPDATE).
    await this.db.$executeRaw`
      UPDATE api_access_keys SET last_used_at = NOW()
       WHERE id IN (${Prisma.join(ids)})
         AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL 5 MINUTE)`;
    return values.length;
  }

  private async prune(): Promise<void> {
    try {
      const n = await this.db.$executeRaw`
        DELETE FROM api_access_logs
         WHERE created_at < NOW() - INTERVAL ${LOG_RETENTION_DAYS} DAY LIMIT 50000`;
      if (n > 0) this.logger.log(`pruned ${n} api access log rows`);
    } catch (e) {
      this.logger.warn(`api log prune failed: ${(e as Error).message}`);
    }
  }
}
