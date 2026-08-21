import "dotenv/config";
import { defineConfig, env } from "prisma/config";

/**
 * Prisma config for the CATALOG datasource.
 *
 * Kept separate from prisma.config.ts because a Prisma config file binds one
 * schema to one datasource url, and this backend drives two clients against
 * ONE database. Both configs therefore read the same DATABASE_URL; the split
 * is about pool isolation and migration tracks, never about two databases.
 *
 * Deliberately declares no `migrations.path`: these tables hold live data and
 * are never managed by `prisma migrate`. Schema changes are reviewed, additive
 * .sql files under prisma/catalog/migrations, applied by hand, then reflected
 * into the schema with `db pull`.
 *
 * Usage:
 *   npx prisma generate --config prisma.catalog.config.ts
 *   npx prisma db pull  --config prisma.catalog.config.ts
 */
export default defineConfig({
  schema: "prisma/catalog/schema.prisma",
  datasource: {
    url: env("DATABASE_URL"),
  },
});
