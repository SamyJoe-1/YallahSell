import {
  Controller,
  HttpCode,
  Logger,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { clientIp } from '../common/net/client-ip';
import { WebhookShield } from './webhook.shield';
import type { Request } from 'express';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { openOrNull } from '../common/crypto/secret-box';
import { IntegrationVerifyService } from './integration-verify.service';
import { IntegrationsService, TYPE_TO_URL } from './integrations.service';
import type { IntegrationTypeGql } from './integrations.models';
import { listenKey } from './integration-listen';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
import { SOURCE_FROM_URL } from './adapters';
import { isIgnoredOrder } from './ignored-order';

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
  /**
   * The ONE message for every failure before the caller is authenticated (missing / unknown token,
   * type mismatch, bad signature). Identical for all of them on purpose, so it reveals nothing about
   * which integrations exist — but a platform reviewer still learns what to fix.
   */
  static readonly NOT_AUTHENTICATED =
    'Not accepted: this webhook URL is not an active YallahSell integration, or the signature is invalid. Reinstall the app.';

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly verify: IntegrationVerifyService,
    private readonly queue: IntakeQueueService,
    private readonly consumer: IntakeQueueConsumer,
    private readonly shield: WebhookShield,
  ) {}

  /**
   * SALLA APP-LEVEL WEBHOOK — `POST /webhook/salla` (one URL for the whole app).
   *
   * Salla's partner portal takes ONE webhook URL for the app, shared by every
   * store that installs it, so there is no per-integration token in the path.
   * Trust therefore comes from the app's signing secret (`SALLA_WEBHOOK_SECRET`,
   * from the Salla app settings): `X-Salla-Signature` = hex HMAC-SHA256 of the
   * raw body, or the Token strategy via `Authorization`. Unset secret => FAIL
   * CLOSED (there is no URL token to fall back on).
   *
   * The store is identified by the payload's `merchant` id, matched against
   * `integration_salla.merchant_id` (the merchant enters their Salla store id on
   * the integration). Unknown / paused stores are acknowledged with 200 and
   * dropped so Salla does not retry. After that it is the same replay-guard,
   * enqueue, kick hand-off as the per-integration route.
   */
  @Post('salla')
  @HttpCode(200)
  async receiveSallaApp(
    @Req() req: Request,
  ): Promise<{ status: string; message?: string }> {
    const raw = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(String(req.body ?? ''));

    const appSecret = process.env.SALLA_WEBHOOK_SECRET?.trim();
    if (!appSecret) {
      WebhookController.logger.error(
        'SALLA_WEBHOOK_SECRET is not set — rejecting the Salla app webhook.',
      );
      return { status: 'rejected' };
    }
    if (!this.sallaSecretMatches(appSecret, req, raw)) {
      return this.reject('salla-app', 'Salla signature/token verification failed');
    }

    let parsed: Record<string, any> | null = null;
    try {
      const v: unknown = JSON.parse(raw.toString('utf8'));
      parsed =
        v && typeof v === 'object' && !Array.isArray(v)
          ? (v as Record<string, any>)
          : null;
    } catch {
      parsed = null;
    }
    if (!parsed) return this.reject('salla-app', 'body is not a JSON object');
    if (parsed.event !== 'order.created') {
      return { status: 'ignored', message: 'event not consumed' };
    }

    const merchant = String(parsed.merchant ?? '').replace(/[^0-9]/g, '');
    if (!merchant || merchant.length > 18) {
      return this.reject('salla-app', 'missing merchant id');
    }
    if (!(await this.underLimit(`salla:${merchant}`))) {
      return { status: 'rate_limited' };
    }

    const store = await this.db.integrationSalla.findUnique({
      where: { merchantId: BigInt(merchant) },
      select: { id: true },
    });
    const integration = store
      ? await this.db.integration.findFirst({
          where: { sallaId: store.id, deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: { id: true, status: true, verifiedAt: true },
        })
      : null;
    if (!integration) {
      WebhookController.logger.warn(
        `Salla app webhook: no integration linked to merchant ${merchant}`,
      );
      return { status: 'ignored', message: 'store not connected' };
    }
    if (!integration.status && integration.verifiedAt) {
      return { status: 'ignored', message: 'integration is paused' };
    }

    const oid = parsed.data?.id;
    const eventId =
      typeof oid === 'number' || typeof oid === 'string'
        ? `order.created:${String(oid)}`.slice(0, 100)
        : createHash('sha256').update(raw).digest('hex');

    try {
      const firstTime = await this.cache.setNx(
        `int:seen:${integration.id}:${eventId}`,
        '1',
        WebhookController.REPLAY_TTL_SEC,
      );
      if (!firstTime) return { status: 'ok', message: 'duplicate ignored' };
    } catch {
      WebhookController.logger.error('Redis unavailable — Salla replay guard OFF');
    }

    if (!integration.verifiedAt) {
      void this.verify.claimFromWebhook(integration.id, null, merchant);
    }

    const rawPayload = raw.toString('utf8');
    const outcome = await this.queue.enqueue({
      integrationId: integration.id,
      source: 'salla',
      eventId,
      rawPayload,
      headers: this.safeHeaders(req),
      ignored: await isIgnoredOrder(this.db, this.cache, integration.id, 'salla', rawPayload),
    });
    if (outcome === 'queued') this.consumer.kick();
    WebhookController.logger.log(
      `Salla app webhook ${outcome} merchant=${merchant} integration=${integration.id}`,
    );
    return {
      status: 'ok',
      message: outcome === 'duplicate' ? 'duplicate ignored' : undefined,
    };
  }

  /** Signature (hex HMAC of the raw body) or Token (Authorization) match. */
  private sallaSecretMatches(secret: string, req: Request, raw: Buffer): boolean {
    const safeEq = (a: string, b: string): boolean => {
      const x = Buffer.from(a, 'utf8');
      const y = Buffer.from(b, 'utf8');
      return x.length === y.length && timingSafeEqual(x, y);
    };
    const signature = req.get('X-Salla-Signature');
    if (signature) {
      const expected = createHmac('sha256', secret).update(raw).digest('hex');
      return safeEq(signature.trim().toLowerCase(), expected);
    }
    const auth = req.get('Authorization');
    if (auth) return safeEq(auth.replace(/^Bearer\s+/i, '').trim(), secret);
    return false;
  }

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
    /** Lightfunnels only: `uninstall` marks the `app/uninstalled` webhook we registered. */
    @Query('e') event?: string,
  ): Promise<{ status: string; message?: string }> {
    const started = Date.now();

    // ── 1. Rate limit ────────────────────────────────────────────────────────
    if (!(await this.underLimit(id))) {
      WebhookController.logger.warn(`Webhook rate limit hit for id=${id}`);
      return { status: 'rate_limited' };
    }

    // ── 1a. A new Shopify connection being checked live (134). Matched by ID alone so a wrong
    // token or secret can be reported to the person waiting; nothing becomes an order.
    if (type === 'shopify' && (await this.cache.get(listenKey(id)))) {
      const captured = await this.verify.capture(
        id,
        token,
        req.get('X-Shopify-Hmac-Sha256'),
        this.shopDomainHeader(req),
        Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? '')),
      );
      if (captured) return { status: 'received' };
    }

    // ── 2. Authenticate by secret ────────────────────────────────────────────
    if (!token || token.length < 20 || token.length > 200) {
      return this.reject(id, 'missing or malformed token', WebhookController.NOT_AUTHENTICATED);
    }
    const secretHash = createHash('sha256').update(token).digest('hex');

    const integration = await this.db.integration.findFirst({
      where: { secretHash, deletedAt: null },
      include: { shopify: true, easyOrder: true, custom: true, salla: true, lightfunnels: true },
    });
    // The id in the path must ALSO match. The secret alone identifies the row,
    // so this only catches a mismatched pairing — but a URL whose two halves
    // disagree is not a URL we ever issued, and treating it as valid would mean
    // the path segment is decoration rather than part of the address.
    if (!integration || integration.id !== id) {
      // Unknown token: remember it, so the next hit never reaches MySQL again.
      if (!integration) {
        void this.shield.markDead(secretHash, 'rejected', WebhookShield.UNKNOWN_TOKEN_TTL_SEC);
        void this.shield.strike(clientIp(req) ?? 'unknown');
      }
      return this.reject(id, 'unknown token', WebhookController.NOT_AUTHENTICATED);
    }
    // COMPARE IN THE URL SPELLING. `integration.type` comes back from Prisma as
    // the enum MEMBER NAME (`easy_order`), while the route segment is the old
    // app's hyphenated path (`easy-order`). A direct `!==` therefore rejected
    // every EasyOrder and Google Sheet webhook while passing Shopify and
    // Custom, whose two spellings happen to coincide.
    if (TYPE_TO_URL[integration.type as IntegrationTypeGql] !== type) {
      return this.reject(id, 'type mismatch', WebhookController.NOT_AUTHENTICATED);
    }

    // ── 2a. DISABLED (112) — the shield normally destroys the socket before we get here; this is the
    // belt-and-braces path (Redis flushed / cold start). Re-warm the door, answer nothing useful, log nothing.
    if (integration.blockedAt) {
      void this.shield.markDead(secretHash, 'blocked', WebhookShield.PAUSED_OR_ROTATED_TTL_SEC);
      return { status: 'rejected' };
    }

    // 134 — an unverified draft never creates orders and is never verified by passive traffic.
    if (integration.verifyPending) {
      return { status: 'ignored', message: 'integration is not verified yet' };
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
      // 137 — `app/uninstalled` (subscribed with `&e=uninstall`) on an app-managed store: pause it and
      // drop the tokens. HMAC + domain exclusivity below already proved who sent it, so it runs after
      // them; it is placed here only for the HMAC verdict and answers before any order handling.
      if (event === 'uninstall' && integration.shopify?.appManaged) {
        const sentShop = req.get('X-Shopify-Shop-Domain')?.trim().toLowerCase();
        if (sentShop !== integration.shopify.shopDomain?.toLowerCase()) {
          return this.reject(id, 'shop domain does not match this integration');
        }
        await this.db.integration.update({ where: { id }, data: { status: false } });
        await this.db.integrationShopify.update({
          where: { id: integration.shopify.id },
          data: { adminTokenEnc: null, refreshTokenEnc: null, tokenExpiresAt: null, refreshExpiresAt: null },
        });
        await this.cache.bumpVersion(IntegrationsService.NS);
        WebhookController.logger.log(`Shopify app uninstalled — integration ${id} paused.`);
        return { status: 'ok', message: 'uninstalled' };
      }
      // EXCLUSIVE TO ITS STORE: a verified integration only accepts the shop domain it proved at
      // verification. (HMAC with that store's own app secret already proves who signed; this also
      // stops a different store that happens to share a secret from posting into this connection.)
      const claimed = integration.shopify?.shopDomain?.toLowerCase();
      const sent = req.get('X-Shopify-Shop-Domain')?.trim().toLowerCase();
      if (claimed && sent !== claimed) {
        return this.reject(id, 'shop domain does not match this integration');
      }
      // First-call verification may only claim a domain when the request is HMAC-signed; an unsigned
      // caller holding the URL must not be able to bind the integration to a shop name of its choosing.
      if (verdict === 'unconfigured' && !integration.verifiedAt && integration.shopify) {
        return this.reject(id, 'unsigned request cannot verify a Shopify integration');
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

    // ── 3a. Custom: request signing (107) ────────────────────────────────────
    // Once a signing secret exists the URL token is only an address; a valid
    // timestamped HMAC is mandatory. No secret = legacy mode, logged.
    if (type === 'custom') {
      const verdict = this.verifyCustomSignature(integration, req, raw);
      if (verdict === 'invalid') {
        return this.reject(id, 'Custom signature verification failed');
      }
      if (verdict === 'unconfigured') {
        WebhookController.logger.warn(
          `Integration ${id}: accepted an unsigned Custom webhook — no signing secret configured.`,
        );
      }
    }

    // ── 3b. Salla: signature/token, event filter, store identity ─────────────
    // Salla delivers EVERY subscribed event to the one URL. Only `order.created`
    // becomes an order; the rest are acknowledged and dropped (200, so Salla
    // never retries something we will never act on).
    let sallaMerchant: string | null = null;
    let sallaEventId: string | null = null;
    if (type === 'salla') {
      const verdict = this.verifySallaAuth(integration, req, raw);
      if (verdict === 'invalid') {
        return this.reject(id, 'Salla signature/token verification failed');
      }
      if (verdict === 'unconfigured') {
        WebhookController.logger.warn(
          `Integration ${id}: accepted an unsigned Salla webhook — no signing secret configured.`,
        );
      }
      let parsed: Record<string, any> | null = null;
      try {
        const v: unknown = JSON.parse(raw.toString('utf8'));
        parsed =
          v && typeof v === 'object' && !Array.isArray(v)
            ? (v as Record<string, any>)
            : null;
      } catch {
        parsed = null;
      }
      if (!parsed) return this.reject(id, 'Salla body is not a JSON object');
      if (parsed.event !== 'order.created') {
        return { status: 'ignored', message: 'event not consumed' };
      }
      sallaMerchant =
        typeof parsed.merchant === 'number' || typeof parsed.merchant === 'string'
          ? String(parsed.merchant).replace(/[^0-9]/g, '') || null
          : null;
      // Once a store is claimed, a payload from a DIFFERENT merchant on this URL
      // is a leaked/misused URL, not an order for this connection.
      const claimed = integration.salla?.merchantId;
      if (claimed && sallaMerchant && claimed.toString() !== sallaMerchant) {
        return this.reject(id, 'Salla merchant mismatch');
      }
      const oid = parsed.data?.id;
      if (typeof oid === 'number' || typeof oid === 'string') {
        sallaEventId = `order.created:${String(oid)}`.slice(0, 100);
      }
    }

    // ── 3c. Lightfunnels: app-secret HMAC, uninstall, account identity ───────
    // Both webhooks we registered at install land here (`order/confirmed`, and
    // `app/uninstalled` marked `?e=uninstall`). The URL token only addresses the
    // connection; the HMAC (keyed with the app's client secret) proves Lightfunnels sent it.
    let lfEventId: string | null = null;
    if (type === 'lightfunnels') {
      const appSecret = process.env.LIGHTFUNNELS_CLIENT_SECRET?.trim();
      if (!appSecret) {
        WebhookController.logger.error(
          'LIGHTFUNNELS_CLIENT_SECRET is not set — rejecting the Lightfunnels webhook.',
        );
        return { status: 'rejected', message: 'Lightfunnels is not configured on YallahSell yet. Contact support.' };
      }
      if (!this.lightfunnelsHmacOk(appSecret, req, raw)) {
        return this.reject(id, 'Lightfunnels HMAC verification failed', WebhookController.NOT_AUTHENTICATED);
      }
      let node: Record<string, any> | null = null;
      try {
        const v: any = JSON.parse(raw.toString('utf8'));
        const n: unknown = v?.node;
        node = n && typeof n === 'object' && !Array.isArray(n) ? (n as Record<string, any>) : null;
      } catch {
        node = null;
      }
      if (!node) {
        return this.reject(id, 'Lightfunnels body has no node', 'The payload has no "node" object.');
      }

      const lf = integration.lightfunnels;
      const sentAccount = typeof node.account_id === 'string' ? node.account_id.slice(0, 64) : null;

      if (event === 'uninstall') {
        // `node.id` is the account that uninstalled. Once claimed, only that account may pause us.
        if (lf?.accountId && typeof node.id === 'string' && node.id !== lf.accountId) {
          return this.reject(
            id,
            'Lightfunnels uninstall for a different account',
            'This uninstall is for a different Lightfunnels account than the one connected here.',
          );
        }
        await this.db.integration.update({
          where: { id },
          data: { status: false },
        });
        await this.cache.bumpVersion(IntegrationsService.NS);
        WebhookController.logger.log(`Lightfunnels app uninstalled — integration ${id} paused.`);
        return { status: 'ok', message: 'uninstalled' };
      }

      // Once an account is claimed, a payload from a DIFFERENT account on this URL is a
      // leaked/misused URL, not an order for this connection.
      if (lf?.accountId && sentAccount && lf.accountId !== sentAccount) {
        return this.reject(
          id,
          'Lightfunnels account mismatch',
          'This order belongs to a different Lightfunnels account than the one connected to this integration.',
        );
      }
      if (lf && !lf.accountId && sentAccount) {
        if (!(await this.claimLightfunnelsAccount(lf.id, sentAccount))) {
          // uq_lf_account: that Lightfunnels account already feeds another LIVE connection.
          return this.reject(
            id,
            'Lightfunnels account is already connected elsewhere',
            'This Lightfunnels account is already connected to another live YallahSell integration. Pause or delete that one, then place the order again.',
          );
        }
      }
      if (typeof node.id === 'string') {
        lfEventId = `order/confirmed:${node.id}`.slice(0, 100);
      }
    }

    // A paused connection authenticates fine and is simply not accepting work.
    // Checked AFTER authentication so that "is this integration off?" is not
    // answerable by an unauthenticated caller.
    if (!integration.status && integration.verifiedAt) {
      return { status: 'ignored', message: 'integration is paused' };
    }

    // ── 4. Replay / idempotency ──────────────────────────────────────────────
    const eventId = sallaEventId ?? lfEventId ?? this.eventId(req, raw);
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
        sallaMerchant,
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

    // 155 — an order with none of the integration's picked products is stored as `ignored`.
    const rawPayload = raw.toString('utf8');
    const ignored = await isIgnoredOrder(this.db, this.cache, integration.id, source, rawPayload, {
      custom: integration.custom,
    });

    let outcome: 'queued' | 'duplicate' | 'ignored';
    try {
      outcome = await this.queue.enqueue({
        integrationId: integration.id,
        source,
        eventId: jobEventId,
        rawPayload,
        headers: this.safeHeaders(req),
        ignored,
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
    integration: { shopify?: { apiSecretEnc?: Uint8Array | null; appManaged?: boolean } | null },
    req: Request,
    raw: Buffer,
  ): 'valid' | 'invalid' | 'unconfigured' {
    // 137 — installed through OUR app: Shopify signs with our client secret. Never 'unconfigured':
    // a missing env secret must REJECT, not fall back to the URL token alone.
    const appManaged = integration.shopify?.appManaged === true;
    const sealed = integration.shopify?.apiSecretEnc;
    if (!appManaged && !sealed) return 'unconfigured';

    const secret = appManaged
      ? process.env.SHOPIFY_APP_CLIENT_SECRET?.trim() || null
      : openOrNull(sealed!);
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
   * Custom Platform request signing.
   *   X-Timestamp: unix seconds (±5 min, bounds the replay window)
   *   X-Signature: hex HMAC-SHA256(signingSecret, `${timestamp}.${rawBody}`)
   * The timestamp is inside the MAC so it cannot be swapped on a captured
   * request. Constant-time compare; an undecryptable secret rejects.
   */
  private verifyCustomSignature(
    integration: { signingSecretEnc?: Uint8Array | null },
    req: Request,
    raw: Buffer,
  ): 'valid' | 'invalid' | 'unconfigured' {
    const sealed = integration.signingSecretEnc;
    if (!sealed) return 'unconfigured';
    const secret = openOrNull(sealed);
    if (!secret) {
      WebhookController.logger.error(
        'Custom signing secret could not be decrypted — rejecting the webhook.',
      );
      return 'invalid';
    }
    const ts = req.get('X-Timestamp')?.trim();
    const sig = req.get('X-Signature')?.trim().toLowerCase();
    if (!ts || !sig || !/^\d{9,13}$/.test(ts)) return 'invalid';
    let seconds = Number(ts);
    if (seconds > 1e11) seconds = Math.floor(seconds / 1000); // tolerate ms
    if (Math.abs(Date.now() / 1000 - seconds) > 300) return 'invalid';
    const expected = createHmac('sha256', secret)
      .update(`${ts}.`)
      .update(raw)
      .digest('hex');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b) ? 'valid' : 'invalid';
  }

  /**
   * Salla authentication, over the RAW body.
   *
   * Salla offers two strategies, announced in `X-Salla-Security-Strategy`:
   *   Signature — `X-Salla-Signature` = hex HMAC-SHA256(secret, rawBody)
   *   Token     — `Authorization` carries the token itself
   * The secret is the one Salla shows when the webhook is created, stored
   * sealed on `integration_salla.webhook_secret_enc`. Without one, the URL
   * secret alone authenticates (logged, same posture as unsigned Shopify).
   * Comparisons are constant-time.
   */
  private verifySallaAuth(
    integration: { salla?: { webhookSecretEnc?: Uint8Array | null } | null },
    req: Request,
    raw: Buffer,
  ): 'valid' | 'invalid' | 'unconfigured' {
    const sealed = integration.salla?.webhookSecretEnc;
    if (!sealed) return 'unconfigured';
    const secret = openOrNull(sealed);
    if (!secret) {
      WebhookController.logger.error(
        'Salla webhook secret could not be decrypted — rejecting the webhook.',
      );
      return 'invalid';
    }
    const safeEq = (a: string, b: string): boolean => {
      const x = Buffer.from(a, 'utf8');
      const y = Buffer.from(b, 'utf8');
      return x.length === y.length && timingSafeEqual(x, y);
    };
    const signature = req.get('X-Salla-Signature');
    if (signature) {
      const expected = createHmac('sha256', secret).update(raw).digest('hex');
      return safeEq(signature.trim().toLowerCase(), expected)
        ? 'valid'
        : 'invalid';
    }
    const auth = req.get('Authorization');
    if (auth) {
      const token = auth.replace(/^Bearer\s+/i, '').trim();
      return safeEq(token, secret) ? 'valid' : 'invalid';
    }
    return 'invalid';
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
  /**
   * Claim a Lightfunnels account for this connection (`uq_lf_account`).
   *
   * Deleting an integration only soft-deletes its row, and `app/uninstalled` only PAUSES it — either
   * way its Lightfunnels record keeps the account id. Without the release below, uninstall → reinstall
   * (or a second connect of the same store) would have every order refused. So when the holder has no
   * LIVE integration left (deleted or paused), the claim moves to the newest one; a holder that is
   * still live (status on, not deleted) wins — one Lightfunnels account feeds one live connection.
   */
  private async claimLightfunnelsAccount(targetId: number, accountId: string): Promise<boolean> {
    try {
      await this.db.integrationLightfunnels.update({
        where: { id: targetId },
        data: { accountId },
      });
      return true;
    } catch {
      /* held by another row — see below */
    }
    const holder = await this.db.integrationLightfunnels.findUnique({
      where: { accountId },
      select: {
        id: true,
        integrations: { where: { deletedAt: null, status: true }, select: { id: true }, take: 1 },
      },
    });
    if (!holder || holder.id === targetId || holder.integrations.length > 0) return false;
    try {
      await this.db.$transaction([
        this.db.integrationLightfunnels.update({ where: { id: holder.id }, data: { accountId: null } }),
        this.db.integrationLightfunnels.update({ where: { id: targetId }, data: { accountId } }),
      ]);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * `lightfunnels-hmac` = base64 HMAC-SHA256 keyed with the app's client secret. Lightfunnels
   * documents it over `JSON.stringify(parsedBody)`, so the raw bytes are tried first and the
   * re-serialised body second (they differ only when the sender's whitespace/key order does).
   */
  private lightfunnelsHmacOk(secret: string, req: Request, raw: Buffer): boolean {
    const sent = req.get('lightfunnels-hmac')?.trim();
    if (!sent) return false;
    const sentBuf = Buffer.from(sent, 'utf8');
    const matches = (payload: Buffer | string): boolean => {
      const expected = Buffer.from(
        createHmac('sha256', secret).update(payload).digest('base64'),
        'utf8',
      );
      return expected.length === sentBuf.length && timingSafeEqual(expected, sentBuf);
    };
    if (matches(raw)) return true;
    try {
      return matches(JSON.stringify(JSON.parse(raw.toString('utf8'))));
    } catch {
      return false;
    }
  }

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
      'x-salla-security-strategy',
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
  private reject(
    id: string,
    reason: string,
    /** Only for a caller that is already AUTHENTICATED, or the one uniform pre-auth message. */
    publicMessage?: string,
  ): { status: string; message?: string } {
    WebhookController.logger.warn(`Webhook rejected id=${id}: ${reason}`);
    return publicMessage ? { status: 'rejected', message: publicMessage } : { status: 'rejected' };
  }
}
