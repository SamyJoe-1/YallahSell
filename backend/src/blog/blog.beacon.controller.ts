import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { requestMeta } from '../auth/decorators/current-user.decorator';
import { BlogAnalyticsService } from './blog.analytics.service';
import { BlogThrottleService } from './blog.throttle';

/**
 * POST /blog-api/e — the analytics beacon (navigator.sendBeacon, text/plain).
 *
 * Path chosen to NOT contain "beacon", "track", "analytics" or "collect":
 * those substrings are on every ad-block filter list, and a blocked counter is
 * a counter that silently under-reports precisely the audience the adblock
 * metric is supposed to measure.
 *
 * ALWAYS 204, whatever happened — malformed, rate-limited, bot. Telling an
 * attacker which of their payloads "worked" is how a stuffing script gets
 * tuned. The body parser for this path is express.text with a 4kb cap
 * (main.ts), so the payload is bounded before any code here runs.
 */
@Controller('blog-api')
export class BlogBeaconController {
  constructor(
    private readonly analytics: BlogAnalyticsService,
    private readonly throttle: BlogThrottleService,
  ) {}

  @Post('e')
  @HttpCode(204)
  async event(
    @Body() body: unknown,
    @Req() req: Parameters<typeof requestMeta>[0],
  ): Promise<void> {
    const { ip, userAgent } = requestMeta(req);
    if (!(await this.throttle.allow('beacon', ip, 120))) return;
    const events = BlogAnalyticsService.parse(body);
    if (!events.length) return;
    const cc = req.headers['cf-ipcountry'];
    await this.analytics.ingest(events, {
      ip,
      ua: userAgent,
      country: typeof cc === 'string' ? cc.toUpperCase() : undefined,
    });
  }
}
