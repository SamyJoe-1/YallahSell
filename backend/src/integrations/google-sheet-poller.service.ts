/**
 * The Google Sheets poller (048 → rewritten 054) — the PULL door into the
 * intake queue, and now a TWO-WAY sync.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY A POLLER AND NOT A WEBHOOK
 * ═════════════════════════════════════════════════════════════════════════════
 * A spreadsheet cannot call us. So this reads each VERIFIED linked sheet, turns
 * each new row (or group of rows sharing a Reference) into one
 * `integration_intake_job`, and — the 054 change — writes the outcome back into
 * three columns it owns in the merchant's own tab:
 *
 *   fetch_status   ''  = untouched   ·  'success' = imported  ·  'failed' = rejected
 *   fetch          the timestamp the row imported at (written with 'success')
 *   fetch_logs     one short sentence naming why a row was rejected
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE `fetch_status` CELL IS THE AUTHORITY — the row cursor is only a speed hack
 * ═════════════════════════════════════════════════════════════════════════════
 * Designed for a sheet that grows ~2k rows/day → ~800k/year. Three lanes, none
 * of which ever rescans the whole tab:
 *
 *   NEW ROWS   — a bounded tail window `A{cursor+1}:{end}` via `lastRowImported`.
 *                At 2k/day that is <100 rows an hour.
 *   CORRECTNESS— every row in that window is enqueued ONLY if its `fetch_status`
 *                cell is empty. `uq_intake_event` is the DB backstop: a row seen
 *                twice before its job finishes lands as a duplicate, not a
 *                second order.
 *   RETRIES    — the row numbers we previously stamped 'failed' are kept in
 *                `sync_state_json`. Each pass re-reads JUST those cells; a row
 *                whose merchant cleared the `fetch_status` is re-enqueued (with a
 *                fresh event id so it passes `uq_intake_event`) and dropped from
 *                the failed list.
 *
 * WRITE-BACK is one `values.batchUpdate` per pass (Sheets allows 60 writes/min;
 * we do ≤1/hour/sheet). The `success` / `failed` stamp itself is written LATER,
 * by the intake consumer when the job finishes — so `fetch` is the real import
 * time and a row that is still retrying is left unmarked.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * VERIFICATION GATES THE CRON (owner's ruling)
 * ═════════════════════════════════════════════════════════════════════════════
 * The scheduled sweep only touches a sheet with `integration.verified_at` set —
 * a Test has proved credentials, read access, WRITE access (the linked account
 * or the platform service account), the tab name, the mapped columns and a
 * sample row. A CRITICAL failure discovered mid-poll REVOKES that badge and the
 * sheet goes dormant until a human re-tests:
 *
 *   revoke — bad/again-unreadable spreadsheet id, 404 link, 403 lost access,
 *            tab vanished, mapped column missing, cannot write the checkpoint
 *            columns, Google 429 / 5xx (the owner's list).
 *   NOT    — an empty tab, a single row failing order validation.
 *
 * A 429 / 5xx additionally sets `next_poll_at = now + 10min` and schedules a
 * one-shot retry at that time (not the next hourly tick) — "don't pretend the
 * job is done". If that retry succeeds AND the badge was revoked only for the
 * rate limit, it is restored with no human needed.
 *
 * An interval, not a cron (doctrine §2.4) — same as every other timer here.
 */

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { GoogleOAuthService } from './google-oauth.service';
import { IntakeQueueService } from './intake-queue.service';
import { invertMapping, type MappingDocument } from './integration-keys';
import {
  CHECKPOINT_HEADERS,
  GoogleSheetsWriterService,
  SheetsHttpError,
  cellText,
  columnLetter,
  headerSignature,
  type CheckpointColumns,
  type WriterMode,
} from './google-sheets-writer.service';

/** What one poll of one sheet did — persisted to `last_fetch_json`, and also
 *  the return of the manual "Fetch" action. */
export interface SheetFetchSummary {
  ok: boolean;
  /** Merchant-readable one-liner. */
  message: string;
  reason: string;
  /** Non-blank data rows seen in the read window. */
  scanned: number;
  /** Orders (row groups) newly enqueued this run. */
  enqueued: number;
  /** Groups already in the queue (`uq_intake_event`) — a re-poll, not new. */
  duplicates: number;
  /** Rows skipped, with why. Capped so one bad tab can't bloat the column. */
  skipped: Array<{ row: number; reason: string }>;
  cursorBefore: number;
  cursorAfter: number;
  at: string;
  /** true ⇒ this poll pulled the verified badge. */
  revoked?: boolean;
  /** true ⇒ this poll restored a badge revoked only for a transient error. */
  reVerified?: boolean;
}

/** `sync_state_json` — the poller's own bookkeeping. NEVER a source of truth. */
interface SyncState {
  writerMode?: WriterMode;
  cols?: { status: number; fetch: number; logs: number };
  headerSig?: string;
  /** 1-based sheet rows currently stamped 'failed', with a retry counter so a
   *  cleared-but-unedited row still gets past `uq_intake_event`. */
  failed?: Array<{ row: number; ref: string | null; tries: number }>;
  /** Why the badge was last revoked — a transient reason self-heals. */
  revokedReason?: string;
}

type SheetCfg = {
  id: number;
  oauthAccountId: bigint | null;
  spreadsheetId: string | null;
  sheetName: string | null;
  columnMapping: unknown;
  lastRowImported: number;
  syncStateJson: unknown;
};

@Injectable()
export class GoogleSheetPollerService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(GoogleSheetPollerService.name);
  /** Every 3 hours at :55 minutes (2:55, 5:55, 8:55, 11:55, 14:55, 17:55, 20:55, 23:55). */
  private static readonly SCHEDULED_MINUTES = [2, 5, 8, 11, 14, 17, 20, 23];
  private static readonly TARGET_SECOND = 55;
  /** A Google 429 / 5xx: retry THIS sheet in 10 minutes, not next tick. */
  private static readonly RATE_LIMIT_BACKOFF_MS = 10 * 60_000;
  /** Rows read per sheet per tick from the new-row tail. Bounded on purpose. */
  private static readonly WINDOW = 3_000;
  /** Failed rows re-checked for a cleared status per tick. */
  private static readonly MAX_FAILED_RECHECK = 200;
  /** Per-row skip reasons kept in the summary — the rest are counted only. */
  private static readonly MAX_SKIP_SAMPLES = 25;
  private static readonly LAST_DATA_COL = 51; // 'AZ' — checkpoint cols included

  private timer?: NodeJS.Timeout;
  private backoffTimer?: NodeJS.Timeout;
  private polling = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly oauth: GoogleOAuthService,
    private readonly writer: GoogleSheetsWriterService,
    private readonly queue: IntakeQueueService,
  ) {}

  /**
   * The bare spreadsheet id from whatever is stored on the row. New rows are
   * saved already-bare (see `normalizeSpreadsheetId` in IntegrationsService),
   * but rows created before that fix hold the full `…/spreadsheets/d/<id>/edit`
   * URL — handed to the Sheets API verbatim it 404s, which is why a connection
   * could pass Test (that path always stripped it) yet fail every Fetch. Strip
   * here too so those existing rows work without a migration.
   */
  private sheetId(raw: string | null | undefined): string | null {
    const r = (raw ?? '').trim();
    if (!r) return null;
    return this.oauth.extractSpreadsheetId(r) ?? r;
  }

  onModuleInit(): void {
    if (!this.oauth.configured) {
      GoogleSheetPollerService.logger.log(
        'Google OAuth not configured — Sheets poller idle.',
      );
      return;
    }
    this.scheduleNextPoll();
    void this.poll('startup');
  }

  private scheduleNextPoll(): void {
    const now = new Date();
    const nextTime = this.calculateNextPollTime(now);
    const delayMs = nextTime.getTime() - now.getTime();

    GoogleSheetPollerService.logger.log(
      `Google Sheets poller scheduled for ${nextTime.toISOString()} (in ${Math.round(delayMs / 1000)}s)`,
    );

    this.timer = setTimeout(() => {
      void this.poll('scheduled');
      this.scheduleNextPoll();
    }, delayMs);
    this.timer.unref();
  }

  private calculateNextPollTime(from: Date): Date {
    const current = new Date(from);
    const hour = current.getHours();
    const minute = current.getMinutes();
    const second = current.getSeconds();

    // Find the next scheduled minute in the SCHEDULED_MINUTES list
    let nextHour = hour;
    let nextMinute = GoogleSheetPollerService.SCHEDULED_MINUTES.find(m => m > hour);

    if (nextMinute === undefined) {
      // No more scheduled times today, start from tomorrow at the first time
      nextMinute = GoogleSheetPollerService.SCHEDULED_MINUTES[0];
      current.setDate(current.getDate() + 1);
      current.setHours(nextMinute, 55, 0, 0);
    } else {
      current.setHours(nextMinute, 55, 0, 0);
    }

    return current;
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.backoffTimer) clearTimeout(this.backoffTimer);
  }

  /* ══════════════════════════════════════════════════════════════════════
   * SCHEDULED SWEEP — verified sheets that are due
   * ══════════════════════════════════════════════════════════════════════ */

  async poll(reason: string): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    let rateLimited = false;
    try {
      const now = new Date();
      const rows = await this.db.integration.findMany({
        where: {
          type: 'google_sheet',
          status: true,
          deletedAt: null,
          verifiedAt: { not: null }, // ← the badge gate
          googleSheet: {
            is: {
              oauthAccountId: { not: null },
              spreadsheetId: { not: null },
              OR: [{ nextPollAt: null }, { nextPollAt: { lte: now } }],
            },
          },
        },
        select: this.rowSelect,
      });

      let enqueued = 0;
      for (const row of rows) {
        const s = row.googleSheet;
        if (!s?.oauthAccountId || !s.spreadsheetId) continue;
        try {
          const summary = await this.pollOne(row.id, s);
          enqueued += summary.enqueued;
          if (summary.reason === 'rate-limited') rateLimited = true;
        } catch (e) {
          GoogleSheetPollerService.logger.error(
            `sheet poll failed for integration ${row.id}: ${errText(e)}`,
          );
        }
      }
      if (enqueued > 0) {
        GoogleSheetPollerService.logger.log(
          `queued ${enqueued} order(s) from Google Sheets (${reason}).`,
        );
      }
    } finally {
      this.polling = false;
    }

    // Honour "try again after 10 minutes" precisely — a one-shot, not a second
    // interval, and only when something was actually rate-limited.
    if (rateLimited && !this.backoffTimer) {
      this.backoffTimer = setTimeout(() => {
        this.backoffTimer = undefined;
        void this.poll('rate-limit-retry');
      }, GoogleSheetPollerService.RATE_LIMIT_BACKOFF_MS);
      this.backoffTimer.unref();
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * MANUAL "Fetch" — one sheet, on demand, bypasses the due/verified gate
   * ══════════════════════════════════════════════════════════════════════ */

  async pollIntegration(
    integrationId: string,
    reason: string,
  ): Promise<SheetFetchSummary> {
    const row = await this.db.integration.findFirst({
      where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
      select: this.rowSelect,
    });
    if (!row) {
      return blankSummary(
        'no-integration',
        'That Google Sheet connection no longer exists.',
      );
    }
    const s = row.googleSheet;
    if (!s?.oauthAccountId) {
      return blankSummary(
        'no-account',
        'Link a Google account to this connection first.',
      );
    }
    if (!s.spreadsheetId) {
      return blankSummary('no-sheet', 'Add the spreadsheet link first.');
    }

    try {
      return await this.pollOne(integrationId, s);
    } catch (e) {
      GoogleSheetPollerService.logger.error(
        `manual fetch failed for integration ${integrationId} (${reason}): ${errText(
          e,
        )}`,
      );
      const summary = blankSummary(
        'error',
        'The sheet could not be read. Try again shortly.',
        s.lastRowImported,
      );
      await this.persist(s.id, summary, s.lastRowImported, null);
      return summary;
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * ONE SHEET
   * ══════════════════════════════════════════════════════════════════════ */

  private async pollOne(
    integrationId: string,
    cfg: SheetCfg,
  ): Promise<SheetFetchSummary> {
    const cursorBefore = cfg.lastRowImported;
    const state = readSyncState(cfg.syncStateJson);
    const skipped: Array<{ row: number; reason: string }> = [];
    const noteSkip = (rowNo: number, why: string): void => {
      if (skipped.length < GoogleSheetPollerService.MAX_SKIP_SAMPLES) {
        skipped.push({ row: rowNo, reason: why });
      }
    };
    const sid = this.sheetId(cfg.spreadsheetId)!;
    const tab = cfg.sheetName ?? null;
    const lastCol = columnLetter(GoogleSheetPollerService.LAST_DATA_COL);

    /* ── 1. who can write? (critical if nobody) ───────────────────────── */
    const res = await this.writer.resolveWriter(cfg.oauthAccountId);
    if (!res.writer) {
      return this.critical(
        integrationId,
        cfg,
        state,
        'no-writer',
        res.reason ??
          'No Google account can write the tracking columns to this sheet.',
        cursorBefore,
      );
    }
    const writerMode = res.writer.mode;

    /* ── 2. tokens ───────────────────────────────────────────────────── */
    let readToken: string;
    let writeToken: string;
    try {
      readToken = await this.oauth.accessTokenFor(cfg.oauthAccountId!);
      writeToken =
        writerMode === 'account' ? readToken : await res.writer.token();
    } catch (e) {
      return this.critical(
        integrationId,
        cfg,
        state,
        'auth',
        'The Google authorization for this sheet has expired. Reconnect the account.',
        cursorBefore,
        errText(e),
      );
    }

    /* ── 3. open the spreadsheet + confirm the tab ────────────────────── */
    let meta;
    try {
      meta = await this.writer.getMeta(readToken, sid);
    } catch (e) {
      return this.fromHttp(integrationId, cfg, state, e, cursorBefore);
    }
    if (tab) {
      const hit = meta.tabs.some(
        (t) => t.title.trim().toLowerCase() === tab.trim().toLowerCase(),
      );
      if (!hit) {
        const names = meta.tabs.map((t) => t.title).filter(Boolean);
        return this.critical(
          integrationId,
          cfg,
          state,
          'tab-missing',
          `The tab "${tab}" is not in this spreadsheet anymore.` +
            (names.length ? ` Tabs present: ${names.join(', ')}.` : ''),
          cursorBefore,
        );
      }
    }

    /* ── 4. header row + mapped-column check (critical) ───────────────── */
    let header: string[];
    try {
      const rows = await this.writer.readValues(
        readToken,
        sid,
        rangeOf(tab, `A1:${lastCol}1`),
      );
      header = (rows[0] ?? []).map(cellText);
    } catch (e) {
      return this.fromHttp(integrationId, cfg, state, e, cursorBefore);
    }
    if (header.every((h) => h === '')) {
      return this.critical(
        integrationId,
        cfg,
        state,
        'no-header',
        'Row 1 of that tab is empty — it needs a header row naming each column.',
        cursorBefore,
      );
    }
    const mapping = cfg.columnMapping as MappingDocument;
    const missing = unmappedColumns(mapping, header);
    if (missing.length > 0) {
      return this.critical(
        integrationId,
        cfg,
        state,
        'mapping-missing',
        `The sheet is missing column${missing.length === 1 ? '' : 's'} the ` +
          `mapping needs: ${missing.join(', ')}. Fix the header or the mapping, then re-test.`,
        cursorBefore,
      );
    }

    /* ── 5. ensure the checkpoint columns exist (this IS the write probe) ─ */
    let cols: CheckpointColumns;
    try {
      cols = await this.writer.ensureColumns(writeToken, sid, tab, header);
    } catch (e) {
      if (
        e instanceof SheetsHttpError &&
        (e.status === 429 || e.status >= 500)
      ) {
        return this.rateLimited(integrationId, cfg, state, cursorBefore);
      }
      return this.critical(
        integrationId,
        cfg,
        state,
        'no-write',
        `The tracking columns (fetch_status / fetch / fetch_logs) could not be written. Reconnect the linked Google account with edit access.`,
        cursorBefore,
        errText(e),
      );
    }

    /* ── 6. read the NEW-ROW tail window ─────────────────────────────── */
    const firstNew = Math.max(cursorBefore + 1, 2);
    const windowEnd = firstNew + GoogleSheetPollerService.WINDOW;
    let windowRows: string[][];
    try {
      windowRows = await this.writer.readValues(
        readToken,
        sid,
        rangeOf(tab, `A${firstNew}:${lastCol}${windowEnd}`),
      );
    } catch (e) {
      return this.fromHttp(integrationId, cfg, state, e, cursorBefore);
    }
    const lastRowSeen = Math.max(
      cursorBefore,
      firstNew - 1 + windowRows.length,
    );

    /* ── 7. re-check rows previously stamped 'failed' for a cleared status ─ */
    const reclaimed: Array<{ row: number; cells: string[] }> = [];
    const stillFailed: NonNullable<SyncState['failed']> = [];
    const failedList = (state.failed ?? []).slice(
      0,
      GoogleSheetPollerService.MAX_FAILED_RECHECK,
    );
    if (failedList.length > 0) {
      const ranges = failedList.map((f) =>
        rangeOf(tab, `A${f.row}:${lastCol}${f.row}`),
      );
      try {
        const got = await this.writer.batchGet(readToken, sid, ranges);
        failedList.forEach((f, i) => {
          const cells = got[ranges[i]]?.[0] ?? [];
          const statusCell = cellText(cells[cols.status] ?? '');
          if (statusCell === '') {
            reclaimed.push({ row: f.row, cells });
          } else {
            stillFailed.push(f);
          }
        });
      } catch {
        // A transient read failure on the retry lane must not fail the whole
        // poll — the new-row lane is what matters. Keep them all.
        stillFailed.push(...failedList);
      }
    }
    // Failed rows beyond the recheck cap this pass are carried untouched.
    for (const f of (state.failed ?? []).slice(
      GoogleSheetPollerService.MAX_FAILED_RECHECK,
    )) {
      stillFailed.push(f);
    }

    /* ── 8. build records → group by Reference ───────────────────────── */
    const { fields } = invertMapping(mapping);
    const refHeader =
      [...fields].find(([, k]) => k === 'Reference')?.[0] ?? null;
    const headerIdx = (name: string | null): number => {
      if (!name) return -1;
      const want = name.trim().toLowerCase();
      return header.findIndex((h) => h.trim().toLowerCase() === want);
    };
    const refIdx = headerIdx(refHeader);
    // Grouping key = Reference when the row carries one, else Phone. A merchant
    // who repeats the customer per product line without a Reference column
    // still gets ONE multi-line order instead of N single-line orders.
    const phoneHeader =
      [...fields].find(([, k]) => k === 'Phone')?.[0] ?? null;
    const phoneIdx = headerIdx(phoneHeader);

    interface Group {
      firstRow: number;
      rows: number[];
      /** Reference value, or the digits of Phone — whatever rows share. */
      key: string;
      head: Record<string, string>;
      lines: Array<Record<string, string>>;
      /** set for a reclaimed failed group — its retry counter. */
      retry?: number;
    }
    const groups: Group[] = [];
    let scanned = 0;

    const ingestRow = (
      rowNo: number,
      raw: string[],
      opts: { reclaimedRetry?: number },
    ): void => {
      const rec: Record<string, string> = {};
      header.forEach((h, c) => {
        if (h) rec[h] = cellText(raw[c] ?? '');
      });
      if (Object.values(rec).every((v) => v === '')) {
        noteSkip(rowNo, 'blank row');
        return;
      }
      // Respect the marker: a non-empty status is "already handled" unless this
      // row was explicitly reclaimed (merchant cleared it).
      const statusCell = cellText(raw[cols.status] ?? '');
      if (statusCell !== '' && opts.reclaimedRetry === undefined) {
        noteSkip(rowNo, `already ${statusCell}`);
        return;
      }
      scanned++;
      const ref = refIdx >= 0 ? cellText(raw[refIdx] ?? '') : '';
      const phoneDigits =
        phoneIdx >= 0
          ? cellText(raw[phoneIdx] ?? '').replace(/[^\d+]/g, '')
          : '';
      const key = ref || phoneDigits;
      const prev = groups[groups.length - 1];
      if (
        key &&
        prev &&
        opts.reclaimedRetry === undefined &&
        prev.retry === undefined &&
        prev.key === key
      ) {
        prev.rows.push(rowNo);
        prev.lines.push(rec);
      } else {
        groups.push({
          firstRow: rowNo,
          rows: [rowNo],
          key,
          head: rec,
          lines: [rec],
          retry: opts.reclaimedRetry,
        });
      }
    };

    for (const r of reclaimed) {
      const f = failedList.find((x) => x.row === r.row);
      ingestRow(r.row, r.cells, { reclaimedRetry: (f?.tries ?? 0) + 1 });
    }
    for (let i = 0; i < windowRows.length; i++) {
      ingestRow(firstNew + i, windowRows[i] ?? [], {});
    }

    /* ── 9. enqueue ─────────────────────────────────────────────────── */
    const { products } = invertMapping(mapping);
    const hasLineCols = products.size > 0;
    let enqueued = 0;
    let duplicates = 0;

    for (const g of groups) {
      const payload: Record<string, unknown> = { ...g.head };
      if (hasLineCols) payload.Products = g.lines;
      const body = JSON.stringify(payload);
      const digest = createHash('sha1').update(body).digest('hex').slice(0, 8);
      const retrySuffix = g.retry ? `:retry${g.retry}` : '';
      const eventId = `gsheet:${sid}:${tab ?? ''}:r${g.firstRow}:${digest}${retrySuffix}`;

      const outcome = await this.queue.enqueue({
        integrationId,
        source: 'google_sheet',
        eventId,
        rawPayload: body,
        headers: {
          'x-gsheet-row': String(g.firstRow),
          'x-gsheet-rows': JSON.stringify(g.rows),
          'x-gsheet-sheet-id': String(cfg.id),
        },
      });
      if (outcome === 'queued') enqueued++;
      else duplicates++;
    }

    /* ── 10. persist trace + sync state; clear any transient revoke ───── */
    const wasTransientRevoke =
      state.revokedReason === 'rate-limited' || state.revokedReason === 'auth';
    let reVerified = false;
    if (wasTransientRevoke) {
      // The revoke set `status = false` too (ck_int_verified forbids
      // status=1 + verified_at NULL). A transient heal restores both — the
      // poller only ever un-verified what it itself broke here.
      await this.db.integration
        .update({
          where: { id: integrationId },
          data: { verifiedAt: new Date(), status: true },
        })
        .catch(() => undefined);
      await this.cache.bumpVersion('int').catch(() => undefined);
      reVerified = true;
    }

    const summary: SheetFetchSummary = {
      ok: true,
      message:
        enqueued > 0
          ? `${enqueued} order${enqueued === 1 ? '' : 's'} queued from ${scanned} row${scanned === 1 ? '' : 's'}.`
          : scanned > 0
            ? `Read ${scanned} row${scanned === 1 ? '' : 's'} — already queued, nothing new.`
            : 'No new rows since the last sync.',
      reason: enqueued > 0 ? 'imported' : scanned > 0 ? 'duplicate' : 'no-new',
      scanned,
      enqueued,
      duplicates,
      skipped,
      cursorBefore,
      cursorAfter: lastRowSeen,
      at: new Date().toISOString(),
      reVerified: reVerified || undefined,
    };

    const nextState: SyncState = {
      writerMode,
      cols: { status: cols.status, fetch: cols.fetch, logs: cols.logs },
      headerSig: cols.headerSig,
      failed: stillFailed.length ? stillFailed : undefined,
      revokedReason: undefined,
    };
    await this.persist(cfg.id, summary, lastRowSeen, nextState);
    return summary;
  }

  /* ══════════════════════════════════════════════════════════════════════
   * OUTCOME WRITE-BACK — called by the intake consumer when a job finishes
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Stamp `success` / `failed` on the sheet rows of one integration, batched.
   * Resolves `false` when the sheet could not be written (caller may retry).
   * `success` rows also get `fetch` = now and drop out of the failed list;
   * `failed` rows get `fetch_logs` = the reason and join the failed list so a
   * later poll re-checks whether the merchant cleared them.
   */
  async stampOutcome(
    sheetRowId: number,
    entries: Array<{
      rows: number[];
      ref: string | null;
      outcome: 'success' | 'failed' | 'retrying';
      log?: string;
      orderId?: string;
    }>,
  ): Promise<boolean> {
    if (entries.length === 0) return true;
    const row = await this.db.integrationGoogleSheet.findUnique({
      where: { id: sheetRowId },
      select: {
        id: true,
        oauthAccountId: true,
        spreadsheetId: true,
        sheetName: true,
        syncStateJson: true,
      },
    });
    if (!row?.spreadsheetId || !row.oauthAccountId) return true;

    const state = readSyncState(row.syncStateJson);
    const res = await this.writer.resolveWriter(row.oauthAccountId);
    if (!res.writer || !state.cols) {
      // No cached column map yet, or no writer — the next full poll will do it.
      GoogleSheetPollerService.logger.warn(
        `stampOutcome: sheet ${sheetRowId} not ready (writer=${!!res.writer}, cols=${!!state.cols}) — deferred to next poll`,
      );
      return false;
    }

    let token: string;
    try {
      token =
        res.writer.mode === 'account'
          ? await this.oauth.accessTokenFor(row.oauthAccountId)
          : await res.writer.token();
    } catch {
      return false;
    }

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const cols: CheckpointColumns = {
      status: state.cols.status,
      fetch: state.cols.fetch,
      logs: state.cols.logs,
      created: false,
      headerSig: state.headerSig ?? '',
    };
    const writes = entries.flatMap((e) =>
      e.rows.map((r) => ({
        row: r,
        status: e.outcome,
        // Every outcome carries the date of THIS attempt, so the merchant sees
        // when it last ran. The reason is written for failed + retrying.
        fetch: now,
        logs:
          e.outcome === 'success'
            ? e.orderId
              ? `ID: ${e.orderId}`
              : ''
            : (e.log ?? 'Rejected.').slice(0, 200),
      })),
    );

    try {
      await this.writer.writeCheckpoints(
        token,
        this.sheetId(row.spreadsheetId)!,
        row.sheetName ?? null,
        cols,
        writes,
      );
    } catch (e) {
      GoogleSheetPollerService.logger.error(
        `stampOutcome: write failed for sheet ${sheetRowId}: ${errText(e)}`,
      );
      return false;
    }

    // Update the failed list.
    const failed = new Map(
      (state.failed ?? []).map((f) => [f.row, f] as const),
    );
    for (const e of entries) {
      for (const r of e.rows) {
        if (e.outcome !== 'failed') failed.delete(r);
        else if (!failed.has(r))
          failed.set(r, { row: r, ref: e.ref, tries: 0 });
      }
    }
    const nextFailed = [...failed.values()];
    await this.db.integrationGoogleSheet
      .update({
        where: { id: sheetRowId },
        data: {
          syncStateJson: {
            ...state,
            failed: nextFailed.length ? nextFailed : undefined,
          } as unknown as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
    return true;
  }

  /* ══════════════════════════════════════════════════════════════════════
   * RETRY RE-READS THE ROW — never the stored payload
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Rebuild a queued sheet job's payload from the LIVE sheet rows it came from
   * (`x-gsheet-rows`), so a retry sees what the merchant fixed. Same grouping
   * shape as the poll: first row = head, every row = a line.
   *
   * `terminal` = the row can never succeed as it stands (blank / deleted);
   * everything else (Google hiccup, auth) is retryable.
   */
  async refreshPayload(
    headers: unknown,
  ): Promise<
    | { ok: true; body: string }
    | { ok: false; terminal: boolean; reason: string }
  > {
    const h = (headers && typeof headers === 'object' ? headers : {}) as Record<
      string,
      unknown
    >;
    const sheetRowId = Number(h['x-gsheet-sheet-id']);
    let rows: number[] = [];
    try {
      const parsed = JSON.parse(String(h['x-gsheet-rows'] ?? '[]')) as unknown;
      if (Array.isArray(parsed)) {
        rows = parsed.map(Number).filter((n) => Number.isInteger(n) && n > 1);
      }
    } catch {
      /* no rows recorded */
    }
    if (!Number.isInteger(sheetRowId) || sheetRowId <= 0 || rows.length === 0) {
      return { ok: false, terminal: true, reason: 'Sheet row is unknown.' };
    }
    try {
      const cfg = await this.db.integrationGoogleSheet.findUnique({
        where: { id: sheetRowId },
        select: {
          oauthAccountId: true,
          spreadsheetId: true,
          sheetName: true,
          columnMapping: true,
        },
      });
      if (!cfg?.oauthAccountId || !cfg.spreadsheetId) {
        return { ok: false, terminal: false, reason: 'Sheet link is not ready.' };
      }
      const sid = this.sheetId(cfg.spreadsheetId)!;
      const tab = cfg.sheetName ?? null;
      const lastCol = columnLetter(GoogleSheetPollerService.LAST_DATA_COL);
      const token = await this.oauth.accessTokenFor(cfg.oauthAccountId);
      const ranges = [
        rangeOf(tab, `A1:${lastCol}1`),
        ...rows.map((r) => rangeOf(tab, `A${r}:${lastCol}${r}`)),
      ];
      const got = await this.writer.batchGet(token, sid, ranges);
      const header = (got[ranges[0]]?.[0] ?? []).map(cellText);
      const recs = rows.map((_, i) => {
        const raw = got[ranges[i + 1]]?.[0] ?? [];
        const rec: Record<string, string> = {};
        header.forEach((name, c) => {
          if (name) rec[name] = cellText(raw[c] ?? '');
        });
        return rec;
      });
      const live = recs.filter((r) => Object.values(r).some((v) => v !== ''));
      if (live.length === 0) {
        return {
          ok: false,
          terminal: true,
          reason: `Row ${rows.join(', ')} is empty now.`,
        };
      }
      const payload: Record<string, unknown> = { ...live[0] };
      if (invertMapping(cfg.columnMapping as MappingDocument).products.size > 0) {
        payload.Products = live;
      }
      return { ok: true, body: JSON.stringify(payload) };
    } catch (e) {
      return {
        ok: false,
        terminal: false,
        reason: `Could not re-read the sheet row: ${errText(e)}`.slice(0, 300),
      };
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * "Retry failed rows" — blank the fetch_status cell of every stamped row
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Clear the `fetch_status` cell of every row this sheet currently has
   * stamped 'failed'. The cells are left in `sync_state_json.failed` on
   * purpose — the next poll's retry lane re-reads them, sees the empty status,
   * and re-enqueues each with a fresh event id. One `values.batchUpdate`.
   */
  async clearFailedRows(
    integrationId: string,
  ): Promise<{ cleared: number; message: string }> {
    const row = await this.db.integration.findFirst({
      where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
      select: this.rowSelect,
    });
    const s = row?.googleSheet;
    if (!s?.spreadsheetId || !s.oauthAccountId) {
      return {
        cleared: 0,
        message: 'That Google Sheet connection is not ready.',
      };
    }
    const state = readSyncState(s.syncStateJson);
    const failed = state.failed ?? [];
    if (failed.length === 0 || !state.cols) {
      return { cleared: 0, message: 'No failed rows to retry.' };
    }

    const resw = await this.writer.resolveWriter(s.oauthAccountId);
    if (!resw.writer) {
      return {
        cleared: 0,
        message: resw.reason ?? 'No account can write to this sheet.',
      };
    }
    let token: string;
    try {
      token =
        resw.writer.mode === 'account'
          ? await this.oauth.accessTokenFor(s.oauthAccountId)
          : await resw.writer.token();
    } catch {
      return { cleared: 0, message: 'Could not authenticate to the sheet.' };
    }

    const cols: CheckpointColumns = {
      status: state.cols.status,
      fetch: state.cols.fetch,
      logs: state.cols.logs,
      created: false,
      headerSig: state.headerSig ?? '',
    };
    try {
      await this.writer.writeCheckpoints(
        token,
        this.sheetId(s.spreadsheetId)!,
        s.sheetName ?? null,
        cols,
        failed.map((f) => ({ row: f.row, status: '' as const, logs: '' })),
      );
    } catch (e) {
      return {
        cleared: 0,
        message: `Could not clear the rows: ${errText(e)}`,
      };
    }
    return {
      cleared: failed.length,
      message: `Cleared ${failed.length} failed row${failed.length === 1 ? '' : 's'}. They re-import on the next sync.`,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * ADMIN "Reset" — read the cursor / move it by hand / optionally wipe the tab
   * ══════════════════════════════════════════════════════════════════════ */

  /** Rows probed past the cursor to find where the sheet ends. Bounded. */
  private static readonly RESET_PROBE_ROWS = 5_000;
  private static readonly RESET_SAMPLE_CELLS = 4;

  /**
   * What the Reset pop-up shows. The cursor always comes from our own DB; the
   * live sheet is best-effort (a dead link must not block a reset — that is
   * often exactly why an admin is resetting).
   */
  async resetInfo(integrationId: string): Promise<{
    cursor: number;
    sheetLastRow: number | null;
    lastRowCapped: boolean;
    sample: Array<{ header: string; value: string }>;
    note: string | null;
  }> {
    const row = await this.db.integration.findFirst({
      where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
      select: this.rowSelect,
    });
    const s = row?.googleSheet;
    const cursor = s?.lastRowImported ?? 0;
    const out = {
      cursor,
      sheetLastRow: null as number | null,
      lastRowCapped: false,
      sample: [] as Array<{ header: string; value: string }>,
      note: null as string | null,
    };
    if (!s?.oauthAccountId || !s.spreadsheetId) {
      out.note = 'No Google account or spreadsheet is linked yet.';
      return out;
    }
    try {
      const sid = this.sheetId(s.spreadsheetId)!;
      const tab = s.sheetName ?? null;
      const lastCol = columnLetter(GoogleSheetPollerService.LAST_DATA_COL);
      const token = await this.oauth.accessTokenFor(s.oauthAccountId);
      const start = Math.max(cursor, 2);
      const end = start + GoogleSheetPollerService.RESET_PROBE_ROWS - 1;
      const ranges = [
        rangeOf(tab, `A1:${lastCol}1`),
        rangeOf(tab, `A${start}:${lastCol}${end}`),
      ];
      const got = await this.writer.batchGet(token, sid, ranges);
      const header = (got[ranges[0]]?.[0] ?? []).map(cellText);
      const win = got[ranges[1]] ?? [];
      // Trailing all-blank rows are not "the end" of the data.
      let n = win.length;
      while (n > 0 && win[n - 1].every((c) => cellText(c) === '')) n--;
      if (n === 0) {
        out.note =
          cursor >= 2
            ? `The sheet has no data at or after row ${cursor}.`
            : 'The sheet has no data rows yet.';
        return out;
      }
      out.sheetLastRow = start + n - 1;
      out.lastRowCapped = win.length >= GoogleSheetPollerService.RESET_PROBE_ROWS;
      if (cursor >= 2) {
        const own = new Set(
          Object.values(CHECKPOINT_HEADERS).map((h) => h.toLowerCase()),
        );
        for (let c = 0; c < header.length; c++) {
          const h = header[c];
          const v = cellText(win[0]?.[c] ?? '');
          if (!h || !v || own.has(h.toLowerCase())) continue;
          out.sample.push({ header: h, value: v.slice(0, 60) });
          if (out.sample.length >= GoogleSheetPollerService.RESET_SAMPLE_CELLS) {
            break;
          }
        }
      }
    } catch (e) {
      GoogleSheetPollerService.logger.warn(
        `resetInfo: live sheet read failed for integration ${integrationId}: ${errText(e)}`,
      );
      out.note = 'The live sheet could not be read right now.';
    }
    return out;
  }

  /**
   * Move the sync cursor to `row` (the last row the sync should treat as
   * already read — the next pull starts at `row + 1`). With `cleanup` the tab is
   * first wiped down to its header and the cursor is forced back to the start.
   *
   * Safety: refuses while the scheduled sweep is mid-flight (it would overwrite
   * the cursor on persist). Re-reading earlier rows can never double-import —
   * `uq_intake_event` makes an already-queued row a duplicate, and a row whose
   * `fetch_status` is filled is skipped.
   */
  async resetCursor(
    integrationId: string,
    row: number,
    cleanup: boolean,
  ): Promise<{ ok: boolean; message: string; cursor: number }> {
    const found = await this.db.integration.findFirst({
      where: { id: integrationId, deletedAt: null, type: 'google_sheet' },
      select: this.rowSelect,
    });
    const s = found?.googleSheet;
    if (!s) {
      return { ok: false, message: 'That Google Sheet connection no longer exists.', cursor: 0 };
    }
    if (this.polling) {
      return {
        ok: false,
        message: 'A sync is running right now. Try again in a minute.',
        cursor: s.lastRowImported,
      };
    }
    // 1 = the header row: the next pull starts at row 2, the first data row.
    const target = cleanup ? 1 : row;
    if (cleanup) {
      if (!s.oauthAccountId || !s.spreadsheetId) {
        return {
          ok: false,
          message: 'Link a Google account and spreadsheet before cleaning it up.',
          cursor: s.lastRowImported,
        };
      }
      const resw = await this.writer.resolveWriter(s.oauthAccountId);
      if (!resw.writer) {
        return {
          ok: false,
          message: resw.reason ?? 'No account can write to this sheet.',
          cursor: s.lastRowImported,
        };
      }
      try {
        const token = await resw.writer.token();
        await this.writer.clearDataRows(
          token,
          this.sheetId(s.spreadsheetId)!,
          s.sheetName ?? null,
          columnLetter(GoogleSheetPollerService.LAST_DATA_COL),
        );
      } catch (e) {
        GoogleSheetPollerService.logger.error(
          `reset clean-up failed for integration ${integrationId}: ${errText(e)}`,
        );
        return {
          ok: false,
          message: 'The sheet could not be cleaned up, so nothing was changed.',
          cursor: s.lastRowImported,
        };
      }
    }

    const state = readSyncState(s.syncStateJson);
    await this.db.integrationGoogleSheet.update({
      where: { id: s.id },
      data: {
        lastRowImported: target,
        nextPollAt: null,
        // A wiped tab has no failed rows left to retry.
        ...(cleanup
          ? {
              syncStateJson: {
                ...state,
                failed: undefined,
              } as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
    GoogleSheetPollerService.logger.log(
      `integration ${integrationId}: cursor ${s.lastRowImported} → ${target}${cleanup ? ' (sheet cleaned up)' : ''}.`,
    );
    return {
      ok: true,
      cursor: target,
      message: cleanup
        ? 'Sheet cleaned up. The next sync starts from the first row.'
        : target === s.lastRowImported
          ? 'Already at that row — nothing changed.'
          : `Reset to row ${target}. The next sync reads from row ${target + 1}.`,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * helpers
   * ══════════════════════════════════════════════════════════════════════ */

  private readonly rowSelect = {
    id: true,
    googleSheet: {
      select: {
        id: true,
        oauthAccountId: true,
        spreadsheetId: true,
        sheetName: true,
        columnMapping: true,
        lastRowImported: true,
        syncStateJson: true,
      },
    },
  } as const;

  /**
   * One write: advance the cursor, stamp the trace + state.
   *
   * The cursor is written ONLY if it still holds the value this poll started
   * from (`summary.cursorBefore`). A poll reads the cursor, spends seconds-to-
   * minutes on Google + the queue, then writes it back — so without this guard a
   * cursor changed meanwhile (a manual edit, the admin Reset) was silently
   * overwritten with the stale value the poll began with. When it has moved, the
   * trace/state are still saved but the newer cursor wins.
   */
  private async persist(
    gsheetRowId: number,
    summary: SheetFetchSummary,
    cursorAfter: number,
    state: SyncState | null,
  ): Promise<void> {
    const trace = {
      lastSyncedAt: new Date(),
      lastFetchJson: summary as unknown as Prisma.InputJsonValue,
      lastFetchAt: new Date(),
      nextPollAt:
        summary.reason === 'rate-limited'
          ? new Date(Date.now() + GoogleSheetPollerService.RATE_LIMIT_BACKOFF_MS)
          : null,
      ...(state
        ? { syncStateJson: state as unknown as Prisma.InputJsonValue }
        : {}),
    };
    try {
      const { count } = await this.db.integrationGoogleSheet.updateMany({
        where: { id: gsheetRowId, lastRowImported: summary.cursorBefore },
        data: { ...trace, lastRowImported: Math.max(cursorAfter, 0) },
      });
      if (count === 0) {
        GoogleSheetPollerService.logger.warn(
          `gsheet ${gsheetRowId}: cursor changed during the poll (was ${summary.cursorBefore}) — keeping the new value.`,
        );
        await this.db.integrationGoogleSheet.update({
          where: { id: gsheetRowId },
          data: trace,
        });
      }
    } catch (e: unknown) {
      GoogleSheetPollerService.logger.error(
        `could not persist fetch trace for gsheet ${gsheetRowId}: ${errText(e)}`,
      );
    }
  }

  /** Pull the verified badge, persist the reason, return a failed summary. */
  private async critical(
    integrationId: string,
    cfg: SheetCfg,
    state: SyncState,
    reason: string,
    message: string,
    cursor: number,
    logExtra?: string,
  ): Promise<SheetFetchSummary> {
    GoogleSheetPollerService.logger.error(
      `integration ${integrationId}: sheet UNVERIFIED (${reason}) — ${message}${
        logExtra ? ` [${logExtra}]` : ''
      }`,
    );
    // `ck_int_verified` (CHECK status=0 OR verified_at IS NOT NULL) forbids
    // clearing the badge while the connection is on — so a revoke also pauses
    // it. That is the intended state: dormant until a human re-tests.
    await this.db.integration
      .update({
        where: { id: integrationId },
        data: { verifiedAt: null, status: false },
      })
      .catch(() => undefined);
    await this.cache.bumpVersion('int').catch(() => undefined);

    const summary: SheetFetchSummary = {
      ok: false,
      message,
      reason,
      scanned: 0,
      enqueued: 0,
      duplicates: 0,
      skipped: [],
      cursorBefore: cursor,
      cursorAfter: cursor,
      at: new Date().toISOString(),
      revoked: true,
    };
    await this.persist(cfg.id, summary, cursor, {
      ...state,
      revokedReason: reason,
    });
    return summary;
  }

  private async rateLimited(
    integrationId: string,
    cfg: SheetCfg,
    state: SyncState,
    cursor: number,
  ): Promise<SheetFetchSummary> {
    return this.critical(
      integrationId,
      cfg,
      state,
      'rate-limited',
      'Google rate-limited the request. The sync will retry automatically in 10 minutes.',
      cursor,
    );
  }

  private async fromHttp(
    integrationId: string,
    cfg: SheetCfg,
    state: SyncState,
    e: unknown,
    cursor: number,
  ): Promise<SheetFetchSummary> {
    if (e instanceof SheetsHttpError) {
      if (e.status === 429 || e.status >= 500) {
        return this.rateLimited(integrationId, cfg, state, cursor);
      }
      if (e.status === 403) {
        return this.critical(
          integrationId,
          cfg,
          state,
          'no-access',
          'The linked Google account can no longer open this spreadsheet. Re-share it or reconnect the account.',
          cursor,
          e.message,
        );
      }
      if (e.status === 404) {
        return this.critical(
          integrationId,
          cfg,
          state,
          'not-found',
          'No spreadsheet was found at the saved link.',
          cursor,
          e.message,
        );
      }
      if (e.status === 400) {
        return this.critical(
          integrationId,
          cfg,
          state,
          'bad-range',
          'Google rejected the sheet range — check the tab name.',
          cursor,
          e.message,
        );
      }
    }
    return this.critical(
      integrationId,
      cfg,
      state,
      'error',
      'The sheet could not be read. Re-test the connection.',
      cursor,
      errText(e),
    );
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * free functions
 * ══════════════════════════════════════════════════════════════════════════ */

function rangeOf(tab: string | null, a1: string): string {
  if (!tab) return a1;
  return `'${tab.replace(/'/g, "''")}'!${a1}`;
}

function readSyncState(raw: unknown): SyncState {
  if (!raw || typeof raw !== 'object') return {};
  return raw;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function blankSummary(
  reason: string,
  message: string,
  cursor = 0,
): SheetFetchSummary {
  return {
    ok: reason === 'empty' || reason === 'no-new',
    message,
    reason,
    scanned: 0,
    enqueued: 0,
    duplicates: 0,
    skipped: [],
    cursorBefore: cursor,
    cursorAfter: cursor,
    at: new Date().toISOString(),
  };
}

/**
 * The "their column" names the stored mapping references, minus the ones
 * actually present in the sheet's header row (case-insensitive, trimmed).
 * Exported so `IntegrationVerifyService` runs the identical check.
 */
export function unmappedColumns(
  mapping: MappingDocument | null | undefined,
  headers: string[],
): string[] {
  if (!mapping || typeof mapping !== 'object') return [];
  const present = new Set(
    headers.map((h) => h.trim().toLowerCase()).filter(Boolean),
  );
  const want = new Set<string>();
  for (const [, val] of Object.entries(mapping)) {
    if (typeof val === 'string') {
      if (val.trim()) want.add(val.trim());
    } else if (val && typeof val === 'object') {
      for (const sub of Object.values(val)) {
        if (typeof sub === 'string' && sub.trim()) want.add(sub.trim());
      }
    }
  }
  return [...want].filter((c) => !present.has(c.toLowerCase()));
}

export { headerSignature };
