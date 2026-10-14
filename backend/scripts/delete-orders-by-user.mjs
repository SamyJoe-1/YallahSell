/**
 * Hard-deletes ALL orders (+ order_items, order_stock_moves, order_ledger,
 * order_phase_applied, order_contacts) for ONE `--user` id, restoring any
 * stock those orders still had outstanding. The `users` row itself is never
 * touched — this only empties their orders.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SAFETY
 * ─────────────────────────────────────────────────────────────────────────────
 * - Refuses to delete anything unless `--yes` is passed. Without it, prints
 *   exactly how many orders / which statuses / how much stock would be
 *   restored, and exits.
 * - Requires `--user=<id>` explicitly — there is no default. This is a
 *   destructive, no-manifest, no-undo operation, so it should never run
 *   against an id you didn't type yourself.
 * - Deletes in per-500-order-id batches, each its own transaction, in
 *   dependency order (ledger/phase/stock-moves/contacts/items, then orders
 *   last), same order as seed-prod-orders-sa.mjs's own undo/reconcile paths.
 * - Stock restore is computed from `order_stock_moves` (SUM(qty) per SKU;
 *   negative net = still outstanding), same logic as that script's
 *   `--reconcile` path — not from any manifest, since this script has none.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONNECTION
 * ─────────────────────────────────────────────────────────────────────────────
 * Reads `DATABASE_URL` the same way every other script here does.
 *
 *   docker compose exec backend npm run delete:orders -- --user=34          (dry run)
 *   docker compose exec backend npm run delete:orders -- --user=34 --yes    (deletes for real)
 */
import mariadb from 'mariadb';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });

function connOpts() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    console.error(
      'DATABASE_URL is not set (checked the environment and backend/.env). ' +
        'Run this inside the backend container (docker compose exec backend ...) ' +
        'where it is already configured, or export it yourself first.',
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
  };
}

// ── CLI ───────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const YES = args.includes('--yes');
const flag = (name, def) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : def;
};
const userArg = flag('user', null);
if (!userArg) {
  console.error(
    'Usage: node scripts/delete-orders-by-user.mjs --user=<id> [--yes]',
  );
  console.error('`--user` is required — there is no default, on purpose.');
  process.exit(1);
}
const USER_ID = BigInt(userArg);

async function main() {
  const opts = connOpts();
  const conn = await mariadb.createConnection(opts);
  console.log(
    `Connected: ${opts.user}@${opts.host}:${opts.port}/${opts.database}`,
  );

  const [userRow] = await conn.query(
    'SELECT id, email, phone FROM users WHERE id = ? LIMIT 1',
    [USER_ID],
  );
  if (!userRow) {
    console.error(`No row in users for id=${USER_ID}. Nothing to do.`);
    await conn.end();
    process.exit(1);
  }
  console.log(
    `User: users.id=${userRow.id} email=${userRow.email ?? '(none)'} phone=${userRow.phone ?? '(none)'} — this row is NOT touched.`,
  );

  const orders = await conn.query(
    'SELECT id, status FROM orders WHERE merchant_id = ?',
    [USER_ID],
  );
  const ids = orders.map((o) => o.id);
  if (ids.length === 0) {
    console.log(`No orders found for user ${USER_ID}. Nothing to delete.`);
    await conn.end();
    return;
  }

  const byStatus = {};
  for (const o of orders) byStatus[o.status] = (byStatus[o.status] ?? 0) + 1;
  console.log(`Found ${ids.length} orders for user ${USER_ID}:`);
  for (const [status, count] of Object.entries(byStatus).sort(
    (a, b) => b[1] - a[1],
  )) {
    console.log(`  ${status}: ${count}`);
  }

  // Outstanding stock = same computation as seed-prod-orders-sa.mjs --reconcile.
  const chunk = 500;
  const outstanding = new Map();
  for (let i = 0; i < ids.length; i += chunk) {
    const batch = ids.slice(i, i + chunk);
    const ph = batch.map(() => '?').join(',');
    const moves = await conn.query(
      `SELECT sku_id, SUM(qty) AS net FROM order_stock_moves WHERE order_id IN (${ph}) GROUP BY sku_id`,
      batch,
    );
    for (const m of moves) {
      const net = Number(m.net); // confirm=-qty, return=+qty; negative net = still outstanding
      if (net < 0)
        outstanding.set(
          Number(m.sku_id),
          (outstanding.get(Number(m.sku_id)) ?? 0) - net,
        );
    }
  }
  if (outstanding.size > 0) {
    console.log(`Stock that would be restored:`);
    for (const [skuId, qty] of outstanding)
      console.log(`  sku ${skuId}: +${qty}`);
  } else {
    console.log('No outstanding stock to restore.');
  }

  if (!YES) {
    console.log(
      `\nDRY RUN — nothing deleted. Re-run with --yes to actually delete these ${ids.length} orders (and restore the stock above) for user ${USER_ID}.`,
    );
    await conn.end();
    return;
  }

  for (const [skuId, qty] of outstanding) {
    await conn.query(
      'UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock + ?, s.virtual_stock = s.virtual_stock + ?, l.stock = l.stock + ? WHERE s.id = ?',
      [qty, qty, qty, skuId],
    );
  }
  console.log(`Stock restored for ${outstanding.size} SKUs.`);

  for (let i = 0; i < ids.length; i += chunk) {
    const batch = ids.slice(i, i + chunk);
    const ph = batch.map(() => '?').join(',');
    await conn.beginTransaction();
    await conn.query(
      `DELETE FROM order_ledger WHERE order_id IN (${ph})`,
      batch,
    );
    await conn.query(
      `DELETE FROM order_phase_applied WHERE order_id IN (${ph})`,
      batch,
    );
    await conn.query(
      `DELETE FROM order_stock_moves WHERE order_id IN (${ph})`,
      batch,
    );
    await conn.query(
      `DELETE FROM order_contacts WHERE order_id IN (${ph})`,
      batch,
    );
    await conn.query(
      `DELETE FROM order_items WHERE order_id IN (${ph})`,
      batch,
    );
    await conn.query(`DELETE FROM wallet_txn WHERE order_id IN (${ph})`, batch);
    await conn.query(`DELETE FROM orders WHERE id IN (${ph})`, batch);
    await conn.commit();
    console.log(`Removed ${Math.min(i + chunk, ids.length)}/${ids.length}.`);
  }

  console.log(
    `Done. User ${USER_ID} (${userRow.email ?? userRow.id}) still exists — only their orders are gone.`,
  );
  await conn.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
