/**
 * The Google Sheets WRITER (054) — the half of the integration that changes the
 * merchant's spreadsheet.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY A SEPARATE SERVICE FROM THE POLLER AND FROM GoogleOAuthService
 * ═════════════════════════════════════════════════════════════════════════════
 * `GoogleOAuthService` owns the per-user OAuth grant (read path, form helpers).
 * The poller owns "which rows became orders". Writing the three checkpoint
 * columns back — `fetch_status` / `fetch` / `fetch_logs` — is its own concern
 * with its own failure modes (no write scope, sheet not shared, header has no
 * room) and its own auth story: it can run under EITHER the merchant's linked
 * Google account (if that grant carries write scope) OR the platform's own
 * service account (if the merchant shared the sheet with it). That choice, and
 * everything that follows from it, lives here.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WRITER SELECTION (owner: "use his account if it can write, otherwise ours")
 * ─────────────────────────────────────────────────────────────────────────────
 *   1. linked account whose stored grant includes `.../auth/spreadsheets`
 *      (a post-054 reconnect)                                → mode 'account'
 *   2. else the platform service account, IF configured       → mode 'service'
 *      (the tab must be shared with `serviceAccountEmail` as Editor — the Test
 *       screen checks this and prints the address)
 *   3. else                                                   → null + reason
 *
 * Every outbound call carries an explicit AbortSignal timeout (doctrine §6).
 * Nothing here throws for a business reason — callers get a typed result and
 * decide. A raw Google error body names our egress IP and helps no merchant, so
 * it is logged and a plain sentence is surfaced instead.
 */

import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { GoogleOAuthService } from './google-oauth.service';

export type WriterMode = 'account';

const SHEETS_WRITE_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TIMEOUT_MS = 15_000;
/** Rows per `values.batchUpdate` (≤3 ranges each) — keeps bodies well under Sheets limits. */
const CHECKPOINT_CHUNK_ROWS = 500;

/** The three columns this platform owns inside the merchant's tab. */
export const CHECKPOINT_HEADERS = {
  status: 'fetch_status',
  fetch: 'fetch',
  logs: 'fetch_logs',
} as const;

const ROW_COLOURS: Record<
  string,
  { red: number; green: number; blue: number }
> = {
  success: { red: 0.8, green: 0.93, blue: 0.8 },
  failed: { red: 0.96, green: 0.78, blue: 0.78 },
  retrying: { red: 1, green: 0.95, blue: 0.75 },
};

export interface ResolvedWriter {
  mode: WriterMode;
  /** email / identity that will do the writing — for the checklist message. */
  actor: string;
  token(): Promise<string>;
}

export interface WriterResolution {
  writer: ResolvedWriter | null;
  /** Merchant-readable why-not, set only when `writer` is null. */
  reason?: string;
  /** true ⇒ a linked account exists but its grant is `.readonly`. */
  readOnlyAccount?: boolean;
}

export interface SheetMeta {
  title: string;
  tabs: Array<{ title: string; sheetId: number; columnCount: number }>;
}

/** 0-based column indexes of the checkpoint columns, plus provenance. */
export interface CheckpointColumns {
  status: number;
  fetch: number;
  logs: number;
  /** true ⇒ one or more were just appended to the header this call. */
  created: boolean;
  /** Signature of the header row they were resolved against (see poller). */
  headerSig: string;
}

export interface CheckpointWrite {
  /** 1-based sheet row. */
  row: number;
  status?: 'success' | 'failed' | 'retrying' | 'ignored' | '';
  fetch?: string;
  logs?: string;
}

@Injectable()
export class GoogleSheetsWriterService {
  private static readonly logger = new Logger(GoogleSheetsWriterService.name);

  constructor(private readonly oauth: GoogleOAuthService) {}

  /* ── writer selection ───────────────────────────────────────────────── */

  /**
   * Use the user's own OAuth token to write. No service account fallback.
   * If the account doesn't have write access or is disconnected, fail.
   */
  async resolveWriter(
    oauthAccountId: bigint | null | undefined,
  ): Promise<WriterResolution> {
    if (!oauthAccountId) {
      return {
        writer: null,
        reason: 'Link a Google account to this connection first.',
      };
    }

    const meta = await this.oauth.accountMeta(oauthAccountId);
    if (!meta) {
      return {
        writer: null,
        reason: 'The linked Google account no longer exists. Reconnect it.',
      };
    }

    if (!meta.canWrite) {
      return {
        writer: null,
        readOnlyAccount: true,
        reason: 'The linked Google account does not have write access. Reconnect it with edit permission.',
      };
    }

    return {
      writer: {
        mode: 'account',
        actor: meta.email,
        token: () => this.oauth.accessTokenFor(oauthAccountId),
      },
    };
  }

  /* ── reads (shared with the poller / verify) ────────────────────────── */

  /** `spreadsheets.get` for the title + every tab's name and width. */
  async getMeta(token: string, spreadsheetId: string): Promise<SheetMeta> {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties.columnCount)`;
    const data = (await this.getJson(token, url)) as {
      properties?: { title?: string };
      sheets?: Array<{
        properties?: {
          sheetId?: number;
          title?: string;
          gridProperties?: { columnCount?: number };
        };
      }>;
    };
    return {
      title: data.properties?.title ?? '',
      tabs: (data.sheets ?? []).map((s) => ({
        title: s.properties?.title ?? '',
        sheetId: s.properties?.sheetId ?? 0,
        columnCount: s.properties?.gridProperties?.columnCount ?? 26,
      })),
    };
  }

  /** One `values.get`. `range` is already A1 and tab-qualified by the caller. */
  async readValues(
    token: string,
    spreadsheetId: string,
    range: string,
  ): Promise<string[][]> {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values/${encodeURIComponent(range)}?majorDimension=ROWS`;
    const data = (await this.getJson(token, url)) as { values?: unknown[][] };
    return (Array.isArray(data.values) ? data.values : []).map((r) =>
      (Array.isArray(r) ? r : []).map(cellText),
    );
  }

  /** `values.batchGet` — several disjoint ranges in one call (failed-row re-read). */
  async batchGet(
    token: string,
    spreadsheetId: string,
    ranges: string[],
  ): Promise<Record<string, string[][]>> {
    if (ranges.length === 0) return {};
    const qs = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values:batchGet?majorDimension=ROWS&${qs}`;
    const data = (await this.getJson(token, url)) as {
      valueRanges?: Array<{ range?: string; values?: unknown[][] }>;
    };
    const out: Record<string, string[][]> = {};
    (data.valueRanges ?? []).forEach((vr, i) => {
      const key = ranges[i];
      out[key] = (Array.isArray(vr.values) ? vr.values : []).map((r) =>
        (Array.isArray(r) ? r : []).map(cellText),
      );
    });
    return out;
  }

  /* ── the checkpoint columns ─────────────────────────────────────────── */

  /**
   * Locate `fetch_status` / `fetch` / `fetch_logs` in the header row
   * (case-insensitive, trimmed). Any that are missing are APPENDED to the first
   * empty header cell after the last used one, in a single `values.update`.
   * The write itself doubles as the write-permission probe — a 403 here is
   * "SOMEONE with edit rights is needed", surfaced by the caller.
   *
   * `header` is row 1 exactly as read (so index math lines up with the data).
   */
  async ensureColumns(
    writerToken: string,
    spreadsheetId: string,
    sheetName: string | null,
    header: string[],
  ): Promise<CheckpointColumns> {
    const norm = header.map((h) => h.trim().toLowerCase());
    const find = (name: string): number => norm.indexOf(name.toLowerCase());

    let status = find(CHECKPOINT_HEADERS.status);
    let fetch = find(CHECKPOINT_HEADERS.fetch);
    let logs = find(CHECKPOINT_HEADERS.logs);

    const nextFree = (): number => {
      // First index at/after the current header width that isn't already one of
      // ours (guards against appending twice in one call).
      let i = Math.max(header.length, 1);
      const taken = new Set([status, fetch, logs].filter((n) => n >= 0));
      while (taken.has(i)) i++;
      return i;
    };

    const appends: Array<{ col: number; value: string }> = [];
    if (status < 0) {
      status = nextFree();
      appends.push({ col: status, value: CHECKPOINT_HEADERS.status });
    }
    if (fetch < 0) {
      fetch = nextFree();
      appends.push({ col: fetch, value: CHECKPOINT_HEADERS.fetch });
    }
    if (logs < 0) {
      logs = nextFree();
      appends.push({ col: logs, value: CHECKPOINT_HEADERS.logs });
    }

    if (appends.length > 0) {
      await this.batchUpdate(
        writerToken,
        spreadsheetId,
        appends.map((a) => ({
          range: cellRange(sheetName, 1, a.col),
          values: [[a.value]],
        })),
      );
    }

    return {
      status,
      fetch,
      logs,
      created: appends.length > 0,
      headerSig: headerSignature(header),
    };
  }

  /**
   * Stamp the checkpoint cells for a batch of rows in ONE `values.batchUpdate`.
   * Empty batch is a no-op. A write failure is the caller's to interpret
   * (badge revoke vs "retry next poll").
   */
  async writeCheckpoints(
    writerToken: string,
    spreadsheetId: string,
    sheetName: string | null,
    cols: CheckpointColumns,
    rows: CheckpointWrite[],
  ): Promise<void> {
    // A huge fetch is stamped in bounded bulk requests (never one per order,
    // never one unbounded body).
    for (let i = 0; i < rows.length; i += CHECKPOINT_CHUNK_ROWS) {
      await this.writeCheckpointChunk(
        writerToken,
        spreadsheetId,
        sheetName,
        cols,
        rows.slice(i, i + CHECKPOINT_CHUNK_ROWS),
      );
    }
  }

  private async writeCheckpointChunk(
    writerToken: string,
    spreadsheetId: string,
    sheetName: string | null,
    cols: CheckpointColumns,
    rows: CheckpointWrite[],
  ): Promise<void> {
    const data: Array<{ range: string; values: string[][] }> = [];
    for (const r of rows) {
      if (r.status !== undefined) {
        data.push({
          range: cellRange(sheetName, r.row, cols.status),
          values: [[r.status]],
        });
      }
      if (r.fetch !== undefined) {
        data.push({
          range: cellRange(sheetName, r.row, cols.fetch),
          values: [[r.fetch]],
        });
      }
      if (r.logs !== undefined) {
        data.push({
          range: cellRange(sheetName, r.row, cols.logs),
          values: [[r.logs]],
        });
      }
    }
    if (data.length === 0) return;
    await this.batchUpdate(writerToken, spreadsheetId, data);

    // Colour is cosmetic — a failure here must never undo or fail the stamp.
    try {
      await this.colourRows(writerToken, spreadsheetId, sheetName, cols, rows);
    } catch (e) {
      GoogleSheetsWriterService.logger.warn(
        `row colouring failed for ${spreadsheetId}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /**
   * Paint the WHOLE row: green = success, red = failed, amber = retrying, and
   * a cleared status resets the row to no fill. Rows never tried are never
   * touched. One `spreadsheets.batchUpdate` for the lot.
   */
  private async colourRows(
    token: string,
    spreadsheetId: string,
    sheetName: string | null,
    cols: CheckpointColumns,
    rows: CheckpointWrite[],
  ): Promise<void> {
    const painted = rows.filter((r) => r.status !== undefined);
    if (painted.length === 0) return;
    const meta = await this.getMeta(token, spreadsheetId);
    const tab = sheetName
      ? meta.tabs.find(
          (t) => t.title.trim().toLowerCase() === sheetName.trim().toLowerCase(),
        )
      : meta.tabs[0];
    if (!tab) return;
    const width = Math.max(cols.status, cols.fetch, cols.logs) + 1;
    const requests = painted.map((r) => ({
      repeatCell: {
        range: {
          sheetId: tab.sheetId,
          startRowIndex: r.row - 1,
          endRowIndex: r.row,
          startColumnIndex: 0,
          endColumnIndex: width,
        },
        cell: {
          userEnteredFormat: ROW_COLOURS[r.status as string]
            ? { backgroundColor: ROW_COLOURS[r.status as string] }
            : {},
        },
        fields: 'userEnteredFormat.backgroundColor',
      },
    }));
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}:batchUpdate`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new SheetsHttpError(res.status, body.slice(0, 300));
    }
  }

  /**
   * Wipe every data row (row 2 down) of a tab — values AND the success/failed
   * row colours — leaving only the header row. Powers the admin "Reset → clean
   * up". Values are CLEARED, not rows deleted: deleting every non-header row
   * fails on a tab with frozen rows, clearing never does.
   */
  async clearDataRows(
    token: string,
    spreadsheetId: string,
    sheetName: string | null,
    lastCol: string,
  ): Promise<void> {
    const range = sheetName
      ? `'${sheetName.replace(/'/g, "''")}'!A2:${lastCol}`
      : `A2:${lastCol}`;
    const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    const cleared = await fetch(
      `${base}/values/${encodeURIComponent(range)}:clear`,
      {
        method: 'POST',
        headers,
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!cleared.ok) {
      const body = await cleared.text().catch(() => '');
      throw new SheetsHttpError(cleared.status, body.slice(0, 300));
    }

    // Row colours are cosmetic — never fail the clean-up over them.
    try {
      const meta = await this.getMeta(token, spreadsheetId);
      const tab = sheetName
        ? meta.tabs.find(
            (t) =>
              t.title.trim().toLowerCase() === sheetName.trim().toLowerCase(),
          )
        : meta.tabs[0];
      if (!tab) return;
      const res = await fetch(`${base}:batchUpdate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          requests: [
            {
              repeatCell: {
                range: { sheetId: tab.sheetId, startRowIndex: 1 },
                cell: { userEnteredFormat: {} },
                fields: 'userEnteredFormat.backgroundColor',
              },
            },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new SheetsHttpError(res.status, body.slice(0, 300));
      }
    } catch (e) {
      GoogleSheetsWriterService.logger.warn(
        `clean-up colour reset failed for ${spreadsheetId}: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
  }

  /* ── low-level HTTP ─────────────────────────────────────────────────── */

  private async getJson(token: string, url: string): Promise<unknown> {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new SheetsHttpError(res.status, body.slice(0, 300));
    }
    return res.json();
  }

  private async batchUpdate(
    token: string,
    spreadsheetId: string,
    data: Array<{ range: string; values: string[][] }>,
  ): Promise<void> {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}/values:batchUpdate`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ valueInputOption: 'RAW', data }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new SheetsHttpError(res.status, body.slice(0, 300));
    }
  }
}

/* ══════════════════════════════════════════════════════════════════════════
 * helpers — exported where the poller/verify also need them
 * ══════════════════════════════════════════════════════════════════════════ */

export class SheetsHttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`Sheets API ${status}: ${body}`);
    this.name = 'SheetsHttpError';
  }
}

/** A Sheets cell value coerced to trimmed text (objects/errors → ''). */
export function cellText(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (
    typeof v === 'number' ||
    typeof v === 'boolean' ||
    typeof v === 'bigint'
  ) {
    return String(v);
  }
  return '';
}

/** 0-based column index → A1 letters. 0→A, 25→Z, 26→AA … */
export function columnLetter(index: number): string {
  let n = index;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** A tab-qualified single-cell A1 range: `'Orders'!C5`. */
export function cellRange(
  sheetName: string | null,
  row1Based: number,
  col0Based: number,
): string {
  const a1 = `${columnLetter(col0Based)}${row1Based}`;
  if (!sheetName) return a1;
  // A tab name with a quote or space must be quoted; quotes inside are doubled.
  return `'${sheetName.replace(/'/g, "''")}'!${a1}`;
}

/** Stable fingerprint of the header row — order + names, case-insensitive. */
export function headerSignature(header: string[]): string {
  return createHash('sha1')
    .update(header.map((h) => h.trim().toLowerCase()).join(''))
    .digest('hex')
    .slice(0, 12);
}
