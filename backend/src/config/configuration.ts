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
  databaseUrl: string;
  /** Catalog datasource (e_global_sourcing). Same MySQL instance, separate
   *  pool — see CatalogPrismaService for why the pools stay isolated. */
  catalogDatabaseUrl: string;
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
   *   2           — single step: the account form is the whole registration. No
   *                 OTP is issued, no email is sent, the account is created
   *                 `active` and the caller is logged in immediately.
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
  google: { clientId: string; clientSecret: string; callbackUrl: string };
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

/**
 * Derive the catalog connection from the main one.
 *
 * The catalog tables used to live in a second schema (`e_global_trading`),
 * shared with the two e-global projects. They were cloned into the main
 * database so this app depends on exactly ONE database — a change in the
 * e-global schema can no longer break this site. The default is therefore the
 * main database itself; `CATALOG_DATABASE_NAME` remains as an escape hatch for
 * an environment that still wants the catalog in a schema of its own.
 *
 * The two Prisma clients stay separate on purpose — see CatalogPrismaService.
 * Same database, still two pools, so catalog/crawler traffic cannot starve
 * login of connections.
 */
function deriveCatalogUrl(main: string | undefined): string {
  if (!main) return '';
  const override = process.env.CATALOG_DATABASE_NAME;
  if (!override) return main;
  try {
    const u = new URL(main);
    u.pathname = `/${override}`;
    return u.toString();
  } catch {
    return '';
  }
}

export default (): AppConfig => ({
  port: parseInt(process.env.PORT ?? '4000', 10),
  nodeEnv: process.env.NODE_ENV ?? 'development',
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
  // Falls back to the main connection credentials pointed at the catalog
  // schema. Without this fallback a missing CATALOG_DATABASE_URL threw at
  // boot and took the WHOLE API down — auth included — because one optional
  // read-only subsystem could not resolve its config. A public catalog going
  // dark must never be able to stop people logging in.
  catalogDatabaseUrl:
    process.env.CATALOG_DATABASE_URL ??
    deriveCatalogUrl(process.env.DATABASE_URL),
  jwt: {
    accessSecret:
      process.env.JWT_ACCESS_SECRET ?? 'dev_access_secret_change_me',
    refreshSecret:
      process.env.JWT_REFRESH_SECRET ?? 'dev_refresh_secret_change_me',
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
    from: process.env.SMTP_FROM ?? 'YallaSell <no-reply@clickshare.store>',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID ?? '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
    callbackUrl: process.env.GOOGLE_CALLBACK_URL ?? '',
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
});
