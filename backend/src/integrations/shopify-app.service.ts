/**
 * Official Shopify app (137) — the OAuth install that replaces "paste your own app secret".
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE FLOW
 * ═════════════════════════════════════════════════════════════════════════════
 *  1. `GET /integrations/shopify-app/install?shop=<x>.myshopify.com` → `installUrl` stores a
 *     one-time `state` nonce (10 min) bound to that shop and 302s to Shopify's consent screen.
 *  2. Shopify redirects to `/integrations/shopify-app/callback?code&hmac&shop&state&timestamp`.
 *     `handleCallback` verifies the query HMAC, the shop, the timestamp and the nonce, swaps the code
 *     for an EXPIRING offline token pair, and parks it SEALED in Redis for 30 min under a random
 *     grant id. The browser is sent to the frontend `/shopify/connect?g=<grant>`.
 *  3. The merchant (logged in) picks country / market / fee profile / products; `connect` consumes
 *     the grant once, creates the integration through the SAME `IntegrationsService.save` the
 *     wizard uses (born verified + live, app-managed) and subscribes `orders/create` and
 *     `app/uninstalled` on the shop, pointed at the existing `/webhook/shopify/:id?t=` funnel.
 *  4. Webhooks are signed by Shopify with OUR client secret (`SHOPIFY_APP_CLIENT_SECRET`), checked
 *     in `WebhookController`; everything after that is the unchanged intake pipeline.
 *
 * Inert until `SHOPIFY_APP_CLIENT_ID/SECRET/REDIRECT_URI` are set: `configured` is false and every
 * entry point fails closed, so deploying this changes nothing for existing connections.
 *
 * TOKENS: Shopify requires expiring offline tokens for apps created on/after 2026-12-01
 * (1 h access, 90 d rotating refresh). Both are kept sealed on `integration_shopify`; `accessToken`
 * refreshes under a row lock because a refresh ROTATES the refresh token — two racing refreshes
 * would otherwise strand the shop.
 */
import { Injectable, Logger } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AppException } from '../common/errors/app.exception';
import { open, seal } from '../common/crypto/secret-box';
import { IntegrationsService, type ShopifyAppTarget } from './integrations.service';
import {
  IntegrationMarket,
  IntegrationTypeGql,
  SaveIntegrationInput,
} from './integrations.models';

export const SHOPIFY_API_VERSION = '2026-10';
const SHOP_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;
const STATE_TTL_SEC = 10 * 60;
const GRANT_TTL_SEC = 30 * 60;
const MAX_QUERY_AGE_SEC = 10 * 60;
const REFRESH_SKEW_MS = 2 * 60 * 1000;
const HTTP_TIMEOUT_MS = 15_000;
const DEFAULT_SCOPES = 'read_orders,read_products';

const CREATE_WEBHOOK = `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
  webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
    webhookSubscription { id }
    userErrors { field message }
  }
}`;

interface TokenResponse {
  access_token?: unknown;
  scope?: unknown;
  expires_in?: unknown;
  refresh_token?: unknown;
  refresh_token_expires_in?: unknown;
}

interface Grant {
  shop: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
  refreshExpiresAt: number | null;
  scope: string;
}

export interface ConnectShopifyAppArgs {
  grant: string;
  storeName: string;
  countryId: number;
  market: IntegrationMarket;
  feeProfileId: number;
  skuIds: string[];
}

export function normalizeShop(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  return s.length <= 255 && SHOP_RE.test(s) ? s : null;
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

@Injectable()
export class ShopifyAppService {
  private static readonly logger = new Logger(ShopifyAppService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly integrations: IntegrationsService,
  ) {}

  get configured(): boolean {
    return (
      !!process.env.SHOPIFY_APP_CLIENT_ID?.trim() &&
      !!process.env.SHOPIFY_APP_CLIENT_SECRET?.trim() &&
      !!process.env.SHOPIFY_APP_REDIRECT_URI?.trim()
    );
  }

  private get clientId(): string {
    return process.env.SHOPIFY_APP_CLIENT_ID!.trim();
  }
  private get clientSecret(): string {
    return process.env.SHOPIFY_APP_CLIENT_SECRET!.trim();
  }
  private get scopes(): string {
    return process.env.SHOPIFY_APP_SCOPES?.trim() || DEFAULT_SCOPES;
  }

  private static stateKey(state: string): string {
    return `shopify:state:${state}`;
  }
  private static grantKey(grant: string): string {
    return `shopify:grant:${grant}`;
  }

  /* ── Step 1: install redirect ─────────────────────────────────────────── */

  /** The Shopify consent URL for `shop`, or null when the app is off / the shop is not a shop. */
  async installUrl(shopRaw: unknown): Promise<string | null> {
    const shop = normalizeShop(shopRaw);
    if (!this.configured || !shop) return null;
    const state = randomBytes(24).toString('base64url');
    // `setNx` throws when Redis is down: a nonce we could not store must fail the install loudly.
    await this.cache.setNx(ShopifyAppService.stateKey(state), shop, STATE_TTL_SEC);
    const q = new URLSearchParams({
      client_id: this.clientId,
      scope: this.scopes,
      redirect_uri: process.env.SHOPIFY_APP_REDIRECT_URI!.trim(),
      state,
    });
    return `https://${shop}/admin/oauth/authorize?${q.toString()}`;
  }

  /* ── Step 2: callback → grant ─────────────────────────────────────────── */

  /**
   * Shopify signs the callback query: remove `hmac`, sort the rest, HMAC-SHA256 (hex) with the client
   * secret. The page does not say whether values are signed decoded or as sent, so both spellings of
   * the same pairs are tried — each is a keyed MAC over exactly the received parameters.
   */
  verifyQueryHmac(rawQuery: string): boolean {
    if (!this.configured) return false;
    const pairs = rawQuery
      .replace(/^\?/, '')
      .split('&')
      .filter(Boolean)
      .map((p) => {
        const i = p.indexOf('=');
        return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)];
      });
    const sent = pairs.find(([k]) => k === 'hmac')?.[1];
    if (!sent) return false;
    const rest = pairs.filter(([k]) => k !== 'hmac');
    const dec = (s: string): string => {
      try {
        return decodeURIComponent(s.replace(/\+/g, ' '));
      } catch {
        return s;
      }
    };
    const build = (f: (s: string) => string): string =>
      rest
        .map(([k, v]) => `${f(k)}=${f(v)}`)
        .sort()
        .join('&');
    const mac = (msg: string): string => createHmac('sha256', this.clientSecret).update(msg).digest('hex');
    const want = sent.toLowerCase();
    return safeEqual(want, mac(build(dec))) || safeEqual(want, mac(build((s) => s)));
  }

  /** Validate the callback and exchange its code. Returns the grant id for the setup page. */
  async handleCallback(rawQuery: string, query: Record<string, unknown>): Promise<string> {
    if (!this.configured) {
      throw AppException.validation('The Shopify app is not configured on the server.');
    }
    const shop = normalizeShop(query.shop);
    const code = typeof query.code === 'string' ? query.code : '';
    const state = typeof query.state === 'string' ? query.state : '';
    const ts = Number(query.timestamp);
    if (!shop || !code || code.length > 512 || !state || state.length > 128) {
      throw AppException.validation('Shopify sent an incomplete install request.');
    }
    if (!this.verifyQueryHmac(rawQuery)) {
      throw AppException.validation('Shopify install signature is invalid.');
    }
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_QUERY_AGE_SEC) {
      throw AppException.validation('This Shopify install link expired. Install again.');
    }
    // Single use, and bound to the shop it was issued for.
    const bound = await this.cache.getDel(ShopifyAppService.stateKey(state));
    if (!bound || bound !== shop) {
      throw AppException.validation('This Shopify install link expired. Install again.');
    }

    const tok = await this.tokenRequest(shop, {
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code,
      expiring: '1',
    });

    const grantId = randomBytes(24).toString('base64url');
    await this.stash(grantId, tok.grant(shop));
    return grantId;
  }

  private async tokenRequest(
    shop: string,
    form: Record<string, string>,
  ): Promise<{ grant: (shop: string) => Grant }> {
    let res: Response;
    try {
      res = await fetch(`https://${shop}/admin/oauth/access_token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams(form),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
    } catch {
      throw AppException.validation('Could not reach Shopify. Try installing again.');
    }
    const b = (await res.json().catch(() => null)) as TokenResponse | null;
    if (!res.ok || typeof b?.access_token !== 'string' || !b.access_token) {
      ShopifyAppService.logger.warn(`token request refused for ${shop}: HTTP ${res.status}`);
      throw AppException.validation('Shopify rejected the authorization. Try installing again.');
    }
    const now = Date.now();
    const expiresIn = Number(b.expires_in);
    const refreshIn = Number(b.refresh_token_expires_in);
    return {
      grant: (s) => ({
        shop: s,
        accessToken: b.access_token as string,
        refreshToken: typeof b.refresh_token === 'string' && b.refresh_token ? b.refresh_token : null,
        // No `expires_in` = a non-expiring token; treat it as long-lived rather than expired.
        expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now + expiresIn * 1000 : now + 3600_000,
        refreshExpiresAt: Number.isFinite(refreshIn) && refreshIn > 0 ? now + refreshIn * 1000 : null,
        scope: typeof b.scope === 'string' ? b.scope : '',
      }),
    };
  }

  private async stash(grantId: string, g: Grant): Promise<void> {
    await this.cache.setNx(
      ShopifyAppService.grantKey(grantId),
      seal(JSON.stringify(g)).toString('base64'),
      GRANT_TTL_SEC,
    );
  }

  /* ── Step 3: setup → integration + webhooks ───────────────────────────── */

  async connect(args: ConnectShopifyAppArgs, actorId: bigint): Promise<string> {
    const raw = await this.cache.getDel(ShopifyAppService.grantKey(args.grant));
    if (!raw) {
      throw AppException.validation('This install link expired. Install the app again from Shopify.');
    }
    const g = JSON.parse(open(Buffer.from(raw, 'base64'))) as Grant;

    const taken = await this.db.integrationShopify.findUnique({
      where: { shopDomain: g.shop },
      select: { id: true },
    });
    if (taken) {
      await this.stash(args.grant, g).catch(() => undefined);
      throw AppException.validation(
        'This Shopify store is already connected. Disconnect the existing connection first.',
      );
    }

    let createdTargetId: number | null = null;
    try {
      const target: ShopifyAppTarget = {
        shopDomain: g.shop,
        adminTokenEnc: new Uint8Array(seal(g.accessToken)),
        refreshTokenEnc: g.refreshToken ? new Uint8Array(seal(g.refreshToken)) : null,
        tokenExpiresAt: new Date(g.expiresAt),
        refreshExpiresAt: g.refreshExpiresAt ? new Date(g.refreshExpiresAt) : null,
        scopes: g.scope.slice(0, 512),
      };
      const input = Object.assign(new SaveIntegrationInput(), {
        type: IntegrationTypeGql.shopify,
        storeName: args.storeName,
        storefrontUrl: `https://${g.shop}`,
        countryId: args.countryId,
        market: args.market,
        feeProfileId: args.feeProfileId,
        skuIds: args.skuIds,
      });
      const saved = await this.integrations.save(input, actorId, { shopifyApp: target });
      createdTargetId =
        (
          await this.db.integration.findUnique({
            where: { id: saved.id },
            select: { shopifyId: true },
          })
        )?.shopifyId ?? null;

      // `saved.webhookUrl` already carries `?t=<token>` — it is only ever visible here.
      await this.subscribe(g.shop, g.accessToken, 'ORDERS_CREATE', saved.webhookUrl);
      await this.subscribe(g.shop, g.accessToken, 'APP_UNINSTALLED', `${saved.webhookUrl}&e=uninstall`);
      return saved.id;
    } catch (e) {
      // Never leave a live-looking connection with no webhook behind it.
      if (createdTargetId != null) {
        await this.db.integrationShopify.delete({ where: { id: createdTargetId } }).catch(() => undefined);
        await this.cache.bumpVersion(IntegrationsService.NS);
      }
      await this.stash(args.grant, g).catch(() => undefined);
      throw e;
    }
  }

  private async subscribe(shop: string, token: string, topic: string, uri: string): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
        body: JSON.stringify({ query: CREATE_WEBHOOK, variables: { topic, sub: { uri } } }),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
    } catch {
      throw AppException.validation('Could not reach Shopify. Press Connect again.');
    }
    const body = (await res.json().catch(() => null)) as {
      errors?: unknown;
      data?: { webhookSubscriptionCreate?: { userErrors?: Array<{ message?: string }> } };
    } | null;
    const userErrors = body?.data?.webhookSubscriptionCreate?.userErrors ?? [];
    if (!res.ok || body?.errors || userErrors.length) {
      // Shopify's text goes to the log only — it is not for the merchant.
      ShopifyAppService.logger.error(
        `webhookSubscriptionCreate(${topic}) failed for ${shop}: HTTP ${res.status} ${JSON.stringify(body?.errors ?? userErrors).slice(0, 500)}`,
      );
      throw AppException.validation(
        'Shopify would not let us subscribe to your orders. Check the app has the orders permission, then press Connect again.',
      );
    }
  }

  /* ── Token upkeep ─────────────────────────────────────────────────────── */

  /**
   * A valid Admin API token for one app-managed store, refreshing it when it is about to expire.
   * `FOR UPDATE` serialises concurrent refreshes (a refresh rotates the refresh token).
   */
  async accessToken(shopifyRowId: number): Promise<string> {
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{
          shop_domain: string | null;
          admin_token_enc: Buffer | null;
          refresh_token_enc: Buffer | null;
          token_expires_at: Date | null;
          app_managed: number | bigint | boolean;
        }>
      >`SELECT shop_domain, admin_token_enc, refresh_token_enc, token_expires_at, app_managed
          FROM integration_shopify WHERE id = ${shopifyRowId} FOR UPDATE`;
      const r = rows[0];
      if (!r || !Number(r.app_managed) || !r.shop_domain || !r.admin_token_enc) {
        throw AppException.validation('This Shopify store is not connected through the app.');
      }
      if (r.token_expires_at && r.token_expires_at.getTime() - Date.now() > REFRESH_SKEW_MS) {
        return open(r.admin_token_enc);
      }
      if (!r.refresh_token_enc) {
        throw AppException.validation('Shopify access expired. Reinstall the app.');
      }
      const tok = await this.tokenRequest(r.shop_domain, {
        client_id: this.clientId,
        client_secret: this.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: open(r.refresh_token_enc),
      });
      const g = tok.grant(r.shop_domain);
      await tx.integrationShopify.update({
        where: { id: shopifyRowId },
        data: {
          adminTokenEnc: new Uint8Array(seal(g.accessToken)),
          refreshTokenEnc: g.refreshToken ? new Uint8Array(seal(g.refreshToken)) : null,
          tokenExpiresAt: new Date(g.expiresAt),
          refreshExpiresAt: g.refreshExpiresAt ? new Date(g.refreshExpiresAt) : null,
        },
      });
      return g.accessToken;
    });
  }

  /* ── Mandatory compliance webhooks ────────────────────────────────────── */

  /** `X-Shopify-Hmac-Sha256` over the RAW body, keyed with the client secret (base64). */
  verifyWebhookHmac(header: string | undefined, raw: Buffer): boolean {
    if (!this.configured || !header) return false;
    const expected = createHmac('sha256', this.clientSecret).update(raw).digest('base64');
    return safeEqual(header.trim(), expected);
  }

  /**
   * customers/data_request, customers/redact, shop/redact. We keep no customer record outside the
   * merchant's own orders, which belong to the merchant, so the first two are acknowledged and logged
   * for the operator. `shop/redact` (48 h after uninstall) wipes the stored tokens.
   */
  async handleCompliance(topic: string | undefined, raw: Buffer): Promise<void> {
    let shop: string | null = null;
    try {
      shop = normalizeShop((JSON.parse(raw.toString('utf8')) as { shop_domain?: unknown }).shop_domain);
    } catch {
      shop = null;
    }
    ShopifyAppService.logger.log(`compliance ${topic ?? '?'} for ${shop ?? 'unknown shop'}`);
    if (topic === 'shop/redact' && shop) {
      await this.db.integrationShopify.updateMany({
        where: { shopDomain: shop, appManaged: true },
        data: { adminTokenEnc: null, refreshTokenEnc: null, tokenExpiresAt: null, refreshExpiresAt: null },
      });
    }
  }
}
