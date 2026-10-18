/**
 * Projects the order_ledger rows the order seeder already wrote
 * (scripts/seed-prod-orders-sa.mjs) into the wallet's payable layer for the
 * same merchant, exactly the way OrderApplyService/WalletWriteService.onSettled
 * does it in the real app (031) — so the Wallet page (cards 1/2/3 + the
 * transaction grid) has real-looking history to show, not zeros, for the same
 * merchant the orders were seeded under.
 *
 * This is seed / demo data for internal testing and walkthroughs, same as the
 * order seeder it depends on. Run that one FIRST — this script only projects
 * order_ledger rows that already exist; it invents no money of its own.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IT DOES
 * ─────────────────────────────────────────────────────────────────────────────
 * - For every (order, epoch) with an order_ledger row for `--merchant`
 *   (default 34) that does NOT already have a `wallet_txn` — checked with a
 *   LEFT JOIN, not a guess — writes one `wallet_txn` (kind='order',
 *   status='approved', gross_base = SUM(order_ledger.base_amount) for that
 *   owner, dated to the order's own settlement time), mirroring
 *   WalletWriteService.onSettled exactly (src/wallet/wallet-write.service.ts).
 * - Folds the same total into `wallet_rollup.withdrawn_base` (cards 1/2),
 *   via `ON DUPLICATE KEY UPDATE ... = ... + VALUES(...)` — an increment, like
 *   the real `applyRollupDelta`, never an overwrite (a real rollup row for
 *   this merchant, if one already exists, is added to, not replaced).
 * - Backfills `orders.projected_payout_base` (card 3 — "Estimated Revenue")
 *   for the merchant's still-open orders (`confirmed`/`wfd`/`dip`,
 *   finance_managed), using the same settle() formula the real app would
 *   apply on delivery (src/orders/order-money.ts), so card 3 is not zero
 *   while the seeded order book still has open orders in it.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SAFETY / REVERSIBILITY
 * ─────────────────────────────────────────────────────────────────────────────
 * - Dry run by default; `--yes` writes.
 * - Every inserted wallet_txn id + its gross_base is appended to a manifest
 *   (same convention as the order seeder — `/app/storage` when present, else
 *   next to this script). `--undo` deletes exactly those rows and decrements
 *   `wallet_rollup` by the exact sum, and clears the projected_payout_base
 *   backfill it made.
 * - `--reconcile` is the loss-of-manifest recovery path: assumes `--merchant`
 *   is a seed-only account (same assumption as the order seeder's
 *   `--reconcile`) and rebuilds from the live `wallet_txn` table instead.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONNECTION — same as seed-prod-orders-sa.mjs: reads DATABASE_URL.
 * ─────────────────────────────────────────────────────────────────────────────
 *   docker compose exec backend npm run seed:wallet-txns                 (dry run)
 *   docker compose exec backend npm run seed:wallet-txns -- --yes        (writes)
 *   docker compose exec backend npm run seed:wallet-txns -- --undo       (reverts, from the manifest)
 *   docker compose exec backend npm run seed:wallet-txns -- --reconcile  (reverts EVERY 'order' wallet_txn
 *                                                                          under --merchant, no manifest needed)
 */
import mariadb from 'mariadb';
import dotenv from 'dotenv';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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

const args = process.argv.slice(2);
const YES = args.includes('--yes');
const UNDO = args.includes('--undo');
const RECONCILE = args.includes('--reconcile');
const flag = (name, def) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : def;
};
const MERCHANT = BigInt(flag('merchant', '34'));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Same reasoning as the order seeder: scripts/ is baked into the image and
// gone on the next rebuild, so the manifest lives in the persisted volume.
const MANIFEST_PATH = existsSync('/app/storage')
  ? '/app/storage/seed-prod-wallet-txns-manifest.json'
  : path.join(__dirname, '.seed-prod-wallet-txns-manifest.json');

function toJson(value) {
  return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? Number(v) : v), 2);
}


/**
 * 078 — every change to wallet_rollup.withdrawn_base must leave a wallet_journal
 * row with the balance AFTER it, written in the same transaction, after the
 * rollup update. This script moves balances directly, so it journals directly.
 */
async function journal(conn, userId, delta, note) {
  if (!delta) return;
  const [r] = await conn.query('SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ? FOR UPDATE', [userId]);
  await conn.query(
    `INSERT INTO wallet_journal (user_id, event, delta_base, balance_after_base, currency_code, note)
     VALUES (?, 'adjustment', ?, ?, 'USD', ?)`,
    [userId, delta, r ? r.withdrawn_base : 0, note],
  );
}

async function main() {
  const opts = connOpts();
  const conn = await mariadb.createConnection(opts);
  console.log(`Connected: ${opts.user}@${opts.host}:${opts.port}/${opts.database}`);

  if (UNDO) {
    await undo(conn);
    await conn.end();
    return;
  }
  if (RECONCILE) {
    await reconcile(conn, MERCHANT);
    await conn.end();
    return;
  }

  const [merchantRow] = await conn.query('SELECT id, email FROM users WHERE id = ? LIMIT 1', [MERCHANT]);
  if (!merchantRow) {
    console.error(`No row in users for id=${MERCHANT}. Refusing.`);
    await conn.end();
    process.exit(1);
  }
  console.log(`Merchant: users.id=${merchantRow.id} email=${merchantRow.email ?? '(none)'}`);

  // Every (order, epoch) with a settled ledger row for this merchant that has
  // NOT yet been projected into wallet_txn — the same idempotency guard
  // `uq_wtxn_event` gives the real onSettled hook, expressed as a LEFT JOIN so
  // the dry run's count is exact rather than "however many INSERT IGNOREd".
  const pending = await conn.query(
    `SELECT o.id AS order_id, o.epoch, o.currency_code,
            COALESCE(o.finance_settled_at, o.delivered_at, o.returned_at, o.created_at) AS ts,
            SUM(ol.amount) AS gross_src, SUM(ol.base_amount) AS gross_base
       FROM order_ledger ol
       JOIN orders o ON o.id = ol.order_id AND o.epoch = ol.epoch
       LEFT JOIN wallet_txn wt
              ON wt.order_id = ol.order_id AND wt.epoch = ol.epoch
             AND wt.user_id = ol.user_id AND wt.kind = 'order'
      WHERE ol.user_id = ? AND wt.id IS NULL
      GROUP BY o.id, o.epoch, o.currency_code, ts
     HAVING SUM(ol.base_amount) <> 0
      ORDER BY ts`,
    [MERCHANT],
  );

  const totalGrossBase = pending.reduce((s, r) => s + Number(r.gross_base), 0);
  console.log(`Pending wallet_txn: ${pending.length} orders not yet projected, summing to ${totalGrossBase.toFixed(2)} USD.`);

  // Card 3 preview — open, finance-managed orders with no projection yet.
  const [openCount] = await conn.query(
    `SELECT COUNT(*) AS n FROM orders
      WHERE merchant_id = ? AND deleted_at IS NULL AND finance_managed = 1
        AND status IN ('confirmed','wfd','dip') AND projected_payout_base IS NULL`,
    [MERCHANT],
  );
  console.log(`Open orders needing a projected_payout_base backfill (card 3): ${openCount.n}.`);

  if (!YES) {
    console.log('\nDRY RUN — nothing written. Re-run with --yes to write the above.');
    await conn.end();
    return;
  }

  const manifest = { runAt: new Date().toISOString(), merchantId: MERCHANT.toString(), txns: [], projectedBackfill: false };

  const chunk = 500;
  for (let i = 0; i < pending.length; i += chunk) {
    const batch = pending.slice(i, i + chunk);
    await conn.beginTransaction();
    let chunkTotal = 0;
    for (const row of batch) {
      const grossBase = Number(row.gross_base);
      const res = await conn.query(
        `INSERT INTO wallet_txn (user_id, kind, order_id, epoch, gross_base, currency_code, gross_src, status, created_at)
         VALUES (?, 'order', ?, ?, ?, ?, ?, 'approved', ?)`,
        [MERCHANT, row.order_id, row.epoch, grossBase, row.currency_code, Number(row.gross_src), row.ts],
      );
      manifest.txns.push({ id: res.insertId.toString(), grossBase });
      chunkTotal += grossBase;
    }
    await conn.query(
      `INSERT INTO wallet_rollup (user_id, pending_base, withdrawn_base, ver)
       VALUES (?, 0, ?, 1)
       ON DUPLICATE KEY UPDATE withdrawn_base = withdrawn_base + VALUES(withdrawn_base), ver = ver + 1`,
      [MERCHANT, chunkTotal],
    );
    await journal(conn, MERCHANT, chunkTotal, 'Seeded order settlements');
    await conn.commit();
    console.log(`Committed ${Math.min(i + chunk, pending.length)}/${pending.length} wallet_txn rows.`);
    await writeFile(MANIFEST_PATH, toJson(manifest));
  }

  // Card 3 — same settle() shape as order-money.ts, assuming eventual
  // delivery (RTO fee is 0 for a still-open order; it only applies at
  // 'returned'). One statement, no per-row loop needed — every input is
  // already a column on the row.
  const [fee] = await conn.query('SELECT delivery_fee, callcenter_fee FROM country_fees WHERE country_id = 1 LIMIT 1');
  const deliveryFee = Number(fee?.delivery_fee ?? 0);
  const callcenterFee = Number(fee?.callcenter_fee ?? 0);
  await conn.beginTransaction();
  const upd = await conn.query(
    `UPDATE orders
        SET projected_payout_base =
              (primary_total - primary_cost_total - ? - ?)
              + GREATEST(0, (lift_total - lift_cost_total) * 0.5)
      WHERE merchant_id = ? AND deleted_at IS NULL AND finance_managed = 1
        AND status IN ('confirmed','wfd','dip') AND projected_payout_base IS NULL`,
    [deliveryFee, callcenterFee, MERCHANT],
  );
  await conn.commit();
  manifest.projectedBackfill = true;
  await writeFile(MANIFEST_PATH, toJson(manifest));
  console.log(`Backfilled projected_payout_base on ${upd.affectedRows} open orders.`);

  console.log(`\nDone. ${manifest.txns.length} wallet_txn rows, +${totalGrossBase.toFixed(2)} USD to withdrawn_base. Manifest: ${MANIFEST_PATH}.`);
}

async function undo(conn) {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    console.log(`No manifest at ${MANIFEST_PATH} — nothing to undo.`);
    return;
  }
  const ids = manifest.txns.map((t) => t.id);
  if (ids.length === 0 && !manifest.projectedBackfill) {
    console.log('Manifest has nothing to undo.');
    return;
  }
  const totalGrossBase = manifest.txns.reduce((s, t) => s + t.grossBase, 0);
  console.log(`Undoing ${ids.length} wallet_txn rows (run at ${manifest.runAt}), -${totalGrossBase.toFixed(2)} USD from withdrawn_base.`);

  if (ids.length > 0) {
    await conn.beginTransaction();
    const ph = ids.map(() => '?').join(',');
    await conn.query(`DELETE FROM wallet_txn WHERE id IN (${ph})`, ids);
    if (totalGrossBase !== 0) {
      await conn.query('UPDATE wallet_rollup SET withdrawn_base = withdrawn_base - ?, ver = ver + 1 WHERE user_id = ?', [totalGrossBase, manifest.merchantId]);
      await journal(conn, manifest.merchantId, -totalGrossBase, 'Seed undo');
    }
    await conn.commit();
  }

  if (manifest.projectedBackfill) {
    await conn.query(
      `UPDATE orders SET projected_payout_base = NULL
        WHERE merchant_id = ? AND status IN ('confirmed','wfd','dip')`,
      [manifest.merchantId],
    );
    console.log('projected_payout_base cleared on this merchant\'s open orders.');
  }

  await writeFile(MANIFEST_PATH, toJson({ runAt: manifest.runAt, merchantId: manifest.merchantId, txns: [], projectedBackfill: false }));
  console.log('Undo complete.');
}

/**
 * Loss-of-manifest recovery — same assumption as the order seeder's
 * --reconcile: `--merchant` is a dedicated seed/test account, so every
 * `kind='order'` wallet_txn row under it IS this script's output.
 */
async function reconcile(conn, merchant) {
  const rows = await conn.query(
    "SELECT id, gross_base FROM wallet_txn WHERE user_id = ? AND kind = 'order'",
    [merchant],
  );
  if (rows.length === 0) {
    console.log(`No 'order' wallet_txn rows for merchant ${merchant}. Nothing to reconcile.`);
  } else {
    const total = rows.reduce((s, r) => s + Number(r.gross_base), 0);
    console.log(`Found ${rows.length} 'order' wallet_txn rows for merchant ${merchant}, summing to ${total.toFixed(2)} USD. Deleting all of them and decrementing withdrawn_base.`);

    const ids = rows.map((r) => r.id);
    const chunk = 500;
    for (let i = 0; i < ids.length; i += chunk) {
      const batch = ids.slice(i, i + chunk);
      const ph = batch.map(() => '?').join(',');
      await conn.beginTransaction();
      await conn.query(`DELETE FROM wallet_txn WHERE id IN (${ph})`, batch);
      await conn.commit();
    }
    await conn.beginTransaction();
    await conn.query('UPDATE wallet_rollup SET withdrawn_base = withdrawn_base - ?, ver = ver + 1 WHERE user_id = ?', [total, merchant]);
    await journal(conn, merchant, -total, 'Seed reconcile');
    await conn.commit();
    console.log('wallet_txn rows removed, withdrawn_base decremented.');
  }

  await conn.query(
    `UPDATE orders SET projected_payout_base = NULL
      WHERE merchant_id = ? AND status IN ('confirmed','wfd','dip')`,
    [merchant],
  );
  console.log("projected_payout_base cleared on this merchant's open orders.");

  await writeFile(MANIFEST_PATH, toJson({ runAt: null, merchantId: merchant.toString(), txns: [], projectedBackfill: false }));
  console.log('Reconcile complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
