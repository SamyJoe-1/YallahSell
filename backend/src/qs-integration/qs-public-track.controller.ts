import { Controller, Get, Logger, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { CacheService } from '../cache/cache.service';
import { QsTrackingService } from './qs-tracking.service';

const AWB = /^[A-Za-z0-9_-]{4,40}$/;
const LIMIT_PER_MIN = 30;

/**
 * `GET /public/track?awb=...` — the hidden storefront tracking page's data
 * source. Unauthenticated by design (same exposure as any carrier's own
 * tracking page), so it is deliberately narrow:
 *   - reads our stored history ONLY (`QsTrackingService.publicView`) — never
 *     calls QS, so a caller cannot use this to spend our QS call budget;
 *   - rate-limited per client IP (one Redis window, no DB);
 *   - the AWB is validated before it ever reaches a query;
 *   - an unknown AWB and "nothing stored yet" answer the same generic 404 —
 *     this endpoint never reveals which orders exist.
 */
@Controller('public/track')
export class QsPublicTrackController {
  private readonly logger = new Logger(QsPublicTrackController.name);

  constructor(
    private readonly tracking: QsTrackingService,
    private readonly cache: CacheService,
  ) {}

  @Get()
  async get(
    @Query('awb') awbRaw: unknown,
    @Req() req: Request,
  ): Promise<{ error: string } | { awb: string; events: unknown[] }> {
    const ip = req.ip ?? 'unknown';
    const n = await this.cache.incrWindow(`qs:public_track:${ip}`, 60);
    if (n > LIMIT_PER_MIN) {
      return { error: 'Please try again in a moment.' };
    }
    const awb = typeof awbRaw === 'string' ? awbRaw.trim() : '';
    if (!AWB.test(awb)) {
      return { error: 'Enter a valid tracking number.' };
    }
    const t = await this.tracking.publicView(awb).catch((e: Error) => {
      this.logger.error(`publicView(${awb}): ${e.message}`);
      return null;
    });
    if (!t) return { error: 'Shipment not found.' };
    return { awb: t.awb, events: t.events };
  }
}
