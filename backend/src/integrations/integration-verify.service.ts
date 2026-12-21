import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { safeRequest, type OutboundResponse } from '../common/net/outbound';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { open, SecretBoxError } from '../common/crypto/secret-box';
import { ListenStateModel, SheetCheckModel, TestResultModel } from './integrations.models';
import { LISTEN_KEEP_SEC, LISTEN_SEC, listenKey, type ListenError, type ListenRecord } from './integration-listen';
import { GoogleOAuthService } from './google-oauth.service';
import {
  GoogleSheetsWriterService,
  SheetsHttpError,
  cellText,
  columnLetter,
} from './google-sheets-writer.service';
import { unmappedColumns } from './google-sheet-poller.service';
import { OrderIngestService } from '../orders/order-ingest.service';
import { ORDER_DOC_NS } from '../orders/orders.cache';
import type { MappingDocument } from './integration-keys';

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
    private readonly google: GoogleOAuthService,
    private readonly writer: GoogleSheetsWriterService,
    private readonly ingest: OrderIngestService,
  ) {}

  /*
   * 134 — LIVE CHECK of a new Shopify connection. Cache policy: the listen record lives only in
   * Redis (`int:listen:{id}`, 90 s); the verdict itself is written to MySQL by a conditional update.
   */

  /** Open the 60-second window. The caller has already been authorised for this row. */
  async startListen(id: string): Promise<ListenStateModel> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null, verifyPending: true, blockedAt: null },
      include: { shopify: true },
    });
    if (!row?.shopify) throw AppException.notFound('There is nothing waiting to be verified.');
    if (!row.shopify.apiSecretEnc) {
      throw AppException.validation('Enter Shopify app secret first');
    }
    await this.cache.set(
      listenKey(id),
      { until: Date.now() + LISTEN_SEC * 1000, error: null, verified: false } satisfies ListenRecord,
      LISTEN_KEEP_SEC,
    );
    const state = await this.listenState(id);
    if (state.state !== 'waiting') {
      throw AppException.validation('Verification is unavailable right now. Please try again shortly.');
    }
    return state;
  }

  async listenState(id: string): Promise<ListenStateModel> {
    const rec = await this.cache.get<ListenRecord>(listenKey(id));
    const left = rec ? Math.max(0, Math.ceil((rec.until - Date.now()) / 1000)) : 0;
    return {
      state: rec?.verified ? 'verified' : left > 0 ? 'waiting' : 'expired',
      secondsLeft: left,
      error: rec?.error ?? undefined,
    };
  }

  async stopListen(id: string): Promise<void> {
    await this.cache.del(listenKey(id));
  }

  /**
   * One request received while the window is open. A failed check is REPORTED and listening
   * goes on: the id is guessable, so a stranger's junk must not end the owner's attempt.
   * Nothing is ever enqueued from here — a test notification is not an order.
   */
  async capture(
    id: string,
    token: string | undefined,
    hmac: string | undefined,
    shopDomain: string | null,
    raw: Buffer,
  ): Promise<boolean> {
    const key = listenKey(id);
    const rec = await this.cache.get<ListenRecord>(key);
    if (!rec || rec.verified || rec.until <= Date.now()) return false;
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null, verifyPending: true, blockedAt: null },
      include: { shopify: true },
    });
    if (!row?.shopify) return false;

    const error = await this.checkShopify(row, token, hmac, shopDomain, raw);
    if (!error) {
      const done = await this.db.integration.updateMany({
        // The hash is in the WHERE: a URL regenerated meanwhile must not be verified.
        where: { id, verifyPending: true, deletedAt: null, blockedAt: null, secretHash: row.secretHash },
        data: { verifyPending: false, verifiedAt: new Date(), status: true },
      });
      if (done.count === 0) return false;
      await this.cache.bumpVersion(IntegrationVerifyService.NS);
      await this.cache.bumpVersion(ORDER_DOC_NS).catch(() => undefined);
      this.activity.record({
        action: 'integration.verified' as const,
        entityType: 'integration',
        entityId: id,
        entityLabel: row.label,
        summary: `Verified integration "${row.label ?? id}" against ${shopDomain}`,
        actorId: row.userId,
      });
    }
    await this.cache.set(key, { until: rec.until, error, verified: !error } satisfies ListenRecord, LISTEN_KEEP_SEC);
    return true;
  }

  private async checkShopify(
    row: { secretHash: string | null; userId: bigint; shopify: { id: number; apiSecretEnc: Uint8Array | null } | null },
    token: string | undefined,
    hmac: string | undefined,
    shopDomain: string | null,
    raw: Buffer,
  ): Promise<ListenError | null> {
    if (!token || createHash('sha256').update(token).digest('hex') !== row.secretHash) return 'token';
    if (!hmac) return 'unsigned';
    const sealed = row.shopify?.apiSecretEnc;
    if (!row.shopify || !sealed) return 'secret';
    const want = Buffer.from(createHmac('sha256', open(sealed)).update(raw).digest('base64'));
    const got = Buffer.from(hmac);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return 'secret';
    if (!shopDomain) return 'domain_missing';
    try {
      await this.claimDomainResolving('shopify', row.shopify.id, shopDomain, row.userId);
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') return 'domain_taken';
      throw e;
    }
    return null;
  }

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
      case 'salla':
      case 'lightfunnels':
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
    let res: OutboundResponse;
    try {
      // Guarded egress: https only, never an internal address, no redirects.
      res = await safeRequest(url, {
        method: 'GET',
        headers: {
          'X-Shopify-Access-Token': token,
          Accept: 'application/json',
        },
        body: '',
        signal: AbortSignal.timeout(IntegrationVerifyService.TIMEOUT_MS),
        maxBytes: 262_144,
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
    if (res.status < 200 || res.status >= 300) {
      return {
        ok: false,
        message: `Shopify replied ${res.status}. Try again shortly.`,
        activated: false,
      };
    }

    const body = ((): unknown => {
      try {
        return JSON.parse(res.text);
      } catch {
        return null;
      }
    })() as {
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
    await this.cache.bumpVersion(ORDER_DOC_NS).catch(() => undefined);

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

  /**
   * Google Sheets Test (054) — a full checklist, not one string.
   *
   * Every link in the chain that the 30-minute sync depends on is checked in
   * order, and each one names its OWN culprit on failure: linked account,
   * credentials, the link resolves to a real spreadsheet id, the account can
   * open it, the tab name matches, read access, WRITE access (the merchant's
   * grant OR the platform service account), the three checkpoint columns exist
   * or can be created, every mapped column is in row 1, and a sample of real
   * rows passes the SAME order-service validation a live intake runs.
   *
   * The verdict drives `integration.verified_at` — the badge the scheduled
   * poller requires. Every CRITICAL check must pass; a row-level validation
   * failure is a `warn` and does not block the badge (the owner's ruling: that
   * is per-order data, not "we cannot process this sheet"). A pass restores a
   * badge the poller had revoked for a transient error and clears the backoff.
   */
  private async testGoogleSheet(row: any): Promise<TestResultModel> {
    const gs = row.googleSheet;
    const checks: SheetCheckModel[] = [];
    // Captured from getMeta() on success — saved to DB so the list can show
    // "My Orders Sheet" instead of the raw spreadsheetId hash.
    let capturedTitle: string | undefined;
    const pass = (id: string, label: string, detail: string): void => {
      checks.push({ id, label, status: 'pass', detail, critical: true });
    };
    const fail = (
      id: string,
      label: string,
      detail: string,
      critical = true,
    ): void => {
      checks.push({ id, label, status: 'fail', detail, critical });
    };
    const warn = (id: string, label: string, detail: string): void => {
      checks.push({ id, label, status: 'warn', detail, critical: false });
    };
    const finish = async (writerMode?: string): Promise<TestResultModel> => {
      const verified = checks.every((c) => !c.critical || c.status === 'pass');
      await this.persistSheetVerdict(
        row.id,
        gs?.id,
        verified,
        !!row.verifiedAt,
        checks,
        writerMode,
        capturedTitle,
      );
      const firstBad = checks.find((c) => c.status === 'fail');
      return {
        ok: verified,
        message: verified
          ? 'Every check passed — this sheet is verified and the 30-minute sync is active.'
          : (firstBad?.detail ?? 'Some checks did not pass — see the list.'),
        activated: false,
        headers: undefined,
        checks,
        verified,
        writerMode,
      };
    };

    /* ── 1. linked account ───────────────────────────────────────────── */
    if (!gs?.oauthAccountId) {
      fail(
        'account',
        'Google account linked',
        'No Google account is linked. Connect one and test again.',
      );
      return finish();
    }
    const meta = await this.google.accountMeta(gs.oauthAccountId as bigint);
    pass(
      'account',
      'Google account linked',
      `Linked to ${meta?.email ?? 'a Google account'}.`,
    );

    /* ── 2. credentials still valid ──────────────────────────────────── */
    let readToken: string;
    try {
      readToken = await this.google.accessTokenFor(gs.oauthAccountId as bigint);
      pass(
        'credentials',
        'Google credentials valid',
        'The stored authorization still works.',
      );
    } catch {
      fail(
        'credentials',
        'Google credentials valid',
        'The Google authorization has expired. Reconnect the account.',
      );
      return finish();
    }

    /* ── 3. the link resolves to a spreadsheet id ────────────────────── */
    const sid = this.google.extractSpreadsheetId(gs.spreadsheetId ?? '');
    if (!sid) {
      fail(
        'link',
        'Spreadsheet link is valid',
        'The saved value is not a Google Sheets link. Paste the full URL from your browser.',
      );
      return finish();
    }
    pass(
      'link',
      'Spreadsheet link is valid',
      `Reading spreadsheet id ${sid.slice(0, 12)}…`,
    );

    /* ── 4. the account can open it ──────────────────────────────────── */
    let sheetMeta;
    try {
      sheetMeta = await this.writer.getMeta(readToken, sid);
      if (sheetMeta.title) capturedTitle = sheetMeta.title;
      pass(
        'open',
        'Spreadsheet opens',
        `Opened "${sheetMeta.title || 'the spreadsheet'}".`,
      );
    } catch (e) {
      fail(
        'open',
        'Spreadsheet opens',
        this.httpDetail(e, 'The spreadsheet could not be opened.'),
      );
      return finish();
    }

    /* ── 5. the tab name matches ─────────────────────────────────────── */
    const tab = (gs.sheetName as string | null) ?? null;
    if (tab) {
      const hit = sheetMeta.tabs.some(
        (t) => t.title.trim().toLowerCase() === tab.trim().toLowerCase(),
      );
      if (!hit) {
        const names = sheetMeta.tabs.map((t) => t.title).filter(Boolean);
        fail(
          'tab',
          'Tab name matches',
          `No tab called "${tab}".` +
            (names.length ? ` Tabs present: ${names.join(', ')}.` : ''),
        );
        return finish();
      }
      pass('tab', 'Tab name matches', `Tab "${tab}" found.`);
    } else {
      pass('tab', 'Tab name matches', 'Using the first tab.');
    }

    /* ── 6. read access — the header row ─────────────────────────────── */
    const lastCol = columnLetter(51);
    let header: string[];
    let sampleRows: string[][];
    try {
      const rows = await this.writer.readValues(
        readToken,
        sid,
        this.rangeOf(tab, `A1:${lastCol}25`),
      );
      header = (rows[0] ?? []).map(cellText);
      sampleRows = rows.slice(1);
      if (header.every((h) => h === '')) {
        fail(
          'read',
          'Read access',
          'Row 1 of the tab is empty — it needs a header naming each column.',
        );
        return finish();
      }
      pass(
        'read',
        'Read access',
        `Read ${header.filter(Boolean).length} columns and ${sampleRows.filter((r) => r.some((c) => c !== '')).length}+ data rows.`,
      );
    } catch (e) {
      fail(
        'read',
        'Read access',
        this.httpDetail(e, 'The tab could not be read.'),
      );
      return finish();
    }

    /* ── 7. write access — pick a writer, then prove it ──────────────── */
    const wr = await this.writer.resolveWriter(gs.oauthAccountId as bigint);
    if (!wr.writer) {
      fail(
        'write',
        'Write access',
        wr.reason ?? 'No Google account can write to this sheet.',
      );
      return finish();
    }
    let writeToken: string;
    try {
      writeToken =
        wr.writer.mode === 'account' ? readToken : await wr.writer.token();
    } catch {
      fail(
        'write',
        'Write access',
        'The platform service account could not authenticate. Contact support.',
      );
      return finish();
    }

    /* ── 8. the three checkpoint columns exist / can be created ──────── */
    let cols;
    try {
      cols = await this.writer.ensureColumns(writeToken, sid, tab, header);
    } catch {
      fail('write', 'Write access', 'Could not write to the sheet. Reconnect the linked Google account with edit access.');
      return finish();
    }
    pass(
      'write',
      'Write access',
      wr.writer.mode === 'account'
        ? `Writing as ${wr.writer.actor} (the linked account).`
        : `Writing as the platform service account (${wr.writer.actor}). The sheet is shared with it.`,
    );
    if (cols.created) {
      warn(
        'columns',
        'Tracking columns',
        'Added fetch_status / fetch / fetch_logs to the header row.',
      );
    } else {
      pass(
        'columns',
        'Tracking columns',
        'fetch_status / fetch / fetch_logs are present.',
      );
    }

    /* ── 9. every mapped column is in row 1 ─────────────────────────── */
    const missing = unmappedColumns(
      gs.columnMapping as MappingDocument,
      header,
    );
    if (missing.length > 0) {
      fail(
        'mapping',
        'Mapped columns present',
        `The mapping points at column${missing.length === 1 ? '' : 's'} not in row 1: ${missing.join(', ')}. Fix the header or the mapping.`,
      );
      return finish(wr.writer.mode);
    }
    pass(
      'mapping',
      'Mapped columns present',
      'Every mapped column exists in row 1.',
    );

    /* ── 10. sample rows through the real order validation (warn only) ── */
    const groups = this.sampleGroups(header, sampleRows, gs.columnMapping, 5);
    if (groups.length === 0) {
      warn(
        'validation',
        'Sample row validation',
        'No data rows to validate yet — add an order and re-test, or hit Fetch.',
      );
      return finish(wr.writer.mode);
    }
    const failures: string[] = [];
    for (const g of groups) {
      try {
        await this.ingest.run(
          {
            id: 0n,
            integrationId: row.id,
            source: 'google_sheet',
            rawPayload: JSON.stringify(g.payload),
            headersJson: {},
          },
          { dryRun: true },
        );
      } catch (e) {
        failures.push(
          `row ${g.firstRow}: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    if (failures.length === 0) {
      pass(
        'validation',
        'Sample row validation',
        `${groups.length} sample order${groups.length === 1 ? '' : 's'} validated cleanly.`,
      );
    } else {
      warn(
        'validation',
        'Sample row validation',
        `${failures.length} of ${groups.length} sample rows would be rejected — ${failures[0]}${failures.length > 1 ? ` (+${failures.length - 1} more)` : ''}. The sheet is still verified; fix the data and those rows import on the next sync.`,
      );
    }

    return finish(wr.writer.mode);
  }

  /** Persist the checklist + set/clear the verified badge for a sheet. */
  private async persistSheetVerdict(
    integrationId: string,
    gsheetRowId: number | undefined,
    verified: boolean,
    wasVerified: boolean,
    checks: SheetCheckModel[],
    writerMode?: string,
    spreadsheetTitle?: string,
  ): Promise<void> {
    // `ck_int_verified` forbids status=1 while verified_at is NULL, so a fail
    // that clears the badge must also pause the connection. A pass restores the
    // badge and, ONLY if the connection had never verified before (mirrors the
    // Shopify claim path), brings it live — a deliberately-paused working sheet
    // is not silently switched back on by a diagnostic.
    await this.db.integration
      .update({
        where: { id: integrationId },
        data: verified
          ? { verifiedAt: new Date(), ...(wasVerified ? {} : { status: true }) }
          : { verifiedAt: null, status: false },
      })
      .catch(() => undefined);
    await this.cache
      .bumpVersion(IntegrationVerifyService.NS)
      .catch(() => undefined);
    await this.cache.bumpVersion(ORDER_DOC_NS).catch(() => undefined);

    if (gsheetRowId) {
      await this.db.integrationGoogleSheet
        .update({
          where: { id: gsheetRowId },
          data: {
            verifyJson: {
              at: new Date().toISOString(),
              verified,
              writerMode: writerMode ?? null,
              checks,
            } as unknown as Prisma.InputJsonValue,
            // Persist the spreadsheet file name so the integrations list can
            // show it instead of the raw spreadsheetId hash.
            ...(spreadsheetTitle ? { spreadsheetTitle } : {}),
            // A fresh pass clears any transient backoff so the next sweep runs.
            ...(verified ? { nextPollAt: null } : {}),
          },
        })
        .catch(() => undefined);
    }
  }

  /** A tab-qualified A1 range. */
  private rangeOf(tab: string | null, a1: string): string {
    if (!tab) return a1;
    return `'${tab.replace(/'/g, "''")}'!${a1}`;
  }

  /** Turn a Sheets HTTP error into a merchant-readable sentence. */
  private httpDetail(e: unknown, fallback: string): string {
    if (e instanceof SheetsHttpError) {
      if (e.status === 403)
        return 'The linked Google account cannot open that spreadsheet. Share it with the account, or pick the account that owns it.';
      if (e.status === 404) return 'No spreadsheet was found at that link.';
      if (e.status === 429 || e.status >= 500)
        return 'Google is rate-limiting or unavailable right now — try again in a few minutes.';
      if (e.status === 400)
        return 'Google rejected the request — check the tab name.';
    }
    if (e instanceof AppException) return e.message;
    return fallback;
  }

  /**
   * Build up to `limit` grouped payloads from the sample rows, the same way the
   * poller groups (consecutive rows sharing a Reference = one order with lines).
   */
  private sampleGroups(
    header: string[],
    rows: string[][],
    mapping: unknown,
    limit: number,
  ): Array<{ firstRow: number; payload: Record<string, unknown> }> {
    const refCol =
      mapping && typeof mapping === 'object'
        ? (mapping as Record<string, unknown>).Reference
        : undefined;
    const refIdx = typeof refCol === 'string' ? header.indexOf(refCol) : -1;

    const groups: Array<{
      firstRow: number;
      head: Record<string, string>;
      lines: Array<Record<string, string>>;
      ref: string;
    }> = [];
    for (let i = 0; i < rows.length && groups.length <= limit; i++) {
      const raw = rows[i] ?? [];
      const rec: Record<string, string> = {};
      header.forEach((h, c) => {
        if (h) rec[h] = cellText(raw[c] ?? '');
      });
      if (Object.values(rec).every((v) => v === '')) continue;
      const ref = refIdx >= 0 ? cellText(raw[refIdx] ?? '') : '';
      const prev = groups[groups.length - 1];
      if (ref && prev && prev.ref === ref) {
        prev.lines.push(rec);
      } else {
        groups.push({ firstRow: i + 2, head: rec, lines: [rec], ref });
      }
    }
    return groups.slice(0, limit).map((g) => ({
      firstRow: g.firstRow,
      payload: { ...g.head, Products: g.lines },
    }));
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
    sallaMerchantId: string | null = null,
  ): Promise<void> {
    try {
      const row = await this.db.integration.findFirst({
        where: { id: integrationId, deletedAt: null },
        include: { shopify: true, easyOrder: true, salla: true },
      });
      if (!row || row.verifiedAt || row.blockedAt) return;

      if (row.salla && sallaMerchantId) {
        await this.db.integrationSalla.update({
          where: { id: row.salla.id },
          data: { merchantId: BigInt(sallaMerchantId) },
        });
      }

      if (domain) {
        const clean = domain.trim().toLowerCase();
        if (row.shopify) {
          await this.claimDomainResolving(
            'shopify',
            row.shopify.id,
            clean,
            row.userId,
          );
        } else if (row.easyOrder) {
          await this.claimDomainResolving(
            'easyOrder',
            row.easyOrder.id,
            clean,
            row.userId,
          );
        }
      }

      await this.db.integration.update({
        where: { id: integrationId },
        data: { verifiedAt: new Date(), status: true },
      });
      await this.cache.bumpVersion(IntegrationVerifyService.NS);
      await this.cache.bumpVersion(ORDER_DOC_NS).catch(() => undefined);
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

  /**
   * Write the platform-asserted domain, settling a `uq_*_domain` collision
   * instead of leaving the connection pending forever (orders were arriving
   * while the badge stayed "Not verified").
   *
   *   holder soft-deleted  → it is a ghost; release the domain and take it.
   *   holder is the SAME owner → same merchant, two connections to one store
   *                          (allowed since 102); verify WITHOUT the domain —
   *                          the older row keeps the identity claim.
   *   holder is ANOTHER owner → genuine clash: rethrow P2002 so the caller
   *                          leaves it pending and logs it.
   */
  private async claimDomainResolving(
    kind: 'shopify' | 'easyOrder',
    targetId: number,
    domain: string,
    ownerId: bigint | null,
  ): Promise<void> {
    const model: any =
      kind === 'shopify' ? this.db.integrationShopify : this.db.integrationEasyOrder;
    try {
      await model.update({ where: { id: targetId }, data: { shopDomain: domain } });
      return;
    } catch (e: any) {
      if (e?.code !== 'P2002') throw e;
    }
    const holder = await model.findFirst({
      where: { shopDomain: domain, NOT: { id: targetId } },
      select: { id: true },
    });
    if (!holder) throw Object.assign(new Error('domain clash'), { code: 'P2002' });
    const link = await this.db.integration.findFirst({
      where: kind === 'shopify' ? { shopifyId: holder.id } : { easyOrderId: holder.id },
      select: { userId: true, deletedAt: true },
    });
    if (!link || link.deletedAt) {
      await model.update({ where: { id: holder.id }, data: { shopDomain: null } });
      await model.update({ where: { id: targetId }, data: { shopDomain: domain } });
      return;
    }
    if (ownerId != null && link.userId != null && link.userId === ownerId) {
      IntegrationVerifyService.logger.warn(
        `Domain ${domain} already held by another connection of the same owner — verifying without claiming it.`,
      );
      return;
    }
    throw Object.assign(new Error('domain clash'), { code: 'P2002' });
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
      // ONLY a real `<shop>.myshopify.com`. Anything else would send the admin
      // token to a host the merchant picked AND let that host answer with any
      // `shop.domain` — which `claim()` then records, i.e. claim someone else's
      // store. The Admin API is served from myshopify.com anyway.
      const h = url.hostname.toLowerCase();
      return /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(h) ? h : null;
    } catch {
      return null;
    }
  }
}
