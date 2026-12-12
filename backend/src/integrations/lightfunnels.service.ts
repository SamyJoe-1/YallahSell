/**
 * Lightfunnels install flow (136).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE FLOW — what a merchant sees, and what we do behind it
 * ═════════════════════════════════════════════════════════════════════════════
 *  1. The merchant clicks Install on the YallahSell app INSIDE Lightfunnels and approves once.
 *  2. Lightfunnels redirects the browser to `GET /integrations/lightfunnels/callback?code=…`.
 *     `handleCallback` swaps the one-time code for an access token and parks it, SEALED, in
 *     Redis for 30 minutes under a random grant id; the browser is sent to the frontend
 *     `/lightfunnels/connect?g=<grant>` (which makes them log in first if they are not).
 *  3. The merchant picks country / market / products there; `connect` consumes the grant
 *     (single use), creates the integration through the SAME `IntegrationsService.save`
 *     the wizard uses, and registers the two webhooks with Lightfunnels itself.
 *  4. From then on every `order/confirmed` is a POST to `/webhook/lightfunnels/:id?t=…` — the
 *     existing webhook funnel — and becomes an order through the intake queue.
 *
 * WHY NO TOKENS ARE STORED: the order webhook carries the complete order, so nothing is read back
 * from the Lightfunnels API after install. The access token (2 h) only has to live long enough to
 * register the webhooks; keeping a rotating refresh token we never use would be a liability.
 *
 * WHY `order/confirmed`, not `order/created`: created fires before the customer finishes the
 * upsells/downsells, so it can miss items; confirmed fires once the order is complete.
 */
import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AppException } from '../common/errors/app.exception';
import { open, seal } from '../common/crypto/secret-box';
import { IntegrationsService } from './integrations.service';
import {
  IntegrationMarket,
  IntegrationTypeGql,
  SaveIntegrationInput,
} from './integrations.models';

const TOKEN_URL = 'https://api.lightfunnels.com/api/v3/access_token';
const GRAPHQL_URL = 'https://services.lightfunnels.com/api/v2';
const GRANT_TTL_SEC = 30 * 60;
const HTTP_TIMEOUT_MS = 15_000;

const CREATE_WEBHOOK = `mutation CreateWebhookMutation($node: WebhookInput!) {
  createWebhook(node: $node) { type settings url }
}`;

export interface ConnectLightfunnelsArgs {
  grant: string;
  storeName: string;
  countryId: number;
  market: IntegrationMarket;
  feeProfileId: number;
  skuIds: string[];
  userId?: string;
}

@Injectable()
export class LightfunnelsService {
  private static readonly logger = new Logger(LightfunnelsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly integrations: IntegrationsService,
  ) {}

  private static grantKey(grant: string): string {
    return `lf:grant:${grant}`;
  }

  /** Configured only when the app credentials and the registered redirect URI are all set. */
  get configured(): boolean {
    return (
      !!process.env.LIGHTFUNNELS_CLIENT_ID?.trim() &&
      !!process.env.LIGHTFUNNELS_CLIENT_SECRET?.trim() &&
      !!process.env.LIGHTFUNNELS_REDIRECT_URI?.trim()
    );
  }

  /* ── Step 2: code → grant ─────────────────────────────────────────────── */

  /** Exchange the one-time `code` and park the access token. Returns the grant id. */
  async handleCallback(code: string): Promise<string> {
    if (!this.configured) {
      throw AppException.validation('The Lightfunnels app is not configured on the server.');
    }
    if (!code || code.length > 512) {
      throw AppException.validation('Lightfunnels sent no authorization code.');
    }

    let res: Response;
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          // Must be byte-identical to the one the consent screen used.
          redirect_uri: process.env.LIGHTFUNNELS_REDIRECT_URI!.trim(),
          client_id: process.env.LIGHTFUNNELS_CLIENT_ID!.trim(),
          client_secret: process.env.LIGHTFUNNELS_CLIENT_SECRET!.trim(),
        }),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
    } catch {
      throw AppException.validation('Could not reach Lightfunnels. Try installing again.');
    }
    const body = (await res.json().catch(() => null)) as { access_token?: unknown } | null;
    if (!res.ok || typeof body?.access_token !== 'string' || !body.access_token) {
      LightfunnelsService.logger.warn(`token exchange refused: HTTP ${res.status}`);
      throw AppException.validation('Lightfunnels rejected the authorization. Try installing again.');
    }

    const grant = randomBytes(24).toString('base64url');
    await this.stash(grant, body.access_token);
    return grant;
  }

  /**
   * `setNx`, not `set`: it stores the raw string and THROWS when Redis is down, so an outage
   * fails the install loudly instead of handing the merchant a grant that was never saved.
   */
  private async stash(grant: string, accessToken: string): Promise<void> {
    await this.cache.setNx(
      LightfunnelsService.grantKey(grant),
      seal(accessToken).toString('base64'),
      GRANT_TTL_SEC,
    );
  }

  /* ── Step 3: setup → integration + webhooks ───────────────────────────── */

  /**
   * Consume the grant, create the integration, register the webhooks. If anything fails after the
   * grant is consumed it is put back, so the merchant can fix the form and press Connect again
   * instead of reinstalling.
   */
  async connect(args: ConnectLightfunnelsArgs, actorId: bigint): Promise<string> {
    const raw = await this.cache.getDel(LightfunnelsService.grantKey(args.grant));
    if (!raw) {
      throw AppException.validation(
        'This install link expired. Install the app again from Lightfunnels.',
      );
    }
    const accessToken = open(Buffer.from(raw, 'base64'));

    let createdTargetId: number | null = null;
    try {
      const input = Object.assign(new SaveIntegrationInput(), {
        type: IntegrationTypeGql.lightfunnels,
        storeName: args.storeName,
        countryId: args.countryId,
        market: args.market,
        feeProfileId: args.feeProfileId,
        skuIds: args.skuIds,
        userId: args.userId,
      });
      const saved = await this.integrations.save(input, actorId, { lightfunnelsInstall: true });
      createdTargetId =
        (
          await this.db.integration.findUnique({
            where: { id: saved.id },
            select: { lightfunnelsId: true },
          })
        )?.lightfunnelsId ?? null;

      // `saved.webhookUrl` already carries `?t=<token>` — the token is only ever shown here.
      await this.registerWebhook(accessToken, 'order/confirmed', saved.webhookUrl);
      await this.registerWebhook(accessToken, 'app/uninstalled', `${saved.webhookUrl}&e=uninstall`);
      return saved.id;
    } catch (e) {
      // Do not leave a live-looking connection with no webhook behind it.
      if (createdTargetId != null) {
        await this.db.integrationLightfunnels
          .delete({ where: { id: createdTargetId } })
          .catch(() => undefined);
        await this.cache.bumpVersion(IntegrationsService.NS);
      }
      await this.stash(args.grant, accessToken).catch(() => undefined);
      throw e;
    }
  }

  private async registerWebhook(accessToken: string, type: string, url: string): Promise<void> {
    let res: Response;
    try {
      res = await fetch(GRAPHQL_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          query: CREATE_WEBHOOK,
          variables: { node: { type, url, settings: {} } },
        }),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
    } catch {
      throw AppException.validation('Could not reach Lightfunnels. Press Connect again.');
    }
    const body = (await res.json().catch(() => null)) as {
      errors?: Array<{ message?: string }>;
    } | null;
    if (!res.ok || body?.errors?.length) {
      // The Lightfunnels error text goes to the log only — it is not for the merchant.
      LightfunnelsService.logger.error(
        `createWebhook(${type}) failed: HTTP ${res.status} ${JSON.stringify(body?.errors ?? null).slice(0, 500)}`,
      );
      throw AppException.validation(
        'Lightfunnels would not let us subscribe to your orders. Check the app has the orders permission, then press Connect again.',
      );
    }
  }
}
