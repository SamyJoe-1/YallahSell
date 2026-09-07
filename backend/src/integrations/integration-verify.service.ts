import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { open, SecretBoxError } from '../common/crypto/secret-box';
import { TestResultModel } from './integrations.models';

/**
 * Test Connection — proving a store is real, reachable, and not already claimed.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY VERIFICATION EXISTS AT ALL
 * ─────────────────────────────────────────────────────────────────────────────
 * Without it, "which Shopify store is this?" is answered by a text field the
 * merchant typed, and two merchants can both claim `acme.myshopify.com` —
 * whereupon the same order arrives twice, under two accounts, and gets
 * fulfilled twice. The domain has to come FROM THE PLATFORM, not from the form,
 * before `uq_shopify_domain` means anything.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * TWO MODES, AND WHY BOTH EXIST
 * ─────────────────────────────────────────────────────────────────────────────
 * ACTIVE (Shopify, with an Admin API token) — we call `shop.json` and read the
 *   domain back. Instant, on a button press, with a real answer. This is the
 *   preferred path and the only one that also gives us the app secret needed to
 *   verify webhook HMACs.
 *
 * PASSIVE (Shopify without a token, and EasyOrder always) — there is nothing to
 *   call, so the connection stays `pending` until the first inbound request
 *   arrives; the ingress handler claims the domain from
 *   `X-Shopify-Shop-Domain` and flips it live (see `claimFromWebhook`). The
 *   button therefore cannot say "connected", only "waiting" — and it says so,
 *   rather than reporting a success it has not observed.
 *
 * EasyOrder has no active mode BECAUSE IT PUBLISHES NO ADMIN API we can call,
 * and no documented store identifier in its payload either. Its passive claim
 * currently records nothing, so EasyOrder has no duplicate-store detection.
 * That is a known gap; it is written down here and in the migration so it is
 * not mistaken for a working control.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * OUTBOUND CALL DISCIPLINE (doctrine §6, resilience)
 * ─────────────────────────────────────────────────────────────────────────────
 * Every request out of this file carries an explicit timeout via AbortSignal.
 * A verification button that hangs on a slow upstream holds a Node request
 * handler AND the operator's attention; the correct behaviour is to give up
 * quickly and say so. There is no retry: this is a human-triggered action, and
 * the human retrying is both cheaper and more informative than a backoff loop.
 */
@Injectable()
export class IntegrationVerifyService {
  private static readonly logger = new Logger(IntegrationVerifyService.name);
  private static readonly NS = 'int';
  /** Shopify's own p99 for this endpoint is well under a second. */
  private static readonly TIMEOUT_MS = 8_000;
  /** Pinned: an unpinned version silently changes response shape on us. */
  private static readonly SHOPIFY_API_VERSION = '2024-10';

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly authz: AuthzService,
  ) {}

  async test(id: string, actorId: bigint): Promise<TestResultModel> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
      include: { shopify: true, easyOrder: true, googleSheet: true },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    if (row.userId !== actorId) {
      const operator = await this.authz.hasAny(actorId, [
        'integrations.viewAll',
      ]);
      if (!operator) {
        throw AppException.notFound('That integration no longer exists.');
      }
    }

    // Prisma's enum MEMBER NAMES, not the hyphenated column values — the client
    // applies the `@map` itself. Matching on 'easy-order' here silently fell
    // through to the default and reported "Unknown integration type."
    switch (row.type as string) {
      case 'shopify':
        return this.testShopify(row, actorId);
      case 'easy_order':
      case 'custom':
        return this.awaitingFirstCall(row);
      case 'google_sheet':
        return this.testGoogleSheet(row);
      default:
        return {
          ok: false,
          message: 'Unknown integration type.',
          activated: false,
        };
    }
  }

  /**
   * ACTIVE Shopify verification.
   *
   * `shop.json` is the cheapest authenticated endpoint that returns the store's
   * identity, so it doubles as a credential check and a domain source in one
   * call. A 401 means the token is wrong, which is a different problem from the
   * store being unreachable, and the operator is told which.
   */
  private async testShopify(
    row: any,
    actorId: bigint,
  ): Promise<TestResultModel> {
    const shop = row.shopify;
    if (!shop) {
      return {
        ok: false,
        message: 'This integration has no store attached.',
        activated: false,
      };
    }

    if (!shop.adminTokenEnc) return this.awaitingFirstCall(row);

    // A store domain is needed to build the URL. `storefrontUrl` is where the
    // merchant told us his shop lives; the AUTHORITATIVE domain comes back in
    // the response and overwrites whatever we guessed to get there.
    const host = this.shopHost(shop.shopDomain ?? shop.storefrontUrl);
    if (!host) {
      return {
        ok: false,
        message:
          'Add the store URL (e.g. https://acme.myshopify.com) so the store can be reached.',
        activated: false,
      };
    }

    let token: string;
    try {
      token = open(shop.adminTokenEnc);
    } catch (e) {
      // A credential that will not decrypt is an operational incident, not a
      // validation failure — usually a rotated SECRETS_KEY. Say what to do.
      IntegrationVerifyService.logger.error(
        `Integration ${row.id}: stored Shopify token could not be decrypted`,
      );
      return {
        ok: false,
        message:
          e instanceof SecretBoxError
            ? 'The stored access token could not be read. Re-enter it and save.'
            : 'The stored access token could not be read.',
        activated: false,
      };
    }

    const url = `https://${host}/admin/api/${IntegrationVerifyService.SHOPIFY_API_VERSION}/shop.json`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: {
          'X-Shopify-Access-Token': token,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(IntegrationVerifyService.TIMEOUT_MS),
      });
    } catch {
      // Never surface the raw network error: it carries our egress IP and the
      // resolved host, and it means nothing to the merchant reading it.
      return {
        ok: false,
        message: `Could not reach ${host}. Check the store URL and try again.`,
        activated: false,
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message:
          'Shopify rejected the access token. Re-issue it and save again.',
        activated: false,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        message: `Shopify replied ${res.status}. Try again shortly.`,
        activated: false,
      };
    }

    const body = (await res.json().catch(() => null)) as {
      shop?: { myshopify_domain?: string; domain?: string };
    } | null;
    const domain =
      body?.shop?.myshopify_domain?.toLowerCase() ??
      body?.shop?.domain?.toLowerCase();
    if (!domain) {
      return {
        ok: false,
        message: 'Shopify answered, but did not identify the store.',
        activated: false,
      };
    }

    return this.claim(row, shop.id, 'integration_shopify', domain, actorId);
  }

  /**
   * Claim the domain and go live — the shared tail of every successful test.
   *
   * The uniqueness verdict comes from `uq_shopify_domain`, not from a
   * SELECT-then-INSERT: two merchants pressing Test Connection on the same
   * store in the same second is exactly the race a pre-check loses, and the
   * database is the only thing that can settle it. The duplicate-key error is
   * caught and translated; it is not an unexpected failure.
   */
  private async claim(
    row: any,
    targetId: number,
    table: 'integration_shopify' | 'integration_easy_order',
    domain: string,
    actorId: bigint,
  ): Promise<TestResultModel> {
    const model =
      table === 'integration_shopify'
        ? this.db.integrationShopify
        : this.db.integrationEasyOrder;

    try {
      await (model as any).update({
        where: { id: targetId },
        data: { shopDomain: domain },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') {
        return {
          ok: false,
          message: `${domain} is already connected to another account. Disconnect it there first.`,
          activated: false,
        };
      }
      throw e;
    }

    const wasPending = !row.verifiedAt;
    await this.db.integration.update({
      where: { id: row.id },
      data: {
        verifiedAt: new Date(),
        // Going live on FIRST verification only. A merchant who deliberately
        // paused a working connection and then re-tests it must not be
        // silently switched back on by a diagnostic action.
        ...(wasPending ? { status: true } : {}),
      },
    });
    await this.cache.bumpVersion(IntegrationVerifyService.NS);

    this.activity.record({
      action: 'integration.verified' as const,
      entityType: 'integration',
      entityId: row.id,
      entityLabel: row.label,
      summary: `Verified integration "${row.label}" against ${domain}`,
      actorId,
    });

    return {
      ok: true,
      message: wasPending
        ? `Connected to ${domain}. This integration is now live.`
        : `Still connected to ${domain}.`,
      shopDomain: domain,
      activated: wasPending,
    };
  }

  /**
   * PASSIVE mode's answer: nothing to call, so nothing is claimed yet.
   *
   * Reports `ok: false` on purpose. It is not an error — the message says what
   * to do — but a green tick here would mean "verified", and nothing has been
   * verified. A status that overstates what was checked is the one thing this
   * screen must not do.
   */
  private awaitingFirstCall(row: any): TestResultModel {
    if (row.verifiedAt) {
      return {
        ok: true,
        message: 'Already receiving orders from this connection.',
        shopDomain:
          row.shopify?.shopDomain ?? row.easyOrder?.shopDomain ?? undefined,
        activated: false,
      };
    }
    return {
      ok: false,
      message:
        'Nothing to call for this type — paste the webhook URL into the store and place a test order. ' +
        'This integration goes live the moment the first order arrives.',
      activated: false,
    };
  }

  /** Google Sheets: connected means we hold a refresh token and a sheet id. */
  private testGoogleSheet(row: any): TestResultModel {
    const gs = row.googleSheet;
    if (!gs?.refreshTokenEnc) {
      return {
        ok: false,
        message: 'Connect a Google account first.',
        activated: false,
      };
    }
    if (!gs.spreadsheetId) {
      return {
        ok: false,
        message: 'Paste the spreadsheet link and the sheet (tab) name.',
        activated: false,
      };
    }
    return {
      ok: false,
      message:
        'Google Sheets reading is not wired up yet — the sheet and its column mapping are saved and will be used once the importer ships.',
      activated: false,
    };
  }

  /**
   * Claim a domain from an INBOUND webhook (passive verification).
   *
   * Called by the ingress handler on the first request a pending connection
   * receives. Best-effort by design: a failure here must never reject the
   * order. A duplicate domain leaves the connection pending and is logged —
   * the order still becomes a lead, and an operator sees an integration that
   * never verifies, which is the correct thing to investigate.
   */
  async claimFromWebhook(
    integrationId: string,
    domain: string | null,
  ): Promise<void> {
    try {
      const row = await this.db.integration.findFirst({
        where: { id: integrationId, deletedAt: null },
        include: { shopify: true, easyOrder: true },
      });
      if (!row || row.verifiedAt) return;

      if (domain) {
        const clean = domain.trim().toLowerCase();
        if (row.shopify) {
          await this.db.integrationShopify.update({
            where: { id: row.shopify.id },
            data: { shopDomain: clean },
          });
        } else if (row.easyOrder) {
          await this.db.integrationEasyOrder.update({
            where: { id: row.easyOrder.id },
            data: { shopDomain: clean },
          });
        }
      }

      await this.db.integration.update({
        where: { id: integrationId },
        data: { verifiedAt: new Date(), status: true },
      });
      await this.cache.bumpVersion(IntegrationVerifyService.NS);
      IntegrationVerifyService.logger.log(
        `Integration ${integrationId} verified by first inbound call${domain ? ` from ${domain}` : ''}`,
      );
    } catch (e: any) {
      if (e?.code === 'P2002') {
        IntegrationVerifyService.logger.warn(
          `Integration ${integrationId}: inbound domain ${domain} is already claimed — left pending.`,
        );
        return;
      }
      IntegrationVerifyService.logger.error(
        `Integration ${integrationId}: passive verification failed — ${e?.message}`,
      );
    }
  }

  /** `https://acme.myshopify.com/x` → `acme.myshopify.com`. Null when unusable. */
  private shopHost(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const value = raw.trim();
    if (!value) return null;
    try {
      const url = new URL(value.includes('://') ? value : `https://${value}`);
      // Only the hostname is ever used to build the outbound URL, so a path,
      // port, or credentials smuggled into the stored value cannot redirect the
      // call somewhere else.
      return url.hostname.toLowerCase() || null;
    } catch {
      return null;
    }
  }
}
