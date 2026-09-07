/**
 * The Google Sheets poller (048) — the PULL door into the intake queue.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY A POLLER AND NOT A WEBHOOK
 * ═════════════════════════════════════════════════════════════════════════════
 * A spreadsheet cannot call us. So every few minutes this reads each linked
 * sheet from `lastRowImported` forward, turns each new row (or group of rows
 * sharing a Reference) into one `integration_intake_job`, and advances the
 * cursor. From there it is the SAME pipeline as every other source: the
 * consumer claims the job, `sheetAdapter` reshapes it, `OrderIngestService`
 * writes the order.
 *
 * ▲ `lastRowImported` only ever moves FORWARD. We never re-read a row, so a row
 *   edited after import is not re-imported — the same contract the old app's
 *   row-cursor had. `uq_intake_event` is the backstop if a poll overlaps.
 *
 * An interval, not a cron (doctrine §2.4) — same as every other timer here.
 * Skipped entirely when Google OAuth is not configured on the server.
 */

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { GoogleOAuthService } from './google-oauth.service';
import { IntakeQueueService } from './intake-queue.service';
import { invertMapping, type MappingDocument } from './integration-keys';

@Injectable()
export class GoogleSheetPollerService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(GoogleSheetPollerService.name);
  private static readonly TICK_MS = 10 * 60_000;
  /** Rows read per integration per tick — a generous ceiling. */
  private static readonly MAX_ROWS = 5_000;

  private timer?: NodeJS.Timeout;
  private polling = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly oauth: GoogleOAuthService,
    private readonly queue: IntakeQueueService,
  ) {}

  onModuleInit(): void {
    if (!this.oauth.configured) {
      GoogleSheetPollerService.logger.log(
        'Google OAuth not configured — Sheets poller idle.',
      );
      return;
    }
    this.timer = setInterval(
      () => void this.poll('interval'),
      GoogleSheetPollerService.TICK_MS,
    );
    this.timer.unref();
    void this.poll('startup');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Public so a "sync now" button can trigger it later. */
  async poll(reason: string): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const rows = await this.db.integration.findMany({
        where: {
          type: 'google_sheet',
          status: true,
          deletedAt: null,
          googleSheet: {
            is: {
              oauthAccountId: { not: null },
              spreadsheetId: { not: null },
            },
          },
        },
        select: {
          id: true,
          googleSheetId: true,
          googleSheet: {
            select: {
              id: true,
              oauthAccountId: true,
              spreadsheetId: true,
              sheetName: true,
              columnMapping: true,
              lastRowImported: true,
            },
          },
        },
      });

      let enqueued = 0;
      for (const row of rows) {
        const s = row.googleSheet;
        if (!s?.oauthAccountId || !s.spreadsheetId) continue;
        try {
          enqueued += await this.pollOne(row.id, {
            gsheetRowId: s.id,
            oauthAccountId: s.oauthAccountId,
            spreadsheetId: s.spreadsheetId,
            sheetName: s.sheetName,
            columnMapping: s.columnMapping as unknown as MappingDocument,
            lastRow: s.lastRowImported,
          });
        } catch (e) {
          GoogleSheetPollerService.logger.error(
            `sheet poll failed for integration ${row.id}: ${
              e instanceof Error ? e.message : String(e)
            }`,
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
  }

  /* ── one sheet ───────────────────────────────────────────────────────── */

  private async pollOne(
    integrationId: string,
    cfg: {
      gsheetRowId: number;
      oauthAccountId: bigint;
      spreadsheetId: string;
      sheetName: string | null;
      columnMapping: MappingDocument;
      lastRow: number;
    },
  ): Promise<number> {
    const token = await this.oauth.accessTokenFor(cfg.oauthAccountId);
    const range = cfg.sheetName
      ? `${encodeURIComponent(cfg.sheetName)}!A1:Z${GoogleSheetPollerService.MAX_ROWS}`
      : `A1:Z${GoogleSheetPollerService.MAX_ROWS}`;
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cfg.spreadsheetId,
    )}/values/${range}?majorDimension=ROWS`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Sheets API ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = (await res.json()) as { values?: unknown[][] };
    const values = Array.isArray(data.values) ? data.values : [];
    if (values.length < 2) return 0; // header only, or empty

    // A Sheets cell is a string/number/boolean or absent — never an object.
    // Coerce defensively so a surprise shape becomes '' instead of
    // '[object Object]'.
    const cell = (v: unknown): string =>
      v == null || typeof v === 'object' ? '' : String(v).trim();

    const header = (values[0] ?? []).map(cell);
    // Data row N (1-based, matching the operator's own row numbers) is
    // values[N-1]; row 1 is the header, so the first data row is 2.
    const firstNew = Math.max(cfg.lastRow + 1, 2);
    if (firstNew > values.length) return 0;

    const { fields, products } = invertMapping(cfg.columnMapping);
    const refHeader =
      [...fields].find(([, k]) => k === 'Reference')?.[0] ?? null;
    const refIdx = refHeader ? header.indexOf(refHeader) : -1;

    // Build `{ header: cell }` records, grouping consecutive rows that share a
    // non-empty Reference into one order with a `Products` array.
    type Rec = Record<string, string>;
    interface Group {
      firstRow: number;
      head: Rec;
      lines: Rec[];
    }
    const groups: Group[] = [];
    for (let i = firstNew - 1; i < values.length; i++) {
      const raw = values[i] ?? [];
      const rec: Rec = {};
      header.forEach((h, c) => {
        if (h) rec[h] = cell(raw[c]);
      });
      if (Object.values(rec).every((v) => v === '')) continue; // blank row

      const ref = refIdx >= 0 ? cell(raw[refIdx]) : '';
      const prev = groups[groups.length - 1];
      if (ref && prev && prev.head[refHeader ?? ''] === ref) {
        prev.lines.push(rec);
      } else {
        groups.push({ firstRow: i + 1, head: rec, lines: [rec] });
      }
    }
    if (groups.length === 0) return 0;

    // `products` map means the sheet has per-line columns; expose them as a
    // `Products` array so `sheetAdapter` reads lines, not the envelope.
    const hasLineCols = products.size > 0;

    let enqueued = 0;
    for (const g of groups) {
      const payload: Record<string, unknown> = { ...g.head };
      if (hasLineCols) payload.Products = g.lines;

      const body = JSON.stringify(payload);
      const digest = createHash('sha1').update(body).digest('hex').slice(0, 8);
      const eventId = `gsheet:${cfg.spreadsheetId}:${cfg.sheetName ?? ''}:r${g.firstRow}:${digest}`;

      const outcome = await this.queue.enqueue({
        integrationId,
        source: 'google_sheet',
        eventId,
        rawPayload: body,
        headers: { 'x-gsheet-row': String(g.firstRow) },
      });
      if (outcome === 'queued') enqueued++;
    }

    // Advance the cursor to the last row we looked at — forward only.
    const lastRowSeen = values.length;
    await this.db.integrationGoogleSheet.update({
      where: { id: cfg.gsheetRowId },
      data: { lastRowImported: lastRowSeen, lastSyncedAt: new Date() },
    });

    return enqueued;
  }
}
