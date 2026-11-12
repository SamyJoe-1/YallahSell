import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { CONFIG, type AppConfig } from '../config';
import { AccessLogService } from '../bridge/access-log.service';
import { BridgeClient } from '../bridge/bridge.client';
import { AbuseService, K } from './abuse.service';
import { reqIp } from './edge.middleware';
import { Errors } from './errors';
import { checksumValid, hashKey } from './key-format';
import { RedisService, RedisUnavailableError } from './redis.service';

export const PUBLIC = 'api:public';
export const NEEDS = 'api:needs';
/** No key required (health). */
export const Public = () => SetMetadata(PUBLIC, true);
/** Key must additionally hold this permission. */
export const Needs = (perm: 'marketplace' | 'bulk_orders') => SetMetadata(NEEDS, perm);

export interface VerifiedKey {
  keyId: string;
  merchantId: string;
  enabled: boolean;
  canMarketplace: boolean;
  canBulkOrders: boolean;
  hourlyLimit: number;
}

declare module 'express' {
  interface Request {
    apiKey?: VerifiedKey;
  }
}

const VERIFY_TTL = 15; // seconds a positive lookup is trusted — the staleness bound for disable/limit changes
const NEG_TTL = 120; // seconds an unknown key is remembered, so a guesser repeating one costs Redis only

/**
 * Authentication + quota, in the order that keeps attacker cost lowest:
 *
 *   header present?  ── no ──► 401 + IP strike              (no I/O besides the strike)
 *   shape + checksum ── bad ─► 401 + IP strike              (no I/O besides the strike)
 *   Redis verify cache ─ "unknown" ─► 401 + IP strike       (Redis only)
 *   cache miss ──► backend `verify` (single-flight per hash, then cached)
 *   deleted/unknown ► 401 + strike │ disabled ► 403 + strike
 *   endpoint permission ► 403
 *   quota (atomic INCR) ► 429 generic
 *
 * The key travels ONLY in the `x-api-key` header — never the query string, so
 * it cannot land in access logs, proxies or browser history. Disabled, deleted
 * and unknown keys are all struck against the caller's IP, so retrying a dead
 * key ends in a ban instead of load.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly log = new Logger(ApiKeyGuard.name);
  private readonly inflight = new Map<string, Promise<VerifiedKey | null>>();

  constructor(
    @Inject(CONFIG) private readonly cfg: AppConfig,
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
    private readonly abuse: AbuseService,
    private readonly bridge: BridgeClient,
    private readonly logs: AccessLogService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) {
      return true;
    }
    const http = ctx.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const ip = reqIp(req);

    try {
      const key = await this.authenticate(req, ip);
      req.apiKey = key;

      const needs = this.reflector.getAllAndOverride<string>(NEEDS, [ctx.getHandler(), ctx.getClass()]);
      if (needs === 'marketplace' && !key.canMarketplace) throw Errors.forbidden();
      // `=== true`, not truthiness: a key cached (15 s) by a gateway that predates
      // this flag has no field at all, and "missing" must mean "off".
      if (needs === 'bulk_orders' && key.canBulkOrders !== true) throw Errors.forbidden();

      const quota = await this.abuse.countKey(key.keyId, key.hourlyLimit);
      if (quota !== 'ok') throw Errors.tryLater();

      // Logged ONLY after the key and the quota both passed — an attacker (or an
      // over-limit key) can never cause a DB write.
      const started = Date.now();
      res.once('finish', () => {
        this.logs.push({
          keyId: key.keyId,
          endpoint: `${req.method} ${(req.route as { path?: string } | undefined)?.path ?? req.path}`.slice(0, 40),
          status: res.statusCode,
          latencyMs: Date.now() - started,
          ip,
          query: Object.keys(req.query).length ? JSON.stringify(req.query).slice(0, 300) : null,
        });
      });
      return true;
    } catch (e) {
      if (e instanceof RedisUnavailableError) throw Errors.unavailable();
      throw e;
    }
  }

  private async authenticate(req: Request, ip: string): Promise<VerifiedKey> {
    const raw = req.headers['x-api-key'];
    if (typeof raw !== 'string' || !checksumValid(raw, this.cfg.keySecret)) {
      await this.abuse.fail(ip);
      throw Errors.unauthorized();
    }
    const hash = hashKey(raw);
    const key = await this.lookup(hash);
    if (!key) {
      await this.abuse.fail(ip);
      throw Errors.unauthorized();
    }
    if (!key.enabled) {
      await this.abuse.fail(ip);
      throw Errors.disabled();
    }
    return key;
  }

  private async lookup(hash: string): Promise<VerifiedKey | null> {
    const cached = await this.redis.get(K.verify(hash));
    if (cached !== null) return cached === '0' ? null : (JSON.parse(cached) as VerifiedKey);

    let p = this.inflight.get(hash);
    if (!p) {
      p = this.bridge
        .post<{ key: VerifiedKey | null }>('verify', { hash })
        .then(async ({ key }) => {
          await this.redis
            .set(K.verify(hash), key ? JSON.stringify(key) : '0', key ? VERIFY_TTL : NEG_TTL)
            .catch(() => undefined);
          return key;
        })
        .finally(() => this.inflight.delete(hash));
      this.inflight.set(hash, p);
    }
    return p;
  }
}
