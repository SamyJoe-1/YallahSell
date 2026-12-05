import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { CacheService } from '../cache/cache.service';
import { clientIp } from '../common/net/client-ip';
import { listenKey } from './integration-listen';

/** Redis key marking a webhook token as dead (shared with soft-delete so archiving closes the door). */
export const deadKey = (secretHash: string): string => `int:dead:${secretHash}`;

/**
 * The FIRST thing a webhook request meets — mounted before the body parser, so
 * junk is dropped before a single body byte is read, before MySQL, before any
 * log line.
 *
 *  1. BANNED IP       → socket destroyed. No response, nothing to read.
 *  2. IP RATE LIMIT   → 429 (one Redis INCR). Per real client IP, so changing
 *                       the integration id in the URL no longer buys a new bucket.
 *  3. DEAD TOKEN      → instant 200 from Redis (`int:dead:<sha256(token)>`).
 *                       Filled when an integration is paused / its URL rotated,
 *                       and by the controller the first time an unknown token
 *                       misses the database — so a spammer pays MySQL ONCE per
 *                       token per 10 minutes, then Redis only.
 *  4. MALFORMED TOKEN → instant 200, never reaches the controller.
 *  5. STRIKES         → a client IP that keeps sending dead/unknown tokens is
 *                       banned for 30 minutes (step 1), so it stops reaching
 *                       even this middleware's Redis work.
 *
 * The response stays HTTP 200 `{status}` for dead tokens on purpose (see the
 * controller): no id oracle, no retry storm from a legitimate sender.
 * Redis down ⇒ every check passes through to the old, still-safe path.
 */
@Injectable()
export class WebhookShield {
  private static readonly logger = new Logger('WebhookShield');
  static readonly IP_LIMIT_PER_MIN = 1200; // generous: Salla/Shopify egress IPs are shared
  static readonly STRIKE_LIMIT = 300; // bad-token hits per client in the window = an attack, not a typo
  static readonly STRIKE_WINDOW_SEC = 600;
  static readonly BAN_SEC = 1800;
  static readonly UNKNOWN_TOKEN_TTL_SEC = 600;
  static readonly PAUSED_OR_ROTATED_TTL_SEC = 30 * 86_400;

  /** Set by IntegrationBlockService at boot: a token that floods is disabled. */
  onFlood?: (tokenHash: string) => Promise<void>;
  static readonly TOKEN_LIMIT_PER_MIN = 1000;
  static readonly FLOOD_MINUTES_TO_BLOCK = 3;

  constructor(private readonly cache: CacheService) {}

  static tokenHash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /** Mounted on `/webhook` BEFORE express.raw. */
  readonly middleware = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!this.cache.isUp) return next();
      const ip = clientIp(req) ?? 'unknown';

      if (await this.cache.get<string>(`wh:ban:${ip}`)) {
        req.socket.destroy();
        return;
      }

      const bucket = Math.floor(Date.now() / 60_000);
      if ((await this.cache.incrWindow(`wh:ip:${ip}:${bucket}`, 120)) > WebhookShield.IP_LIMIT_PER_MIN) {
        res.status(429).set('Retry-After', '60').end();
        return;
      }

      // 134 — while one Shopify id is being checked live, let its requests reach the controller even
      // with a wrong or rotated token, so the owner can be told. Bans, the IP cap and DISABLED stay.
      const listening = /^\/shopify\/(\d{7})\/?$/i.exec(req.path)?.[1];
      if (listening && (await this.cache.get(listenKey(listening)))) {
        const t = req.query.t;
        const state = typeof t === 'string' ? await this.cache.get<string>(deadKey(WebhookShield.tokenHash(t))) : null;
        if (state !== 'blocked') return next();
      }

      // Only the per-integration route `/<type>/<id>?t=<token>` carries a token.
      if (/^\/[a-z-]+\/[^/]+\/?$/i.test(req.path)) {
        const t = req.query.t;
        if (typeof t !== 'string' || t.length < 20 || t.length > 200) {
          await this.strike(ip);
          res.status(200).json({ status: 'rejected' });
          return;
        }
        const hash = WebhookShield.tokenHash(t);
        const dead = await this.cache.get<string>(deadKey(hash));
        if (dead === 'blocked') {
          // DISABLED integration: the connection is simply dropped. No reply, no body read,
          // no DB, no log line, no strike — as if nothing is listening.
          req.socket.destroy();
          return;
        }
        if (dead) {
          if (dead === 'rejected') await this.strike(ip);
          res.status(200).json({ status: dead });
          return;
        }
        // Per-TOKEN volume (keyed by the secret, so only its holder can move it). Over the cap the
        // request is answered from here; three over-cap minutes in ten ⇒ the integration is disabled.
        const n = await this.cache.incrWindow(`wh:tok:${hash}:${bucket}`, 120);
        if (n > WebhookShield.TOKEN_LIMIT_PER_MIN) {
          if (n === WebhookShield.TOKEN_LIMIT_PER_MIN + 1) {
            const m = await this.cache.incrWindow(`wh:floodmin:${hash}`, 600);
            if (m >= WebhookShield.FLOOD_MINUTES_TO_BLOCK) void this.onFlood?.(hash);
          }
          res.status(200).json({ status: 'rate_limited' });
          return;
        }
      }
    } catch (e) {
      WebhookShield.logger.warn(`shield failed open: ${(e as Error).message}`);
    }
    next();
  };

  async strike(ip: string): Promise<void> {
    try {
      const n = await this.cache.incrWindow(`wh:strike:${ip}`, WebhookShield.STRIKE_WINDOW_SEC);
      if (n === WebhookShield.STRIKE_LIMIT) {
        await this.cache.set(`wh:ban:${ip}`, '1', WebhookShield.BAN_SEC);
        WebhookShield.logger.warn(`banned ${ip} for ${WebhookShield.BAN_SEC}s after ${n} bad webhook tokens`);
      }
    } catch {
      /* best effort */
    }
  }

  /** `outcome`: 'rejected' (unknown / deleted / rotated away) or 'ignored' (paused). */
  async markDead(secretHash: string, outcome: 'rejected' | 'ignored' | 'blocked', ttlSec: number): Promise<void> {
    try {
      await this.cache.set(deadKey(secretHash), outcome, ttlSec);
    } catch {
      /* best effort — the DB path still decides correctly */
    }
  }

  async clearDead(secretHash: string | null | undefined): Promise<void> {
    if (!secretHash) return;
    try {
      await this.cache.del(deadKey(secretHash));
    } catch {
      /* best effort */
    }
  }
}
