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
import { ConfigService } from '@nestjs/config';
import { JWT } from 'google-auth-library';
import { createHash } from 'node:crypto';
import { GoogleOAuthService } from './google-oauth.service';

export type WriterMode = 'account' | 'service';

const SHEETS_WRITE_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const TIMEOUT_MS = 15_000;

/** The three columns this platform owns inside the merchant's tab. */
export const CHECKPOINT_HEADERS = {
  status: 'fetch_status',
  fetch: 'fetch',
  logs: 'fetch_logs',
} as const;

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
  /** true ⇒ a linked account exists but its grant is `.readonly` (pre-054). */
  readOnlyAccount?: boolean;
  /** Set when the only path forward is the service account — surfaced so the
   *  Test screen can tell the merchant which address to share the sheet with. */
  serviceAccountEmail?: string;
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
  status?: 'success' | 'failed' | '';
  fetch?: string;
  logs?: string;
}

@Injectable()
export class GoogleSheetsWriterService {
  private static readonly logger = new Logger(GoogleSheetsWriterService.name);
  private jwt?: JWT;

  constructor(
    private readonly config: ConfigService,
    private readonly oauth: GoogleOAuthService,
  ) {}

  /* ── configuration ──────────────────────────────────────────────────── */

  get serviceAccountEmail(): string {
    return this.config.get<string>('google.serviceAccountEmail') ?? '';
  }

  private get serviceAccountKey(): string {
    return this.config.get<string>('google.serviceAccountKey') ?? '';
  }

  get serviceAccountConfigured(): boolean {
    return !!this.serviceAccountEmail && !!this.serviceAccountKey;
  }

  /* ── writer selection ───────────────────────────────────────────────── */

  /**
   * Decide who writes the checkpoint columns for one connection.
   * `oauthAccountId` is the sheet row's linked account (may be null).
   */
  async resolveWriter(
    oauthAccountId: bigint | null | undefined,
  ): Promise<WriterResolution> {
    let readOnlyAccount = false;

    if (oauthAccountId) {
      const meta = await this.oauth.accountMeta(oauthAccountId);
      if (meta?.canWrite) {
        return {
          writer: {
            mode: 'account',
            actor: meta.email,
            token: () => this.oauth.accessTokenFor(oauthAccountId),
          },
        };
      }
      if (meta) readOnlyAccount = true;
    }

    if (this.serviceAccountConfigured) {
      return {
        writer: {
          mode: 'service',
          actor: this.serviceAccountEmail,
          token: () => this.serviceToken(),
        },
        readOnlyAccount,
        serviceAccountEmail: this.serviceAccountEmail,
      };
    }

    return {
      writer: null,
      readOnlyAccount,
      serviceAccountEmail: this.serviceAccountEmail || undefined,
      reason: readOnlyAccount
        ? 'The linked Google account was connected before write access was ' +
          'required. Reconnect it (the picker offers this), or share the sheet ' +
          'with the platform service account.'
        : 'No Google account can write to this sheet yet. Reconnect the linked ' +
          'account with edit access, or share the sheet with the platform ' +
          'service account.',
    };
  }

  private async serviceToken(): Promise<string> {
    if (!this.serviceAccountConfigured) {
      throw new Error('service account not configured');
    }
    this.jwt ??= new JWT({
      email: this.serviceAccountEmail,
      key: this.serviceAccountKey,
      scopes: [SHEETS_WRITE_SCOPE],
    });
    const { token } = await this.jwt.getAccessToken();
    if (!token) throw new Error('service account returned no access token');
    return token;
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
