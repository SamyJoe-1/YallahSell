import {
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { CacheService } from '../cache/cache.service';
import {
  extractAwb,
  extractEvent,
  extractReference,
  QsWebhookService,
  QS_WEBHOOK_HEADER,
} from './qs-webhook.service';

/**
 * `POST /webhook/qs`  +  header `X-Webhook-Token: <token>` — QS tells us a
 * parcel's status changed. The token travels in a HEADER, never in the URL:
 * URLs are written to proxy/access logs and browser history, headers are not.
 *
 * Same funnel as the integrations webhook, cheapest step first:
 *   1. rate limit (one Redis INCR, no DB);
 *   2. token (SHA-256, timing-safe, one primary-key read);
 *   3. take the AWB out of the body — nothing else from it is trusted;
 *   4. answer 200 at once and do the work after (QS should never wait on us or
 *      retry because we were slow). A malformed body is still a 200: retrying
 *      it would not make it any better.
 *
 * `/webhook/*` bodies arrive RAW (express.raw in main.ts), so JSON is parsed here.
 */
@Controller('webhook/qs')
export class QsWebhookController {
  private static readonly logger = new Logger(QsWebhookController.name);
  private static readonly LIMIT_PER_MIN = 600;

  constructor(
    private readonly webhooks: QsWebhookService,
    private readonly cache: CacheService,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Headers(QS_WEBHOOK_HEADER) token: string | undefined,
    @Req() req: Request,
  ): Promise<{ status: string }> {
    const n = await this.cache.incrWindow('qs:webhook:rate', 60);
    if (n > QsWebhookController.LIMIT_PER_MIN) {
      QsWebhookController.logger.warn('QS webhook rate limit hit');
      return { status: 'rate_limited' };
    }
    if (!(await this.webhooks.verify(token))) {
      QsWebhookController.logger.warn('QS webhook rejected: bad token');
      return { status: 'rejected' };
    }

    const raw = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body ?? null);
    let body: unknown = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      await this.webhooks.logCall('invalid JSON', raw, false, 'invalid JSON');
      return { status: 'ignored' };
    }
    const awb = extractAwb(body);
    const reference = extractReference(body);
    const summary = `awb=${awb ?? '?'} ref=${reference ?? '-'} ${extractEvent(body)}`;
    if (!awb) {
      await this.webhooks.logCall(
        summary,
        raw,
        false,
        'no AWB found in payload',
      );
      return { status: 'ignored' };
    }
    if (!(await this.webhooks.knows(awb, reference))) {
      // Authentic call about a parcel we have no record of. Still 200 (a retry
      // would not create the order), but say so instead of "accepted".
      await this.webhooks.logCall(
        summary,
        raw,
        false,
        'AWB not found in our shipments',
      );
      return { status: 'unknown_awb' };
    }
    await this.webhooks.logCall(summary, raw, true, null);

    void this.webhooks.handle(awb, reference);
    return { status: 'accepted' };
  }
}
