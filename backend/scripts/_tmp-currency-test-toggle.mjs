// Temporary, reversible toggle for testing the currency-glyph fix LOCALLY.
// Writes here are only meaningful in dev — CatalogPrismaService's own comments
// note that CATALOG_DATABASE_URL is meant to be SELECT-only in production, so
// this script deliberately does not touch production and must not be pointed
// at it. Delete this file once the SAR glyph fix is verified and merged.
//
// Usage: node scripts/_tmp-currency-test-toggle.mjs <set|restore>
//
// After updating MySQL, bumps `ver:catalog` in Redis — the exact mechanism
// CatalogService.NS invalidation uses (src/catalog/catalog.service.ts:182) —
// so every `catalog:v{N}:*` key orphans immediately instead of serving the
// stale currency symbol for its TTL.
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/prisma/catalog/generated/index.js";
import Redis from "ioredis";

const mode = process.argv[2];
if (mode !== "set" && mode !== "restore") {
  console.error("usage: node scripts/_tmp-currency-test-toggle.mjs <set|restore>");
  process.exit(1);
}

const raw = process.env.CATALOG_DATABASE_URL;
if (!raw) {
  console.error("CATALOG_DATABASE_URL is not set in the environment.");
  process.exit(1);
}
const dbUrl = new URL(raw);
const dbHost = dbUrl.hostname === "localhost" ? "127.0.0.1" : dbUrl.hostname;

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: dbHost,
    port: dbUrl.port ? Number(dbUrl.port) : 3306,
    user: decodeURIComponent(dbUrl.username),
    password: decodeURIComponent(dbUrl.password),
    database: decodeURIComponent(dbUrl.pathname.replace(/^\//, "")),
    connectionLimit: 2,
  }),
});

async function bumpCatalogVersion() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.log("REDIS_URL not set — nothing cached, skipping version bump.");
    return;
  }
  const parsed = new URL(redisUrl);
  const redisHost = parsed.hostname === "localhost" ? "127.0.0.1" : parsed.hostname;
  if (redisHost !== "127.0.0.1" && redisHost !== "::1") {
    // This script only ever runs against local dev; refuse anything else so a
    // misconfigured env can't make it touch a shared/staging Redis.
    console.error(`Refusing to bump cache on non-local Redis host: ${redisHost}`);
    process.exitCode = 1;
    return;
  }
  const redis = new Redis(redisUrl, { lazyConnect: true, connectTimeout: 3000 });
  try {
    await redis.connect();
    const v = await redis.incr("ver:catalog");
    console.log(`Redis: bumped ver:catalog -> ${v} (old catalog:v* keys now orphaned)`);
  } catch (e) {
    console.log(`Redis: not reachable (${e.message}) — dev is likely reading straight from MySQL, which already has the new value.`);
  } finally {
    redis.disconnect();
  }
}

async function main() {
  const before = await prisma.country.findUnique({
    where: { code: "SA" },
    select: { code: true, currencyCode: true, currencySymbol: true },
  });
  console.log("before:", before);

  // ﷼ (U+FDFC) — already covered by our currencyArabic webfont, used to prove
  // the whole pipeline end to end before the real SAR font (U+20C1) exists.
  // ⃁ (U+20C1) — the real production value, confirmed from the SQL backup.
  const value = mode === "set" ? "﷼" : "⃁";
  await prisma.country.update({
    where: { code: "SA" },
    data: { currencySymbol: value },
  });

  const after = await prisma.country.findUnique({
    where: { code: "SA" },
    select: { code: true, currencyCode: true, currencySymbol: true },
  });
  console.log("after: ", after);

  await bumpCatalogVersion();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
