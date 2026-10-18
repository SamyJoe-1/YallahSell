/**
 * Rebuild ONE wallet's journal history (078) from its wallet transactions, so its
 * statement shows every movement instead of a single "Balance brought forward".
 *
 *   npm run calc:wallet -- --user=47            dry run (prints the plan)
 *   npm run calc:wallet -- --user=47 --yes      writes it
 *   npm run calc:wallet -- --user=47 --undo     puts the original back
 *   (in Docker: docker compose exec backend npm run calc:wallet -- --user=47 --yes)
 *
 *   node scripts/wallet-journal-rebuild.mjs --user 47            dry run (prints the plan)
 *   node scripts/wallet-journal-rebuild.mjs --user 47 --yes      writes it
 *   node scripts/wallet-journal-rebuild.mjs --user 47 --undo     puts the original back
 *
 * WHAT IT DOES (one transaction, the wallet's balance row locked throughout)
 *   1. Takes the wallet's 078 'opening' row — the true balance when the journal
 *      went live.
 *   2. Takes every APPROVED wallet transaction created before that moment that
 *      has no journal row yet, in time order.
 *   3. If they do not add up to the opening balance (older rows were purged), the
 *      difference becomes a "Balance brought forward" line dated just before the
 *      first one — so the rebuilt history still ends EXACTLY at the true balance.
 *   4. Replaces the opening row with those lines, each with its running balance.
 *   Rows journaled live since go-live are not touched, and the balance itself
 *   (wallet_rollup) is NEVER changed — this only writes history.
 *
 * Limits, stated rather than hidden: a transaction is placed at its creation
 * time; rejected rows are left out (they never counted, or were approved and
 * later reversed — net zero). Exact when nothing older was purged.
 *
 * The removed opening row is saved to a manifest so --undo can restore it.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import dotenv from 'dotenv';
import mariadb from 'mariadb';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

// Accepts both `--user 47` and `--user=47`.
const arg = (k) => {
  const eq = process.argv.find((a) => a.startsWith(`${k}=`));
  if (eq) return eq.slice(k.length + 1);
  const i = process.argv.indexOf(k);
  return i === -1 ? null : process.argv[i + 1];
};
const USER = arg('--user');
const WRITE = process.argv.includes('--yes');
const UNDO = process.argv.includes('--undo');
const NOTE = 'Rebuilt from wallet history';
if (!USER || !/^\d+$/.test(USER)) {
  console.error('Usage: npm run calc:wallet -- --user=<id> [--yes | --undo]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set (environment or backend/.env).');
  process.exit(1);
}
const MANIFEST = path.join(ROOT, 'storage', `wallet-journal-rebuild-${USER}.json`);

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
  dateStrings: true,
});

// Cents as integers: no float drift in a running balance.
const cents = (v) => Math.round(Number(v) * 100);
const fmt = (c) => (c / 100).toFixed(2);

function eventFor(t) {
  if (t.kind === 'order') return 'order_settled';
  if (t.kind === 'payout') return cents(t.gross_base) < 0 ? 'withdrawal' : 'invoice_payment';
  return t.note === 'Wallet reset' ? 'reset' : 'adjustment';
}

try {
  if (UNDO) {
    const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));
    await conn.beginTransaction();
    await conn.query('SELECT 1 FROM wallet_rollup WHERE user_id = ? FOR UPDATE', [USER]);
    const del = await conn.query(
      'DELETE FROM wallet_journal WHERE user_id = ? AND id IN (?)',
      [USER, manifest.insertedIds],
    );
    const o = manifest.opening;
    await conn.query(
      `INSERT INTO wallet_journal
         (id, user_id, event, delta_base, balance_after_base, delta_src, balance_after_src,
          currency_code, note, created_at)
       VALUES (?, ?, 'opening', ?, ?, ?, ?, ?, ?, ?)`,
      [
        o.id, USER, o.delta_base, o.balance_after_base,
        o.delta_src ?? null, o.balance_after_src ?? null,
        o.currency_code ?? 'USD', o.note, o.created_at,
      ],
    );
    await conn.commit();
    console.log(`Undone: removed ${del.affectedRows} rebuilt rows, restored the opening row #${o.id}.`);
    process.exit(0);
  }

  await conn.beginTransaction();
  const [rollup] = await conn.query(
    'SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ? FOR UPDATE',
    [USER],
  );
  if (!rollup) throw new Error(`User ${USER} has no wallet.`);

  const [opening] = await conn.query(
    `SELECT * FROM wallet_journal WHERE user_id = ? AND event = 'opening' ORDER BY created_at, id LIMIT 1`,
    [USER],
  );
  if (!opening) {
    throw new Error(
      `Wallet #${USER} has no "brought forward" line to rebuild — it was already rebuilt ` +
        `(to redo it: npm run calc:wallet -- --user=${USER} --undo, then again with --yes) ` +
        'or the wallet was created after the journal went live (nothing to rebuild).',
    );
  }

  const txns = await conn.query(
    `SELECT t.id, t.kind, t.order_id, t.epoch, t.gross_base, t.gross_src, t.currency_code,
            t.note, t.created_at
       FROM wallet_txn t
      WHERE t.user_id = ? AND t.status = 'approved' AND t.created_at < ?
        AND NOT EXISTS (SELECT 1 FROM wallet_journal j WHERE j.wallet_txn_id = t.id)
      ORDER BY t.created_at, t.id`,
    [USER, opening.created_at],
  );

  const target = cents(opening.balance_after_base);
  const sum = txns.reduce((s, t) => s + cents(t.gross_base), 0);
  const carried = target - sum; // what purged history contributed

  console.log(`\nWallet #${USER}`);
  console.log(`  balance when the journal went live : ${fmt(target)} USD (${opening.created_at})`);
  console.log(`  approved transactions before that  : ${txns.length}, summing to ${fmt(sum)} USD`);
  console.log(
    carried === 0
      ? '  history is COMPLETE — rebuilt lines will reproduce the balance exactly, no brought-forward line'
      : `  ${fmt(carried)} USD came from purged history — kept as one "Balance brought forward" line`,
  );

  // Plan the rows.
  const rows = [];
  let running = 0;
  // The wallet's currency: one non-USD currency across its transactions →
  // the brought-forward line is stated in it at TODAY's rate, so the local
  // (SAR…) running balance stays unbroken — same rule as migration 079.
  const curs = [...new Set(txns.map((t) => t.currency_code).filter(Boolean))];
  let bfCur = 'USD';
  let bfRate = 1;
  if (curs.length === 1 && curs[0] !== 'USD') {
    const [r] = await conn.query(
      'SELECT MAX(exchange_rate) rate FROM countries WHERE currency_code = ?',
      [curs[0]],
    );
    if (r && r.rate) {
      bfCur = curs[0];
      bfRate = Number(r.rate);
    }
  }

  if (carried !== 0 || txns.length === 0) {
    running = carried;
    const first = txns[0]?.created_at ?? opening.created_at;
    rows.push({
      event: 'opening',
      delta: carried,
      after: running,
      txn: null,
      bfSrc: Math.round((carried / 100) * bfRate * 100), // cents, in bfCur
      // One second before the first transaction, so it sorts first.
      at: new Date(new Date(String(first).replace(' ', 'T')).getTime() - 1000),
      note:
        bfCur === 'USD'
          ? 'Balance brought forward'
          : `Balance brought forward (converted at ${bfRate} ${bfCur} per USD on ${new Date().toISOString().slice(0, 10)})`,
    });
  }
  for (const t of txns) {
    running += cents(t.gross_base);
    rows.push({
      event: eventFor(t),
      delta: cents(t.gross_base),
      after: running,
      txn: t,
      at: t.created_at,
      note: NOTE,
    });
  }
  if (running !== target) {
    throw new Error(`Internal check failed: rebuilt history ends at ${fmt(running)}, expected ${fmt(target)}.`);
  }

  console.log('\n  first lines of the rebuilt history:');
  for (const r of rows.slice(0, 5)) {
    // Local time, like the database's own timestamps printed beside it.
    const p2 = (n) => String(n).padStart(2, '0');
    const at =
      r.at instanceof Date
        ? `${r.at.getFullYear()}-${p2(r.at.getMonth() + 1)}-${p2(r.at.getDate())} ${p2(r.at.getHours())}:${p2(r.at.getMinutes())}:${p2(r.at.getSeconds())}`
        : String(r.at);
    console.log(`    ${at.slice(0, 19)}  ${r.event.padEnd(16)} ${fmt(r.delta).padStart(10)}  → ${fmt(r.after)}`);
  }
  if (rows.length > 5) console.log(`    … ${rows.length - 5} more, ending at ${fmt(running)} USD`);

  if (!WRITE) {
    await conn.rollback();
    console.log('\nDry run — nothing written. Add --yes to write it.');
    process.exit(0);
  }

  // Write: replace the opening row with the rebuilt lines.
  const insertedIds = [];
  for (const r of rows) {
    const t = r.txn;
    const res = await conn.query(
      `INSERT INTO wallet_journal
         (user_id, event, delta_base, balance_after_base, delta_src, currency_code,
          wallet_txn_id, order_id, epoch, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        USER,
        r.event,
        fmt(r.delta),
        fmt(r.after),
        t ? t.gross_src : fmt(r.bfSrc ?? r.delta),
        t ? t.currency_code : bfCur,
        t ? t.id : null,
        t ? t.order_id : null,
        t ? t.epoch : null,
        r.note,
        r.at instanceof Date ? r.at : r.at,
      ],
    );
    insertedIds.push(Number(res.insertId));
  }
  await conn.query('DELETE FROM wallet_journal WHERE id = ?', [opening.id]);
  // 079 — fill the running local-currency balance for this wallet when all its
  // rows are one currency with a local amount (same rule as the migration).
  await conn.query(
    `UPDATE wallet_journal j
       JOIN (SELECT id, SUM(delta_src) OVER (ORDER BY created_at, id) AS run
               FROM wallet_journal WHERE user_id = ?) c ON c.id = j.id
        SET j.balance_after_src = c.run
      WHERE j.user_id = ?
        AND (SELECT COUNT(DISTINCT currency_code) = 1 AND SUM(delta_src IS NULL) = 0
               FROM (SELECT currency_code, delta_src FROM wallet_journal WHERE user_id = ?) z)`,
    [USER, USER, USER],
  );
  await mkdir(path.dirname(MANIFEST), { recursive: true });
  await writeFile(MANIFEST, JSON.stringify({ user: USER, opening, insertedIds }, null, 2));
  await conn.commit();
  console.log(`\nWritten: ${insertedIds.length} journal lines replace the opening row. Undo with --undo.`);
} catch (e) {
  try {
    await conn.rollback();
  } catch {
    /* already closed */
  }
  console.error(`\nFAILED — nothing written: ${e.message}`);
  process.exit(1);
} finally {
  await conn.end();
}
