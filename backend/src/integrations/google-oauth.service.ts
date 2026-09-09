/**
 * Google OAuth2 (authorization-code, offline) for the Sheets integration (048).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS IS NOT THE SIGN-IN FLOW
 * ═════════════════════════════════════════════════════════════════════════════
 * `auth/google.service.ts` verifies a Google *ID token* — "this person is who
 * they say they are". This is different: we ask the user to GRANT us read
 * access to their spreadsheets, offline, and we keep the resulting refresh
 * token so a background poller can read the sheet for months without them
 * present. Different scopes, different callback, a stored credential.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THE GRANT IS STORED PER USER, NOT PER CONNECTION
 * ═════════════════════════════════════════════════════════════════════════════
 * The owner's requirement: connect a Google account once, then PICK it from a
 * list when wiring the next sheet. So the refresh token lives on
 * `google_oauth_account (user_id, email)` and a sheet connection points at it
 * via `oauthAccountId`. Re-consenting the same account updates the one row.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE `state` PARAMETER CARRIES THE USER — AND IS SIGNED
 * ═════════════════════════════════════════════════════════════════════════════
 * The callback (`GET /integrations/google/callback`) is UNAUTHENTICATED — it is
 * hit by Google's redirect, which carries no bearer token. It learns who
 * started the flow from `state`, which is `base64url(json).hmac` under
 * `SECRETS_KEY`, 10-minute expiry, single-use nonce. An attacker cannot forge
 * one, and a replayed one is past its expiry or already consumed.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { seal, open } from '../common/crypto/secret-box';
import { AppException } from '../common/errors/app.exception';

/**
 * FULL read+write `spreadsheets` (054), not `.readonly`. The poller now writes
 * three checkpoint columns back into the merchant's tab, so a read-only grant
 * is no longer enough. An account authorized before 054 still holds only
 * `.readonly` — `scopeHasWrite` detects that and the picker prompts a reconnect;
 * until then the poller falls back to the platform service account.
 */
const WRITE_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const SCOPES = ['openid', 'email', WRITE_SCOPE];
const STATE_TTL_MS = 10 * 60 * 1000;

/** Does a stored grant's space-separated scope string include sheet WRITE? */
export function scopeHasWrite(scopes: string | null | undefined): boolean {
  if (!scopes) return false;
  return scopes
    .split(/\s+/)
    .some(
      (s) => s === WRITE_SCOPE || s === 'https://www.googleapis.com/auth/drive',
    );
}

export interface GoogleAccountView {
  id: string;
  email: string;
  lastUsedAt: string | null;
  /** false ⇒ authorized before 054 with `.readonly` only; needs a reconnect
   *  before its own grant can write the checkpoint columns. */
  canWrite: boolean;
}

/** What the writer/verify path needs to know about one stored account. */
export interface GoogleAccountMeta {
  id: bigint;
  email: string;
  scopes: string;
  canWrite: boolean;
}

@Injectable()
export class GoogleOAuthService {
  private static readonly logger = new Logger(GoogleOAuthService.name);
  /** Rows pulled by `readSheetHeaders` — a form helper, not the importer. */
  private static readonly PROBE_ROWS = 50;

  constructor(
    private readonly config: ConfigService,
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  /** Configured only when the client id/secret and a callback URL are all set. */
  get configured(): boolean {
    return (
      !!this.config.get<string>('google.clientId') &&
      !!this.config.get<string>('google.clientSecret') &&
      !!this.config.get<string>('google.sheetsCallbackUrl')
    );
  }

  private client(): OAuth2Client {
    if (!this.configured) {
      throw AppException.validation(
        'Google Sheets integration is not configured on the server.',
      );
    }
    return new OAuth2Client(
      this.config.get<string>('google.clientId'),
      this.config.get<string>('google.clientSecret'),
      this.config.get<string>('google.sheetsCallbackUrl'),
    );
  }

  /* ── Consent URL ─────────────────────────────────────────────────────── */

  /**
   * The URL to send the user to. `prompt: 'consent'` is deliberate — without it
   * Google withholds the refresh token on a re-authorization, and a poller with
   * no refresh token is a connection that dies in an hour.
   */
  authorizeUrl(userId: bigint, returnTo?: string | null): string {
    const state = this.signState(userId, returnTo ?? null);
    return this.client().generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: SCOPES,
      include_granted_scopes: true,
      state,
    });
  }

  /* ── Callback ────────────────────────────────────────────────────────── */

  /**
   * Exchange the code, read the account email from the returned id_token, and
   * upsert the per-user account row. Returns where to send the browser next.
   */
  async handleCallback(
    code: string,
    state: string,
  ): Promise<{ email: string; accountId: string; returnTo: string | null }> {
    const { userId, returnTo } = await this.verifyState(state);

    const client = this.client();
    let tokens;
    try {
      ({ tokens } = await client.getToken(code));
    } catch (e) {
      GoogleOAuthService.logger.warn(
        `token exchange failed: ${e instanceof Error ? e.message : String(e)}`,
      );
      throw AppException.validation('Google rejected the authorization.');
    }

    if (!tokens.refresh_token) {
      // Almost always "the user had already granted this app and Google did not
      // re-issue a refresh token". `prompt:'consent'` above prevents it; if it
      // still happens the fix is for the user to remove the app at
      // myaccount.google.com and reconnect.
      throw AppException.validation(
        'Google did not return a refresh token. Remove this app from your ' +
          'Google account permissions and connect again.',
      );
    }

    const email = this.emailFromIdToken(tokens.id_token) ?? '';
    if (!email) {
      throw AppException.validation(
        'Could not read the Google account email from the grant.',
      );
    }

    // `seal` returns a Node Buffer; Prisma's `Bytes` column wants a plain
    // Uint8Array over an ArrayBuffer. One wrap, no copy of the bytes.
    const sealed = new Uint8Array(seal(tokens.refresh_token));
    const row = await this.db.googleOAuthAccount.upsert({
      where: { userId_email: { userId, email } },
      create: {
        userId,
        email,
        refreshTokenEnc: sealed,
        scopes: tokens.scope ?? SCOPES.join(' '),
      },
      update: {
        refreshTokenEnc: sealed,
        scopes: tokens.scope ?? SCOPES.join(' '),
      },
      select: { id: true },
    });

    return { email, accountId: row.id.toString(), returnTo };
  }

  /* ── Per-user account list (the picker) ─────────────────────────────── */

  async listAccounts(userId: bigint): Promise<GoogleAccountView[]> {
    const rows = await this.db.googleOAuthAccount.findMany({
      where: { userId },
      orderBy: [{ lastUsedAt: 'desc' }, { email: 'asc' }],
      select: { id: true, email: true, lastUsedAt: true, scopes: true },
    });
    return rows.map((r) => ({
      id: r.id.toString(),
      email: r.email,
      lastUsedAt: r.lastUsedAt?.toISOString() ?? null,
      canWrite: scopeHasWrite(r.scopes),
    }));
  }

  /** One stored account's identity + whether its own grant can write. */
  async accountMeta(accountId: bigint): Promise<GoogleAccountMeta | null> {
    const row = await this.db.googleOAuthAccount.findUnique({
      where: { id: accountId },
      select: { id: true, email: true, scopes: true },
    });
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      scopes: row.scopes ?? '',
      canWrite: scopeHasWrite(row.scopes),
    };
  }

  /** Delete a stored account. FK `ON DELETE SET NULL` stops its sheet polls. */
  async disconnect(userId: bigint, accountId: bigint): Promise<boolean> {
    const { count } = await this.db.googleOAuthAccount.deleteMany({
      where: { id: accountId, userId },
    });
    return count > 0;
  }

  /* ── Access token for the poller ────────────────────────────────────── */

  /**
   * A fresh bearer token for one stored account. `google-auth-library` caches
   * and refreshes internally per call; we still touch `last_used_at` so the
   * picker can order by "most recently used".
   */
  async accessTokenFor(accountId: bigint): Promise<string> {
    const row = await this.db.googleOAuthAccount.findUnique({
      where: { id: accountId },
      select: { refreshTokenEnc: true },
    });
    if (!row)
      throw AppException.notFound('That Google account is not connected.');

    const client = this.client();
    client.setCredentials({ refresh_token: open(row.refreshTokenEnc) });

    let token: string | null | undefined;
    try {
      ({ token } = await client.getAccessToken());
    } catch (e) {
      throw AppException.validation(
        `Google refused to refresh the token: ${
          e instanceof Error ? e.message : String(e)
        }`,
      );
    }
    if (!token) {
      throw AppException.validation('Google returned no access token.');
    }

    await this.db.googleOAuthAccount
      .update({ where: { id: accountId }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
    return token;
  }

  /* ── Reading a sheet for the wizard (test + column auto-fill) ───────── */

  /**
   * Open a spreadsheet tab with a stored account and report back its header row
   * and how many data rows it holds. This is the SYNCHRONOUS half of "does my
   * sheet work?" — it proves the account still has read access, the link is a
   * real spreadsheet, and the tab name resolves, and it hands the wizard the
   * real column names so the mapping can be pre-filled instead of typed.
   *
   * Bounded on purpose (`A1:Z<PROBE_ROWS>`): this is a form helper, not the
   * importer. The poller reads the whole tab; this only needs the shape.
   *
   * Throws `AppException.validation` with a merchant-readable message on every
   * failure path — a raw Google error body names our egress IP and means
   * nothing to the person reading it.
   */
  async readSheetHeaders(
    accountId: bigint,
    spreadsheetId: string,
    sheetName: string | null,
  ): Promise<{ headers: string[]; dataRows: number }> {
    const id = this.extractSpreadsheetId(spreadsheetId);
    if (!id) {
      throw AppException.validation(
        'That does not look like a Google Sheets link. Paste the full URL from your browser.',
      );
    }

    const token = await this.accessTokenFor(accountId);
    const range = sheetName
      ? `${encodeURIComponent(sheetName)}!A1:Z${GoogleOAuthService.PROBE_ROWS}`
      : `A1:Z${GoogleOAuthService.PROBE_ROWS}`;
    const url =
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}` +
      `/values/${range}?majorDimension=ROWS`;

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw AppException.validation(
        'Could not reach Google Sheets. Try again in a moment.',
      );
    }

    if (res.status === 403) {
      throw AppException.validation(
        'This Google account cannot open that spreadsheet. Share it with the ' +
          'account (at least Viewer), or pick the account that owns it.',
      );
    }
    if (res.status === 404) {
      throw AppException.validation(
        'No spreadsheet found at that link. Check the URL.',
      );
    }
    if (res.status === 400) {
      throw AppException.validation(
        sheetName
          ? `The tab "${sheetName}" was not found in that spreadsheet. Check the tab name (it is case-sensitive).`
          : 'Google rejected the sheet range. Check the link.',
      );
    }
    if (!res.ok) {
      throw AppException.validation(
        `Google Sheets replied ${res.status}. Try again shortly.`,
      );
    }

    const data = (await res.json().catch(() => null)) as {
      values?: unknown[][];
    } | null;
    const values = Array.isArray(data?.values) ? data.values : [];
    const cell = (v: unknown): string =>
      v == null || typeof v === 'object' ? '' : String(v).trim();

    const headers = (values[0] ?? []).map(cell);
    if (headers.every((h) => h === '')) {
      throw AppException.validation(
        'Row 1 of that tab is empty — it needs a header row naming each column.',
      );
    }
    // Non-blank rows after the header, within the probe window.
    const dataRows = values
      .slice(1)
      .filter((r) => (r ?? []).some((c) => cell(c) !== '')).length;

    return { headers, dataRows };
  }

  /**
   * Accept either a bare id or a full `.../spreadsheets/d/<id>/edit#...` URL —
   * merchants paste whichever their browser gave them. Mirrors the extraction
   * the poller relies on (`spreadsheetId` is stored as whatever was saved).
   */
  extractSpreadsheetId(raw: string): string | null {
    const s = (raw ?? '').trim();
    if (!s) return null;
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (m) return m[1];
    // A bare id: Google's are 40+ chars of the id alphabet and nothing else.
    if (/^[a-zA-Z0-9-_]{20,}$/.test(s)) return s;
    return null;
  }

  /* ── state signing ─────────────────────────────────────────────────── */

  private stateKey(): Buffer {
    const raw = process.env.SECRETS_KEY ?? '';
    const key = Buffer.from(raw, 'base64');
    if (key.length < 32) {
      throw AppException.validation('Server signing key is not configured.');
    }
    return key;
  }

  private signState(userId: bigint, returnTo: string | null): string {
    const body = Buffer.from(
      JSON.stringify({
        u: userId.toString(),
        r: returnTo,
        n: randomBytes(9).toString('base64url'),
        x: Date.now() + STATE_TTL_MS,
      }),
    ).toString('base64url');
    const mac = createHmac('sha256', this.stateKey())
      .update(body)
      .digest('base64url');
    return `${body}.${mac}`;
  }

  private async verifyState(
    state: string,
  ): Promise<{ userId: bigint; returnTo: string | null }> {
    const [body, mac] = (state ?? '').split('.');
    if (!body || !mac) throw AppException.validation('Malformed OAuth state.');

    const expected = createHmac('sha256', this.stateKey())
      .update(body)
      .digest('base64url');
    const a = Buffer.from(mac);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw AppException.validation('OAuth state failed verification.');
    }

    let parsed: { u: string; r: string | null; n: string; x: number };
    try {
      parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      throw AppException.validation('Unreadable OAuth state.');
    }
    if (!parsed.x || parsed.x < Date.now()) {
      throw AppException.validation('This authorization link has expired.');
    }

    // Single use — a replayed callback is refused even inside the 10-minute
    // window. Redis SET NX; if Redis is down we accept (the HMAC + expiry are
    // still doing the real work).
    try {
      const first = await this.cache.setNx(
        `goauth:state:${parsed.n}`,
        '1',
        900,
      );
      if (!first) throw AppException.validation('This link was already used.');
    } catch (e) {
      if (e instanceof AppException) throw e;
    }

    return { userId: BigInt(parsed.u), returnTo: parsed.r ?? null };
  }

  private emailFromIdToken(idToken: string | null | undefined): string | null {
    if (!idToken) return null;
    try {
      const [, payload] = idToken.split('.');
      const json = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { email?: string };
      return json.email ?? null;
    } catch {
      return null;
    }
  }
}
