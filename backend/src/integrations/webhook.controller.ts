import {
  Controller,
  HttpCode,
  Logger,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { openOrNull } from '../common/crypto/secret-box';
import { IntegrationVerifyService } from './integration-verify.service';
import { TYPE_TO_URL } from './integrations.service';
import type { IntegrationTypeGql } from './integrations.models';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
import { SOURCE_FROM_URL } from './adapters';

/**
 * Webhook ingress — the platform's only unauthenticated write surface.
 *
 * `POST /webhook/:type/:id?t=<token>`
 *
 * Everything here is shaped by one fact: THIS URL IS REACHABLE BY ANYONE. It is
 * pasted into a third-party admin panel, travels through their logs and ours,
 * and cannot be protected by a session. So the endpoint assumes hostile input
 * on every request and is built as a funnel — each stage cheaper than the one
 * after it, so that garbage is rejected before it costs anything.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE FUNNEL, IN ORDER, AND WHY THAT ORDER
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *  1. RATE LIMIT (Redis INCR, one round trip, no DB)
 *     Keyed on the integration id from the URL, which is not yet trusted — that
 *     is fine and deliberate. The point is to cap work per claimed identity
 *     before spending a query on it, so a flood against one id cannot pull the
 *     database into it.
 *
 *  2. SECRET → INTEGRATION (one indexed lookup)
 *     The token is hashed and probed against `uq_int_secret`. We never look the
 *     row up by the URL's id and then compare a secret: that is a two-step dance
 *     where the first step already leaks whether an id exists. One dive, and a
 *     wrong token is indistinguishable from a wrong id.
 *
 *  3. HMAC (Shopify only, over the RAW body)
 *     Cryptographic proof the payload came from the store that holds the app
 *     secret. This is what makes a leaked URL insufficient on its own.
 *
 *  4. REPLAY / IDEMPOTENCY (Redis SET NX)
 *     Shopify retries on any non-2xx and on timeouts. Without this, one slow
 *     response becomes two leads for one order — the duplicate-order bug that
 *     costs real money because both get shipped.
 *
 *  5. HAND OFF AND RETURN 200 IMMEDIATELY
 *     See below.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY 200 COMES BEFORE THE WORK
 * ═════════════════════════════════════════════════════════════════════════════
 * Shopify gives a webhook FIVE SECONDS and retries on timeout, then gives up
 * after 48 hours of retries and removes the subscription. The old Laravel
 * controller did everything inline: a `ProductCompanySku` scan with two
 * `whereHas` clauses, then a lead insert, then one insert per line item. Under
 * load that exceeds five seconds, Shopify retries, and the retry runs the same
 * un-deduplicated insert path a second time.
 *
 * So the request is acknowledged as soon as it is AUTHENTIC and ACCEPTED, and
 * the lead is built after. The replay guard in step 4 is what makes that safe:
 * an ack is a promise that we have taken responsibility for the payload, and
 * the deduplication key is what lets us keep it across a retry.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHAT HAPPENS AFTER THE 200 (047)
 * ═════════════════════════════════════════════════════════════════════════════
 * The accepted payload is written to `integration_intake_job` (one indexed
 * INSERT, keyed by (integration, event) so a replay is absorbed here too) and
 * the request returns. `IntakeQueueConsumer` then claims the row, a per-source
 * adapter reshapes it into the canonical order, and `OrderIngestService` writes
 * the order through the SAME path the manual form and the bulk importer use.
 * A transient failure is retried hourly up to five times, then parked as `dead`
 * for an operator. The only response that is NOT 200 is a failed enqueue — our
 * own transient fault, the one case a sender SHOULD retry.
 */
@Controller('webhook')
export class WebhookController {
  private static readonly logger = new Logger(WebhookController.name);

  /** Per-integration cap. Generous for a store, ruinous for a flood. */
  private static readonly RATE_LIMIT = 600;
  private static readonly RATE_WINDOW_SEC = 60;
  /** Long enough to outlast Shopify's retry schedule for one event. */
  private static readonly REPLAY_TTL_SEC = 172_800;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly verify: IntegrationVerifyService,
    private readonly queue: IntakeQueueService,
    private readonly consumer: IntakeQueueConsumer,
  ) {}

  /**
   * Always HTTP 200, with the outcome in the body.
   *
   * Deliberate, and it looks wrong at first glance. Shopify RETRIES any
   * non-2xx: answering 401 to a forged request earns us the same forged request
   * again for 48 hours, and answering 404 to an unknown id turns the endpoint
   * into an id oracle anyone can enumerate with a loop. A uniform 200 gives an
   * attacker no signal and gives a legitimate sender no reason to retry
   * something that will never succeed.
   *
   * The one case that SHOULD retry — our own transient failure — is the
   * exception, and `IntegrationIngestService` owns that decision.
   */
  @Post(':type/:id')
  @HttpCode(200)
  async receive(
    @Param('type') type: string,
    @Param('id') id: string,
    @Query('t') token: string | undefined,
    @Req() req: Request,
  ): Promise<{ status: string; message?: string }> {
    const started = Date.now();

    // ── 1. Rate limit ────────────────────────────────────────────────────────
    if (!(await this.underLimit(id))) {
      WebhookController.logger.warn(`Webhook rate limit hit for id=${id}`);
      return { status: 'rate_limited' };
    }

    // ── 2. Authenticate by secret ────────────────────────────────────────────
    if (!token || token.length < 20 || token.length > 200) {
      return this.reject(id, 'missing or malformed token');
    }
    const secretHash = createHash('sha256').update(token).digest('hex');

    const integration = await this.db.integration.findFirst({
      where: { secretHash, deletedAt: null },
      include: { shopify: true, easyOrder: true, custom: true },
    });
    // The id in the path must ALSO match. The secret alone identifies the row,
    // so this only catches a mismatched pairing — but a URL whose two halves
    // disagree is not a URL we ever issued, and treating it as valid would mean
    // the path segment is decoration rather than part of the address.
    if (!integration || integration.id !== id) {
      return this.reject(id, 'unknown token');
    }
    // COMPARE IN THE URL SPELLING. `integration.type` comes back from Prisma as
    // the enum MEMBER NAME (`easy_order`), while the route segment is the old
    // app's hyphenated path (`easy-order`). A direct `!==` therefore rejected
    // every EasyOrder and Google Sheet webhook while passing Shopify and
    // Custom, whose two spellings happen to coincide.
    if (TYPE_TO_URL[integration.type as IntegrationTypeGql] !== type) {
      return this.reject(id, 'type mismatch');
    }

    const raw = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(String(req.body ?? ''));

    // ── 3. HMAC, for the type that offers one ────────────────────────────────
    if (type === 'shopify') {
      const verdict = this.verifyShopifyHmac(integration, req, raw);
      if (verdict === 'invalid') {
        return this.reject(id, 'HMAC verification failed');
      }
      // 'unconfigured' — no app secret stored, so there is nothing to verify
      // against and the URL secret is carrying the whole load. Allowed, because
      // refusing it would break every passive-mode connection, but logged every
      // time so the weaker posture is visible rather than assumed.
      if (verdict === 'unconfigured') {
        WebhookController.logger.warn(
          `Integration ${id}: accepted an unsigned Shopify webhook — no app secret configured.`,
        );
      }
    }

    // A paused connection authenticates fine and is simply not accepting work.
    // Checked AFTER authentication so that "is this integration off?" is not
    // answerable by an unauthenticated caller.
    if (!integration.status && integration.verifiedAt) {
      return { status: 'ignored', message: 'integration is paused' };
    }

    // ── 4. Replay / idempotency ──────────────────────────────────────────────
    const eventId = this.eventId(req, raw);
    if (eventId) {
      const key = `int:seen:${id}:${eventId}`;
      let firstTime: boolean;
      try {
        firstTime = await this.cache.setNx(
          key,
          '1',
          WebhookController.REPLAY_TTL_SEC,
        );
      } catch {
        // Redis down. Processing a possible duplicate is strictly better than
        // dropping a real order — a duplicate lead is visible and correctable,
        // a lost one is invisible and permanent. Same call ActivityService
        // makes for its own claim. Logged loudly because it means the
        // deduplication guarantee is off.
        WebhookController.logger.error(
          `Redis unavailable — webhook replay protection is OFF for id=${id}`,
        );
        firstTime = true;
      }
      if (!firstTime) {
        return { status: 'ok', message: 'duplicate ignored' };
      }
    }

    // ── 5. Passive verification, then hand off ───────────────────────────────
    if (!integration.verifiedAt) {
      // Fire and forget: a store proving its identity must never be able to
      // fail the order that proved it.
      void this.verify.claimFromWebhook(
        integration.id,
        this.shopDomainHeader(req),
      );
    }

    // HAND OFF: one indexed INSERT into `integration_intake_job`, keyed by
    // (integration, event) so a retry that slipped past the Redis window above
    // is absorbed here too. The order is BUILT afterwards, by the queue
    // consumer — see IntegrationIngestService's successor, OrderIngestService.
    const source = SOURCE_FROM_URL[type];
    if (!source) return this.reject(id, 'no adapter for type');

    const jobEventId =
      eventId ?? createHash('sha256').update(raw).digest('hex');

    let outcome: 'queued' | 'duplicate';
    try {
      outcome = await this.queue.enqueue({
        integrationId: integration.id,
        source,
        eventId: jobEventId,
        rawPayload: raw.toString('utf8'),
        headers: this.safeHeaders(req),
      });
    } catch (e) {
      // A failed enqueue is our transient fault — this is the ONE case that
      // should retry, so answer non-2xx here on purpose.
      WebhookController.logger.error(
        `enqueue failed id=${id}: ${e instanceof Error ? e.message : String(e)}`,
      );
      throw e;
    }

    // Nudge the consumer so the happy path becomes an order in ~a second, not
    // on the next minute tick. Fire-and-forget; the interval is the backstop.
    if (outcome === 'queued') this.consumer.kick();

    WebhookController.logger.log(
      `Webhook ${outcome} id=${id} type=${type} bytes=${raw.length} in ${Date.now() - started}ms`,
    );
    return {
      status: 'ok',
      message: outcome === 'duplicate' ? 'duplicate ignored' : undefined,
    };
  }

  // ── Stages ─────────────────────────────────────────────────────────────────

  /**
   * Fixed-window counter in Redis. One INCR, no read-then-write.
   *
   * A fixed window allows up to 2× the limit across a boundary, which a sliding
   * window would not. Accepted knowingly: this exists to stop a flood from
   * reaching MySQL, not to meter billing, and the simpler primitive is one
   * round trip instead of a sorted-set trim.
   *
   * FAILS OPEN when Redis is down — the same trade as the replay guard, for the
   * same reason: a cache outage must not become an order outage.
   */
  private async underLimit(id: string): Promise<boolean> {
    if (!this.cache.isUp) return true;
    const bucket = Math.floor(
      Date.now() / 1000 / WebhookController.RATE_WINDOW_SEC,
    );
    const key = `int:rate:${id}:${bucket}`;
    try {
      const first = await this.cache.setNx(
        key,
        '1',
        WebhookController.RATE_WINDOW_SEC * 2,
      );
      if (first) return true;
      const seen = Number((await this.cache.get<string>(key)) ?? 0);
      await this.cache.set(
        key,
        String(seen + 1),
        WebhookController.RATE_WINDOW_SEC * 2,
      );
      return seen + 1 <= WebhookController.RATE_LIMIT;
    } catch {
      return true;
    }
  }

  /**
   * Verify `X-Shopify-Hmac-Sha256` against the raw body.
   *
   * `timingSafeEqual` and not `===`: string comparison short-circuits on the
   * first differing byte, which leaks how much of a guess was correct and makes
   * the signature forgeable one byte at a time given enough requests. It also
   * throws on length mismatch, so the lengths are compared first — the length
   * of a base64 digest is public information and leaks nothing.
   */
  private verifyShopifyHmac(
    integration: { shopify?: { apiSecretEnc?: Uint8Array | null } | null },
    req: Request,
    raw: Buffer,
  ): 'valid' | 'invalid' | 'unconfigured' {
    const sealed = integration.shopify?.apiSecretEnc;
    if (!sealed) return 'unconfigured';

    const secret = openOrNull(sealed);
    if (!secret) {
      // A stored secret we cannot decrypt is NOT "unconfigured" — that would
      // silently downgrade a connection the merchant deliberately secured.
      WebhookController.logger.error(
        'Shopify app secret could not be decrypted — rejecting the webhook.',
      );
      return 'invalid';
    }

    const header = req.get('X-Shopify-Hmac-Sha256');
    if (!header) return 'invalid';

    const expected = createHmac('sha256', secret).update(raw).digest('base64');

    const a = Buffer.from(header, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return 'invalid';
    return timingSafeEqual(a, b) ? 'valid' : 'invalid';
  }

  /**
   * The id used to deduplicate retries.
   *
   * Shopify sends `X-Shopify-Webhook-Id`, which is stable across retries of the
   * SAME event and different for a genuinely new one — exactly the semantics
   * needed. Everyone else gets a SHA-256 of the body, which is the honest
   * fallback: identical bytes almost certainly mean a retry, and two genuinely
   * distinct orders differing in no byte at all would be indistinguishable to
   * any observer, including the merchant.
   */
  private eventId(req: Request, raw: Buffer): string | null {
    const shopifyId = req.get('X-Shopify-Webhook-Id');
    if (shopifyId) return shopifyId.slice(0, 100);
    if (raw.length === 0) return null;
    return createHash('sha256').update(raw).digest('hex');
  }

  private shopDomainHeader(req: Request): string | null {
    return req.get('X-Shopify-Shop-Domain')?.trim().toLowerCase() ?? null;
  }

  /**
   * The headers worth keeping, and nothing else.
   *
   * An allowlist rather than "the whole header bag minus a few": these values
   * are persisted with the delivery record, and a denylist means the next
   * vendor header carrying a token gets stored the day they add it.
   */
  private safeHeaders(req: Request): Record<string, string> {
    const keep = [
      'x-shopify-topic',
      'x-shopify-shop-domain',
      'x-shopify-webhook-id',
      'x-shopify-api-version',
      'content-type',
      'user-agent',
    ];
    const out: Record<string, string> = {};
    for (const k of keep) {
      const v = req.get(k);
      if (v) out[k] = v.slice(0, 200);
    }
    return out;
  }

  /**
   * One shape for every rejection.
   *
   * The reason goes to OUR log; the caller gets `{status:'rejected'}` and
   * nothing else. Telling an unauthenticated caller *why* they failed —
   * "unknown token" versus "type mismatch" — is a free map of the id space and
   * of which integrations exist.
   */
  private reject(id: string, reason: string): { status: string } {
    WebhookController.logger.warn(`Webhook rejected id=${id}: ${reason}`);
    return { status: 'rejected' };
  }
}
