import { readFileSync } from 'node:fs';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  /**
   * Every browser origin allowed to call this API.
   *
   * This is a LIST, not a string, because the product is two deployments:
   * project 1 on the apex domain and the products catalog on its own
   * subdomain. A single-origin value silently broke the second one — the
   * catalog's SSR calls kept working (server-to-server, no CORS), so the
   * homepage looked fine while every browser-side call (listing filters,
   * search suggestions, the locale-switch refetch) was blocked and swallowed
   * by its own error handler. The failure mode is a feature that renders
   * perfectly and does nothing.
   */
  frontendOrigins: string[];
  /**
   * This API's OWN public origin — `https://api.example.com`, no trailing path.
   * It is what a webhook URL and any other absolute self-link are built from,
   * so getting it wrong means every integration is handed a `localhost` URL.
   *
   * Resolution order: `PUBLIC_API_URL`, then the origin of
   * `GOOGLE_SHEETS_CALLBACK_URL` / `GOOGLE_CALLBACK_URL` (a correctly set OAuth
   * callback already names this host), then `http://localhost:<port>`.
   */
  publicApiUrl: string;
  /** The ONE database. Auth and catalog tables both live here — there is no
   *  second datasource. See CatalogPrismaService for why two POOLS remain. */
  databaseUrl: string;
  /** Prepared statements each DB connection keeps open (`DB_PREPARE_CACHE`).
   *  0 / unset = the Prisma adapter's own default: prepare and close every
   *  statement. Behind the WSL relay (Windows dev) each close stalls the next
   *  statement ~40 ms, enough to hit the 5 s transaction limit; use 256 there.
   *  MySQL caps the total (`max_prepared_stmt_count`, default 16382) and one
   *  backend holds up to 42 connections x this number. */
  dbPrepareCache: number;
  jwt: {
    accessSecret: string;
    refreshSecret: string;
    accessTtl: string;
    refreshTtl: string;
  };
  otp: { ttlSeconds: number; length: number };
  /**
   * Sign-up flow shape.
   *
   *   1 (default) — the full wizard: account → business info → KYC → email OTP.
   *                 The account stays `draft` until the emailed code is verified.
   *   2           — single step: the account form is the whole registration. The
   *                 account is created `active` and the caller is logged in
   *                 immediately; a verification code is emailed (never awaited)
   *                 and can be confirmed later from /account.
   *
   * Mode 2 means the email address is NEVER proved to belong to the signer, so
   * `emailVerifiedAt` stays null (the DB must not claim a verification that did
   * not happen) and `twoFactorEmail` is created off — otherwise the very next
   * login would demand the OTP this mode exists to avoid.
   */
  registrationMode: 1 | 2;
  redisUrl: string;
  kafkaBrokers: string;
  smtp: {
    host: string;
    port: number;
    user: string;
    password: string;
    from: string;
  };
  google: {
    clientId: string;
    clientSecret: string;
    /** Sign-in callback (Google Identity). */
    callbackUrl: string;
    /**
     * OAuth2 authorization-code callback for the Google Sheets integration
     * (047). MUST be a distinct, registered redirect URI — it carries the
     * offline `spreadsheets` (read+write) grant, not a sign-in ID token.
     * Defaults to the API origin + `/integrations/google/callback`.
     */
    sheetsCallbackUrl: string;
    /**
     * The platform's OWN Google service account (054) — the fallback WRITER for
     * the checkpoint columns when a merchant's linked account is read-only (an
     * old `spreadsheets.readonly` grant) or simply not shared with edit rights.
     * The merchant shares the sheet with `serviceAccountEmail` as an Editor and
     * the Test screen confirms it. Empty ⇒ only merchant grants can write, and
     * a read-only grant fails the write check with that instruction.
     *
     * Source, in order: `GOOGLE_SERVICE_ACCOUNT_FILE` (a path to the JSON key
     * Google hands you), then `GOOGLE_SERVICE_ACCOUNT_JSON` (that same JSON
     * inline, raw or base64). Parsed once at boot; the private key never leaves
     * this process.
     */
    serviceAccountEmail: string;
    serviceAccountKey: string;
  };
  /**
   * Next.js cache revalidation hook (products storefront). Flushing Redis
   * alone does NOT make a manual SQL edit visible — the storefront keeps
   * serving its own ISR copy until its revalidate window elapses. The cache
   * admin calls this endpoint AFTER Redis is flushed and re-warmed, so the
   * regeneration it triggers reads a warm key instead of falling to MySQL.
   * Unset ⇒ the Next tier is skipped and the flush result says so.
   */
  nextRevalidate: { url: string; secret: string };
  /**
   * Legacy V1 link — hands a fresh login/register off to the old Laravel
   * dashboard via a one-time token instead of duplicating auth there. See
   * docs/LEGACY_V1_BRIDGE.md. `enabled: false` makes AuthPayload.legacyLoginUrl
   * null everywhere, so the frontend falls back to the new dashboard untouched.
   */
  legacyLink: {
    enabled: boolean;
    secret: string;
    laravelUrl: string;
    ttlSeconds: number;
  };
}

/** `https://host:port` of a URL, or undefined if it is missing / unparseable. */
function originOf(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    return new URL(raw).origin;
  } catch {
    return undefined;
  }
}

/**
 * The platform Google service account (054), resolved once at boot from either
 * `GOOGLE_SERVICE_ACCOUNT_FILE` (a path) or `GOOGLE_SERVICE_ACCOUNT_JSON` (the
 * key JSON inline, raw or base64). Returns `{ email: '', key: '' }` when
 * neither is set or the value cannot be parsed — the writer treats that as "no
 * service account configured" and the Test screen says so. A parse failure is
 * logged, never thrown: a bad service-account var must not stop the API booting.
 */
function loadServiceAccount(): { email: string; key: string } {
  const blank = { email: '', key: '' };
  const file = process.env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim();
  const inline = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!file && !inline) return blank;
  try {
    let text: string;
    if (file) {
      // Synchronous read at boot only — the file is a few KB and the app has
      // nothing to do until config is built.
      text = readFileSync(file, 'utf8');
    } else {
      const raw = inline as string;
      text = raw.startsWith('{')
        ? raw
        : Buffer.from(raw, 'base64').toString('utf8');
    }
    const parsed = JSON.parse(text) as {
      client_email?: string;
      private_key?: string;
    };
    const email = (parsed.client_email ?? '').trim();
    // Google writes the PEM with literal `\n`; JSON.parse already un-escapes a
    // real file, but an inline value pasted through a shell may still carry
    // them — normalise both.
    const key = (parsed.private_key ?? '').replace(/\\n/g, '\n').trim();
    if (!email || !key) return blank;
    return { email, key };
  } catch (e) {
    console.warn(
      `[config] GOOGLE_SERVICE_ACCOUNT could not be loaded: ${
        e instanceof Error ? e.message : String(e)
      } — sheet write-back will fall back to merchant grants only.`,
    );
    return blank;
  }
}

/**
 * Dev-only JWT secret fallbacks. Convenient locally, catastrophic in
 * production: a process booted with `NODE_ENV=production` and no secret would
 * sign every token under a value that is in this repo's git history — anyone
 * could forge an access token for any user. So in production a missing OR
 * still-default secret is a hard boot failure, exactly like SECRETS_KEY. Compose
 * already enforces the vars with `:?required`; this closes the same hole for a
 * bare `node dist/main.js` that skips compose.
 */
const DEV_ACCESS_SECRET = 'dev_access_secret_change_me';
const DEV_REFRESH_SECRET = 'dev_refresh_secret_change_me';

function resolveJwtSecret(
  envVar: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET',
  devFallback: string,
  isProd: boolean,
): string {
  const raw = process.env[envVar];
  if (isProd) {
    if (!raw || raw === devFallback) {
      throw new Error(
        `${envVar} must be set to a strong, unique value in production ` +
          `(the dev default is public). Generate one with: openssl rand -base64 48`,
      );
    }
    return raw;
  }
  return raw ?? devFallback;
}

export default (): AppConfig => {
  const port = parseInt(process.env.PORT ?? '4000', 10);
  const isProd = (process.env.NODE_ENV ?? 'development') === 'production';
  const publicApiUrl = (
    process.env.PUBLIC_API_URL ??
    originOf(process.env.GOOGLE_SHEETS_CALLBACK_URL) ??
    originOf(process.env.GOOGLE_CALLBACK_URL) ??
    `http://localhost:${port}`
  ).replace(/\/+$/, '');

  return {
    port,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    publicApiUrl,
    // Two properties, two variables. PRODUCTS_ORIGIN is deliberately separate
    // from FRONTEND_ORIGIN rather than folded into it: an existing deployment
    // already has FRONTEND_ORIGIN set to project 1 alone, and if the catalog's
    // origin lived in that same variable, every such environment would ship with
    // the catalog's browser calls silently CORS-blocked until someone remembered
    // to edit it. Both accept a comma-separated list.
    frontendOrigins: [
      ...(process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000').split(','),
      ...(process.env.PRODUCTS_ORIGIN ?? 'http://localhost:3001').split(','),
    ]
      .map((o) => o.trim())
      .filter(Boolean)
      .filter((o, i, all) => all.indexOf(o) === i),
    databaseUrl: process.env.DATABASE_URL ?? '',
    dbPrepareCache: parseInt(process.env.DB_PREPARE_CACHE ?? '', 10) || 0,
    jwt: {
      accessSecret: resolveJwtSecret(
        'JWT_ACCESS_SECRET',
        DEV_ACCESS_SECRET,
        isProd,
      ),
      refreshSecret: resolveJwtSecret(
        'JWT_REFRESH_SECRET',
        DEV_REFRESH_SECRET,
        isProd,
      ),
      accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
      refreshTtl: process.env.JWT_REFRESH_TTL ?? '30d',
    },
    otp: {
      ttlSeconds: parseInt(process.env.OTP_TTL_SECONDS ?? '300', 10),
      length: parseInt(process.env.OTP_LENGTH ?? '6', 10),
    },
    // Anything other than an explicit "2" keeps the verified flow — a typo or an
    // empty value must never silently disable email verification.
    registrationMode: process.env.REGISTRATION_MODE?.trim() === '2' ? 2 : 1,
    redisUrl: process.env.REDIS_URL ?? '',
    kafkaBrokers: process.env.KAFKA_BROKERS ?? '',
    smtp: {
      host: process.env.SMTP_HOST ?? '',
      port: parseInt(process.env.SMTP_PORT ?? '465', 10),
      user: process.env.SMTP_USER ?? '',
      password: process.env.SMTP_PASSWORD ?? '',
      // No SMTP_FROM ⇒ send as the authenticated mailbox (SMTP_USER). That is the
      // one address guaranteed to pass SPF/DKIM for this account; a hardcoded
      // vanity domain here just lands mail in spam. Placeholder only when nothing
      // is configured at all (dev log mode).
      from:
        process.env.SMTP_FROM ??
        (process.env.SMTP_USER
          ? `YallahSell <${process.env.SMTP_USER}>`
          : 'YallahSell <no-reply@yallahsell.com>'),
    },
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      callbackUrl: process.env.GOOGLE_CALLBACK_URL ?? '',
      sheetsCallbackUrl:
        process.env.GOOGLE_SHEETS_CALLBACK_URL ??
        `http://localhost:${parseInt(process.env.PORT ?? '4000', 10)}/integrations/google/callback`,
      ...(() => {
        const sa = loadServiceAccount();
        return {
          serviceAccountEmail: sa.email,
          serviceAccountKey: sa.key,
        };
      })(),
    },
    nextRevalidate: {
      url: process.env.NEXT_REVALIDATE_URL ?? '',
      secret: process.env.NEXT_REVALIDATE_SECRET ?? '',
    },
    legacyLink: {
      enabled: process.env.LEGACY_V1_ENABLED === 'true',
      secret: process.env.LEGACY_LINK_SECRET ?? '',
      laravelUrl: process.env.LEGACY_LARAVEL_URL ?? 'http://127.0.0.1:8000',
      ttlSeconds: parseInt(process.env.LEGACY_LINK_TTL_SECONDS ?? '30', 10),
    },
  };
};
