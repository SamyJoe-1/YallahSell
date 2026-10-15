/**
 * Blog migration runner — prisma/blog/migrations/*.sql against yallahsell_blog.
 *
 * Same contract as catalog-migrate.mjs: filename order, a checksum per applied
 * file (editing an applied migration is an error, not a silent skip), status
 * comes from the database rather than from memory. No `--baseline`: this track
 * starts empty, so there is nothing to pretend has run (see the 2026-08-24
 * outage notes for what fake baselines cost).
 *
 *   node scripts/blog-migrate.mjs            apply pending
 *   node scripts/blog-migrate.mjs --status   list without applying
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mariadb from 'mariadb';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'prisma', 'blog', 'migrations');
dotenv.config({ path: path.join(ROOT, '.env') });

function blogUrl() {
  if (process.env.BLOG_DATABASE_URL) return new URL(process.env.BLOG_DATABASE_URL);
  const u = new URL(process.env.DATABASE_URL);
  u.pathname = '/yallahsell_blog';
  return u;
}

const url = blogUrl();
const dbName = decodeURIComponent(url.pathname.replace(/^\//, ''));
const conn = await mariadb.createConnection({
  host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  allowPublicKeyRetrieval: true,
  multipleStatements: true,
});

try {
  // Create the database only if it is missing. A production MySQL user often has
  // grants on an EXISTING yallahsell_blog but not the global CREATE privilege —
  // and `CREATE DATABASE IF NOT EXISTS` errors on privilege before it checks
  // existence. So: try USE first; only create when that fails, and explain how
  // to create it by hand if the user may not.
  try {
    await conn.query(`USE \`${dbName}\``);
  } catch {
    try {
      await conn.query(`CREATE DATABASE \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      await conn.query(`USE \`${dbName}\``);
    } catch (e) {
      console.error(
        `Cannot create database ${dbName}: ${e.message}
` +
          `Create it once as a privileged user, then re-run:
` +
          `  CREATE DATABASE ${dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
` +
          `  GRANT ALL ON ${dbName}.* TO '<app user>'@'%';`,
      );
      process.exit(1);
    }
  }
  await conn.query(`CREATE TABLE IF NOT EXISTS _blog_migrations (
    name VARCHAR(190) NOT NULL PRIMARY KEY,
    checksum CHAR(64) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)`);

  const applied = new Map(
    (await conn.query('SELECT name, checksum FROM _blog_migrations')).map((r) => [r.name, r.checksum]),
  );
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  const statusOnly = process.argv.includes('--status');

  for (const f of files) {
    // The file's own CREATE DATABASE/USE lines target the default name; when a
    // custom BLOG_DATABASE_URL names another database, rewrite them to it.
    const sql = (await readFile(path.join(DIR, f), 'utf8')).replaceAll('yallahsell_blog', dbName);
    const sum = createHash('sha256').update(sql).digest('hex');
    const prev = applied.get(f);
    if (prev) {
      if (prev !== sum) throw new Error(`${f} was edited after it was applied (checksum mismatch)`);
      console.log(`[applied] ${f}`);
      continue;
    }
    if (statusOnly) {
      console.log(`[pending] ${f}`);
      continue;
    }
    // The runner already created/selected the database; the file's own
    // CREATE DATABASE / USE lines would re-require the global privilege.
    await conn.query(sql.replace(/^\s*(CREATE DATABASE|USE)\b[^;]*;\s*$/gim, ''));
    await conn.query('INSERT INTO _blog_migrations (name, checksum) VALUES (?, ?)', [f, sum]);
    console.log(`[ran]     ${f}`);
  }
} finally {
  await conn.end();
}
