/**
 * Restore ONE merchant's orders from a backup, without touching anyone else —
 * the undo for `npm run delete:orders -- --user=<id> --yes`.
 *
 *   1. Load your backup into a SEPARATE database on the same MySQL server
 *      (e.g. `restore_tmp`). The live database is not touched by that.
 *   2. npm run restore:orders -- --user=81 --from-db=restore_tmp          dry run
 *      npm run restore:orders -- --user=81 --from-db=restore_tmp --yes    restore
 *      (Docker: docker compose exec backend npm run restore:orders -- ...)
 *
 * WHAT IT COPIES BACK (only rows of that merchant's orders, from the backup):
 *   orders, order_items, order_contacts, order_fees, order_phase_applied,
 *   order_stock_moves, order_ledger, and the order wallet_txn rows — i.e.
 *   everything delete:orders removed, plus what the database removed with them
 *   (order_fees cascades). Integration intake jobs that pointed at those orders
 *   (their link was set to NULL) are re-linked.
 *
 * WHAT IT DOES NOT TOUCH (on purpose — delete:orders never changed them):
 *   the wallet balance (wallet_rollup), the journal, withdrawal / invoice
 *   requests, any other merchant's rows.
 *
 * STOCK: delete:orders put back the stock of orders whose stock was still out.
 * Restoring those orders takes exactly that stock out again — same calculation
 * (net of order_stock_moves per SKU), from the restored rows.
 *
 * SAFETY: one transaction (all or nothing). Refuses if any of those orders or
 * their rows already exist in the live database (already restored / partly
 * re-created). Copies only the columns both databases have, never generated
 * columns. Orders the merchant got AFTER the backup was taken are not in it and
 * cannot come back — the dry run shows the backup's newest order date.
 */
import mariadb from 'mariadb';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

const args = process.argv.slice(2);
const flag = (name) => {
  const eq = args.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : args[i + 1];
};
const YES = args.includes('--yes');
const USER = flag('user');
const FROM = flag('from-db');
if (!USER || !/^\d+$/.test(USER) || !FROM || !/^[A-Za-z0-9_]+$/.test(FROM)) {
  console.error('Usage: npm run restore:orders -- --user=<id> --from-db=<backup database> [--yes]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set (environment or backend/.env).');
  process.exit(1);
}
const url = new URL(process.env.DATABASE_URL);
const LIVE = decodeURIComponent(url.pathname.replace(/^\//, ''));
if (LIVE === FROM) {
  console.error('--from-db must be the BACKUP database, not the live one.');
  process.exit(1);
}

/** Child tables keyed by order_id, in insert order (orders first). */
const CHILDREN = [
  'order_items',
  'order_contacts',
  'order_fees',
  'order_phase_applied',
  'order_stock_moves',
  'order_ledger',
  'wallet_txn',
];

const conn = await mariadb.createConnection({
  host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: LIVE,
  allowPublicKeyRetrieval: true,
  bigIntAsNumber: true,
});
const q = (sql, params = []) => conn.query(sql, params);
const T = (db, t) => `\`${db}\`.\`${t}\``;

/** Columns both databases have; live generated columns excluded. */
async function commonColumns(table) {
  const cols = await q(
    `SELECT TABLE_SCHEMA s, COLUMN_NAME c, GENERATION_EXPRESSION g FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA IN (?, ?) AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
    [LIVE, FROM, table],
  );
  const fromCols = new Set(cols.filter((r) => r.s === FROM).map((r) => r.c));
  // A computed column has a formula. NOT the EXTRA flag: MySQL 8 marks a plain
  // `DEFAULT CURRENT_TIMESTAMP` column "DEFAULT_GENERATED" too.
  const live = cols.filter((r) => r.s === LIVE && !String(r.g ?? '').trim());
  return live.map((r) => r.c).filter((c) => fromCols.has(c));
}

try {
  const [{ n: hasBackup }] = await q(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
    [FROM, 'orders'],
  );
  if (!hasBackup) throw new Error(`Database \`${FROM}\` has no orders table — is the backup loaded there?`);

  const orders = await q(
    `SELECT id, status, created_at FROM ${T(FROM, 'orders')} WHERE merchant_id = ? ORDER BY id`,
    [USER],
  );
  console.log(`\nLive: ${LIVE}   Backup: ${FROM}   Merchant #${USER}`);
  if (orders.length === 0) {
    console.log('The backup has no orders for this merchant. Nothing to restore.');
    process.exit(0);
  }
  const ids = orders.map((o) => o.id);
  const ph = ids.map(() => '?').join(',');
  const byStatus = {};
  for (const o of orders) byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
  console.log(`  orders in backup : ${ids.length}  (${Object.entries(byStatus).map(([s, n]) => `${s} ${n}`).join(', ')})`);
  console.log(`  newest in backup : ${orders.reduce((m, o) => (o.created_at > m ? o.created_at : m), orders[0].created_at)}`);
  console.log('  (orders created after the backup was taken are not in it and cannot be restored)');

  // Conflicts: none of these orders / rows may exist live.
  const conflicts = [];
  const [{ n: liveOrders }] = await q(`SELECT COUNT(*) n FROM ${T(LIVE, 'orders')} WHERE id IN (${ph})`, ids);
  if (liveOrders) conflicts.push(`${liveOrders} of these orders already exist live`);
  const counts = {};
  for (const t of CHILDREN) {
    const [{ n: live }] = await q(`SELECT COUNT(*) n FROM ${T(LIVE, t)} WHERE order_id IN (${ph})`, ids);
    if (live) conflicts.push(`${t}: ${live} row(s) for these orders already exist live`);
    const [{ n: fromN }] = await q(`SELECT COUNT(*) n FROM ${T(FROM, t)} WHERE order_id IN (${ph})`, ids);
    counts[t] = fromN;
  }
  console.log('\n  rows to copy back:');
  console.log(`    orders              ${ids.length}`);
  for (const t of CHILDREN) console.log(`    ${t.padEnd(20)}${counts[t]}`);

  // Stock that delete:orders put back and that restoring takes out again.
  const moves = await q(
    `SELECT sku_id, SUM(qty) net FROM ${T(FROM, 'order_stock_moves')} WHERE order_id IN (${ph}) GROUP BY sku_id`,
    ids,
  );
  const outstanding = moves.filter((m) => Number(m.net) < 0).map((m) => ({ sku: m.sku_id, qty: -Number(m.net) }));
  console.log(
    outstanding.length
      ? `\n  stock to take out again (orders still holding stock): ${outstanding.map((o) => `sku ${o.sku} −${o.qty}`).join(', ')}`
      : '\n  no stock to take out again',
  );
  const [{ n: relink }] = await q(
    `SELECT COUNT(*) n FROM ${T(LIVE, 'integration_intake_job')} j JOIN ${T(FROM, 'integration_intake_job')} b ON b.id = j.id
      WHERE b.order_id IN (${ph}) AND j.order_id IS NULL`,
    ids,
  );
  console.log(`  integration jobs to re-link: ${relink}`);

  if (conflicts.length) {
    console.log('\nREFUSED — nothing written:');
    for (const c of conflicts) console.log(`  • ${c}`);
    process.exit(1);
  }
  if (!YES) {
    console.log('\nDRY RUN — nothing written. Re-run with --yes to restore.');
    process.exit(0);
  }

  await conn.beginTransaction();
  for (const t of ['orders', ...CHILDREN]) {
    const cols = (await commonColumns(t)).map((c) => `\`${c}\``).join(', ');
    const where = t === 'orders' ? `id IN (${ph})` : `order_id IN (${ph})`;
    const r = await q(`INSERT INTO ${T(LIVE, t)} (${cols}) SELECT ${cols} FROM ${T(FROM, t)} WHERE ${where}`, ids);
    console.log(`  restored ${t.padEnd(20)} ${r.affectedRows}`);
  }
  for (const o of outstanding) {
    await q(
      'UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock - ?, s.virtual_stock = s.virtual_stock - ?, l.stock = l.stock - ? WHERE s.id = ?',
      [o.qty, o.qty, o.qty, o.sku],
    );
  }
  const rl = await q(
    `UPDATE ${T(LIVE, 'integration_intake_job')} j JOIN ${T(FROM, 'integration_intake_job')} b ON b.id = j.id
        SET j.order_id = b.order_id
      WHERE b.order_id IN (${ph}) AND j.order_id IS NULL`,
    ids,
  );
  await conn.commit();
  console.log(`  stock taken out for ${outstanding.length} SKU(s); ${rl.affectedRows} integration job(s) re-linked`);
  console.log(
    '\nRestored. Next:\n' +
      '  npm run order-money:verify      (the /orders money cards — run order-money:rebuild if it reports mismatches)\n' +
      '  npm run cache:flush              (so the wallet cards / tables show it immediately)',
  );
} catch (e) {
  try {
    await conn.rollback();
  } catch {
    /* nothing open */
  }
  console.error(`\nFAILED — nothing written: ${e.message}`);
  process.exitCode = 1;
} finally {
  await conn.end();
}
