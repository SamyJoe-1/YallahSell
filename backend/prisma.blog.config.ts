import "dotenv/config";
import { defineConfig } from "prisma/config";

/** BLOG_DATABASE_URL, else the main server's credentials pointed at yallahsell_blog. */
function blogUrl(): string {
  if (process.env.BLOG_DATABASE_URL) return process.env.BLOG_DATABASE_URL;
  const u = new URL(process.env.DATABASE_URL ?? "mysql://root@127.0.0.1:3306/x");
  u.pathname = "/yallahsell_blog";
  return u.toString();
}

/**
 * Prisma config for the BLOG datasource — a genuinely separate database
 * (`yallahsell_blog`), unlike the catalog config which shares DATABASE_URL.
 * No `migrations.path`: schema changes are reviewed .sql files under
 * prisma/blog/migrations, applied by hand (`npm run blog:migrate`).
 *
 *   npx prisma generate --config prisma.blog.config.ts
 */
export default defineConfig({
  schema: "prisma/blog/schema.prisma",
  datasource: {
    url: blogUrl(),
  },
});
