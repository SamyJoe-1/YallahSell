/**
 * Wallet journal integrity check (078). Read-only.
 *
 *   node scripts/wallet-journal-check.mjs
 *
 * Proves the three things a statement relies on:
 *   1. every wallet with a balance has journal rows;
 *   2. each wallet's LAST journal row ends at its live balance
 *      (wallet_rollup.withdrawn_base) — nothing moved the balance unjournaled;
 *   3. the chain is unbroken: every row's balance_after = previous row's
 *      balance_after + its own delta (in (created_at, id) order).
 * Exits 1 on any failure, printing the offending wallets.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mariadb from 'mariadb';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

// Same connection rule as scripts/catalog-migrate.mjs: DATABASE_URL only.
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set (environment or backend/.env).');
  process.exit(1);
}
const url = new URL(process.env.DATABASE_URL);
const conn = await mariadb.createConnection({
  host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  allowPublicKeyRetrieval: true,
  bigIntAsNumber: true,
  decimalAsNumber: false,
});

let failures = 0;
const fail = (label, rows) => {
  failures += 1;
  console.log(`  FAIL  ${label}`);
  for (const r of rows.slice(0, 10)) console.log('        ', JSON.stringify(r));
};

try {
  const missing = await conn.query(`
    SELECT r.user_id, r.withdrawn_base FROM wallet_rollup r
     WHERE NOT EXISTS (SELECT 1 FROM wallet_journal j WHERE j.user_id = r.user_id)`);
  if (missing.length) fail('wallets with no journal rows', missing);
  else console.log('  ok    every wallet has journal rows');

  // Last row per wallet (by created_at, id) vs the live balance.
  const drift = await conn.query(`
    SELECT r.user_id, r.withdrawn_base AS live, j.balance_after_base AS journal
      FROM wallet_rollup r
      JOIN wallet_journal j ON j.id = (
        SELECT j2.id FROM wallet_journal j2 WHERE j2.user_id = r.user_id
         ORDER BY j2.created_at DESC, j2.id DESC LIMIT 1)
     WHERE ABS(r.withdrawn_base - j.balance_after_base) >= 0.005`);
  if (drift.length) fail('journal does not end at the live balance', drift);
  else console.log('  ok    every wallet\'s journal ends at its live balance');

  const broken = await conn.query(`
    SELECT user_id, id, delta_base, balance_after_base, prev_after FROM (
      SELECT user_id, id, delta_base, balance_after_base, event,
             LAG(balance_after_base) OVER (PARTITION BY user_id ORDER BY created_at, id) AS prev_after
        FROM wallet_journal) t
     WHERE prev_after IS NOT NULL
       AND ABS(prev_after + delta_base - balance_after_base) >= 0.005`);
  if (broken.length) fail('chain broken (after != previous after + delta)', broken);
  else console.log('  ok    chain unbroken: every row = previous + its change');

  // 079 — the local-currency chain, where present: previous + this = this,
  // except a restart at exactly 0 (reset / full withdrawal).
  const localBroken = await conn.query(`
    SELECT user_id, id, currency_code, delta_src, balance_after_src, prev_src FROM (
      SELECT user_id, id, currency_code, delta_src, balance_after_src,
             LAG(balance_after_src) OVER (PARTITION BY user_id ORDER BY created_at, id) AS prev_src
        FROM wallet_journal) t
     WHERE prev_src IS NOT NULL AND balance_after_src IS NOT NULL AND balance_after_src <> 0
       AND ABS(prev_src + COALESCE(delta_src, 0) - balance_after_src) >= 0.005`);
  if (localBroken.length) fail('local-currency chain broken', localBroken);
  else console.log('  ok    local-currency chain unbroken where present');

  const [{ n }] = await conn.query('SELECT COUNT(*) n FROM wallet_journal');
  console.log(`\n${n} journal rows checked.`);
} finally {
  await conn.end();
}
console.log(failures ? `\n${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
