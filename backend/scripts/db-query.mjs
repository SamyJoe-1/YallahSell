/**
 * Tiny synchronous query helper for the hand-verification scripts.
 *
 * The smoke tests assert against the DATABASE as well as the API, because an
 * API that returns a plausible answer while writing the wrong row is exactly
 * the failure a black-box test cannot see. This shells out to the `mysql`
 * client rather than opening a Prisma connection so the assertions read the
 * database through a DIFFERENT path than the code under test — an independent
 * witness, not the same client agreeing with itself.
 *
 *   node scripts/db-query.mjs "SELECT 1"
 *   import { q } from './db-query.mjs';
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });

/**
 * Where the `mysql` client lives.
 *
 * MYSQL_CLI wins, then the usual Windows install roots, then bare `mysql` from
 * PATH. Hardcoding one path makes this script work on exactly one machine,
 * which for a test helper means it silently stops being run everywhere else.
 */
function mysqlBin() {
  if (process.env.MYSQL_CLI) return process.env.MYSQL_CLI;
  const candidates = [
    'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysql.exe',
    'C:/xampp/mysql/bin/mysql.exe',
    'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe',
  ];
  return candidates.find((c) => existsSync(c)) ?? 'mysql';
}

const url = new URL(process.env.DATABASE_URL ?? '');

/**
 * Run one statement.
 *
 * `table: false` returns raw tab-separated rows with no header — what the smoke
 * assertions parse. `table: true` is the human-readable grid.
 */
export function q(sql, { table = true } = {}) {
  const out = execFileSync(
    mysqlBin(),
    [
      '-h', url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
      '-P', url.port || '3306',
      '-u', decodeURIComponent(url.username),
      `--password=${decodeURIComponent(url.password)}`,
      '-D', decodeURIComponent(url.pathname.replace(/^\//, '')),
      // Without this, the mysql.exe client on Windows writes its result set
      // in the console's active code page rather than UTF-8 — so `·` (U+00B7,
      // used as a separator in half the notification bodies) and `—` come back
      // as `?` or a replacement glyph, not because the DATA is wrong (the
      // column is utf8mb4 and the app writes correct UTF-8 through Prisma's
      // own driver), but because this ONE diagnostic client mis-decodes its
      // own output. Forcing the connection's character set fixes the harness
      // without touching anything the application actually does.
      '--default-character-set=utf8mb4',
      ...(table ? ['--table'] : ['-N', '-B']),
      '-e', sql,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
  // CRLF creeps in from Windows pipe buffering on some invocations; strip it
  // so a row's raw text never carries a trailing \r into a length check or a
  // tab-split field.
  return out.replace(/\r\n/g, '\n');
}

/**
 * CLI mode — but ONLY when this file is what node was asked to run.
 *
 * Without the guard, every script that `import { q }`s this one also executes
 * its own first argument as SQL: `node scripts/order-import-bench.mjs 2000`
 * ran the statement `2000` before main() had started, and
 * `order-intake-smoke.mjs --keep` would have run `--keep`. An import must not
 * have side effects that depend on the IMPORTER's argv.
 */
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.argv[2]) {
  console.log(q(process.argv[2]));
}
