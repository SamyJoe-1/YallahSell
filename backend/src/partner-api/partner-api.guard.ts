/**
 * Partner API — Bearer token guard.
 *
 * The token is the raw secret the merchant received when they created their
 * integration. We SHA-256 it and look the integration up by that hash — the
 * SAME credential used by the inbound webhook door, no new key management.
 *
 * Auth rules:
 *   • Integration must exist and not be soft-deleted.
 *   • Integration must have been verified at least once (verifiedAt IS NOT NULL).
 *     A pending connection has not proven it belongs to a real store — reading
 *     its orders before that would be a no-op anyway, but it keeps the gate clean.
 *   • Status (paused vs live) is NOT checked here: a merchant who paused inbound
 *     orders should still be able to query what already arrived.
 *
 * Rate limit: 200 requests / 60 s per integration, fixed-window, Redis-backed.
 * Fails open when Redis is down — a cache outage must not blank out the API.
 */
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';

export interface PartnerIntegration {
  id: string;
  type: string;
  merchantId: bigint;
  countryId: number;
  market: string;
}

declare module 'express' {
  interface Request {
    partnerIntegration?: PartnerIntegration;
  }
}

@Injectable()
export class PartnerApiGuard implements CanActivate {
  private static readonly logger = new Logger(PartnerApiGuard.name);
  private static readonly RATE_LIMIT = 200;
  private static readonly RATE_WINDOW_SEC = 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request>();

    const token = this.extractBearer(req);
    if (!token) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Provide your API token in the Authorization header: Bearer <token>.',
      });
    }

    const hash = createHash('sha256').update(token).digest('hex');

    const row = await this.db.integration.findFirst({
      where: { secretHash: hash, deletedAt: null },
      select: {
        id: true,
        type: true,
        userId: true,
        countryId: true,
        market: true,
        verifiedAt: true,
      },
    });

    if (!row) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Invalid or expired API token.',
      });
    }

    if (!row.verifiedAt) {
      throw new ForbiddenException({
        code: 'INTEGRATION_PENDING',
        message:
          'This integration has not been verified yet. Complete the Test Connection step first.',
      });
    }

    if (!(await this.underLimit(row.id))) {
      PartnerApiGuard.logger.warn(`Partner rate limit hit for integration ${row.id}`);
      throw new ForbiddenException({
        code: 'RATE_LIMITED',
        message: 'Too many requests. Slow down and retry in a minute.',
      });
    }

    req.partnerIntegration = {
      id: row.id,
      type: row.type,
      merchantId: row.userId,
      countryId: row.countryId,
      market: row.market,
    };

    return true;
  }

  private extractBearer(req: Request): string | null {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) return null;
    const token = header.slice(7).trim();
    if (token.length < 20 || token.length > 200) return null;
    return token;
  }

  private async underLimit(integrationId: string): Promise<boolean> {
    if (!this.cache.isUp) return true;
    const bucket = Math.floor(Date.now() / 1000 / PartnerApiGuard.RATE_WINDOW_SEC);
    const key = `partner:rate:${integrationId}:${bucket}`;
    try {
      const first = await this.cache.setNx(key, '1', PartnerApiGuard.RATE_WINDOW_SEC * 2);
      if (first) return true;
      const seen = Number((await this.cache.get<string>(key)) ?? 0);
      await this.cache.set(key, String(seen + 1), PartnerApiGuard.RATE_WINDOW_SEC * 2);
      return seen + 1 <= PartnerApiGuard.RATE_LIMIT;
    } catch {
      return true;
    }
  }
}
