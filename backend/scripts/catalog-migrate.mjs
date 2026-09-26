/**
 * Catalog migration runner.
 *
 * The auth database has `prisma migrate`; the catalog database has hand-written
 * SQL (prisma/catalog/migrations/*.sql) because it was introspected from an
 * existing schema and its migrations do things Prisma's DDL cannot express —
 * composite FKs, CHECK constraints, FULLTEXT indexes. Until now those files
 * were applied by hand, which means "has 007 run on this machine?" was answered
 * by remembering. This applies them in filename order and records what ran, so
 * the answer comes from the database instead.
 *
 * Tracking table mirrors Prisma's: a checksum per file, so editing a migration
 * that has already run is caught rather than silently ignored.
 *
 *   node scripts/catalog-migrate.mjs                    apply pending
 *   node scripts/catalog-migrate.mjs --status           list without applying
 *   node scripts/catalog-migrate.mjs --baseline 007     record ≤007 as applied
 *
 * `--baseline` exists because this runner arrives AFTER 001–007 were already
 * applied by hand to a live database holding 1089 products. Re-running them is
 * not an option — 002 repairs a table, 003 restores data, 004 seeds content —
 * so on an existing machine they must be recorded as done WITHOUT executing.
 * It writes tracking rows only and touches no schema.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mariadb from 'mariadb';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'prisma', 'catalog', 'migrations');

// `dotenv/config`'s bare import reads `.env` from `process.cwd()`, which is
// only `backend/` if you happened to `cd` there first. On a box where this is
// run from a repo root, a deploy script's own cwd, or under a process
// manager, that silently finds nothing — `DATABASE_URL` stays undefined and
// `new URL('')` throws a cryptic "Invalid URL" with no hint why. Pointing
// dotenv at THIS file's own directory makes the lookup independent of
// whatever directory the command happened to be run from.
dotenv.config({ path: path.join(ROOT, '.env') });

function connOpts() {
  // DATABASE_URL, and nothing else. This script used to prefer a
  // CATALOG_DATABASE_URL and otherwise swap in a hardcoded `e_global_trading`
  // database name — which is precisely how the catalog schema drifted: five
  // migrations landed on the old shared database while the real one stayed at
  // 010. Reading the single app datasource makes "migrated" and "what the app
  // queries" the same thing by construction.
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    console.error(
      'DATABASE_URL is not set.\n' +
        `Looked for it in the environment and in ${path.join(ROOT, '.env')}.\n` +
        'If this machine injects it another way (PM2 ecosystem file, systemd ' +
        'EnvironmentFile, Docker env, a secrets manager), export the same value ' +
        'into this shell first, or add a backend/.env with DATABASE_URL set — the ' +
        'app can keep getting its env however it already does; this script just ' +
        'needs its own way to read it when run by hand.',
    );
    process.exit(1);
  }
  const url = new URL(raw);
  return {
    host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
    // Each .sql file is many statements. They are applied as one script per
    // file rather than split on ';' in JS — splitting naively breaks on a
    // semicolon inside a string literal or a comment, which is exactly the kind
    // of bug that corrupts a migration halfway through.
    multipleStatements: true,
    // MySQL 8 caching_sha2_password over a non-TLS link needs the server RSA key.
    allowPublicKeyRetrieval: true,
  };
}

/**
 * Strip comments and blank lines before hashing.
 *
 * Otherwise fixing a typo in a comment reads as "this migration changed since
 * it ran" and blocks the runner over a change that cannot affect the database.
 */
function checksum(sql) {
  const meaningful = sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('--'))
    .join('\n');
  return createHash('sha256').update(meaningful).digest('hex');
}

const statusOnly = process.argv.includes('--status');
const baselineIdx = process.argv.indexOf('--baseline');
/** Numeric prefix (e.g. "007") at or below which files are recorded, not run. */
const baselineUpTo = baselineIdx === -1 ? null : process.argv[baselineIdx + 1];
if (baselineIdx !== -1 && !/^\d+$/.test(baselineUpTo ?? '')) {
  console.error('--baseline needs a numeric prefix, e.g. --baseline 007');
  process.exit(1);
}

const conn = await mariadb.createConnection(connOpts());

await conn.query(`
  CREATE TABLE IF NOT EXISTS _catalog_migrations (
    name        VARCHAR(191) NOT NULL,
    checksum    CHAR(64)     NOT NULL,
    applied_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    duration_ms INT UNSIGNED NULL,
    PRIMARY KEY (name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
`);

const applied = new Map(
  (await conn.query('SELECT name, checksum FROM _catalog_migrations')).map((r) => [
    r.name,
    r.checksum,
  ]),
);

const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
let ran = 0;

for (const file of files) {
  const sql = await readFile(path.join(DIR, file), 'utf8');
  const sum = checksum(sql);
  const prev = applied.get(file);

  if (prev) {
    // Applied already. Report drift loudly — a changed checksum means the file
    // no longer describes what is actually in the database.
    const mark = prev === sum ? 'ok' : 'MODIFIED SINCE APPLIED';
    console.log(`  [applied] ${file}  ${mark}`);
    if (prev !== sum) process.exitCode = 1;
    continue;
  }

  // Baseline: this file predates the runner and is already in the database.
  // Record the checksum so it is never executed, and so a later edit to it is
  // still caught by the drift check above.
  if (baselineUpTo !== null && (file.match(/^(\d+)/)?.[1] ?? '999') <= baselineUpTo) {
    await conn.query(
      'INSERT INTO _catalog_migrations (name, checksum, duration_ms) VALUES (?, ?, 0)',
      [file, sum],
    );
    console.log(`  [baseline] ${file}  recorded, not executed`);
    continue;
  }

  if (statusOnly) {
    console.log(`  [pending] ${file}`);
    continue;
  }

  console.log(`  [running] ${file} …`);
  const t0 = Date.now();
  try {
    await conn.query(sql);
  } catch (e) {
    // No transaction wrapper: MySQL/MariaDB DDL is auto-committing, so a
    // rollback here would be a comforting lie. Fail loudly at the exact file
    // instead, and rely on every statement being idempotent (IF NOT EXISTS) so
    // that re-running after a fix resumes cleanly.
    console.error(`\n  FAILED in ${file}\n  ${e.message}\n`);
    await conn.end();
    process.exit(1);
  }
  const ms = Date.now() - t0;
  await conn.query(
    'INSERT INTO _catalog_migrations (name, checksum, duration_ms) VALUES (?, ?, ?)',
    [file, sum, ms],
  );
  console.log(`  [done]    ${file} (${ms}ms)`);
  ran++;
}

console.log(
  statusOnly ? '\nStatus only — nothing applied.' : `\n${ran} migration(s) applied.`,
);
await conn.end();
