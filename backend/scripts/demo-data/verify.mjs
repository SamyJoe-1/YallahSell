/**
 * Consistency checks for the generated demo database. Run it against the scratch MySQL
 * AFTER importing docs/demo-data/clickshare-demo.sql (that is the file a developer gets),
 * so it proves the dump, not just the generator.
 *
 *   node scripts/demo-data/verify.mjs [--port=3399]
 */
import mariadb from 'mariadb';

const PORT = Number((process.argv.find((a) => a.startsWith('--port=')) ?? '--port=3399').split('=')[1]);
const c = await mariadb.createConnection({
  host: '127.0.0.1', port: PORT, user: 'root', password: '', database: 'clickshare_demo',
  bigIntAsNumber: true, decimalAsNumber: true, allowPublicKeyRetrieval: true,
});
let failures = 0;
const q = (sql, p) => c.query(sql, p);
const check = async (label, sql, expectEmpty = true) => {
  const rows = await q(sql);
  const bad = expectEmpty ? rows.length > 0 : false;
  if (bad) { failures++; console.log(`  FAIL  ${label}`); for (const r of rows.slice(0, 5)) console.log('        ', JSON.stringify(r)); }
  else console.log(`  ok    ${label}`);
};

console.log('— wallet');
await check('rollup balance = Σ approved wallet_txn', `
  SELECT r.user_id, r.withdrawn_base, t.s FROM wallet_rollup r
  LEFT JOIN (SELECT user_id, SUM(gross_base) s FROM wallet_txn WHERE status = 'approved' GROUP BY user_id) t ON t.user_id = r.user_id
  WHERE ABS(r.withdrawn_base - COALESCE(t.s, 0)) >= 0.005`);
await check('last journal row = live balance', `
  SELECT r.user_id, r.withdrawn_base live, j.balance_after_base jb FROM wallet_rollup r
  JOIN wallet_journal j ON j.id = (SELECT j2.id FROM wallet_journal j2 WHERE j2.user_id = r.user_id ORDER BY j2.created_at DESC, j2.id DESC LIMIT 1)
  WHERE ABS(r.withdrawn_base - j.balance_after_base) >= 0.005`);
await check('journal chain unbroken', `
  SELECT * FROM (SELECT user_id, id, delta_base, balance_after_base,
      LAG(balance_after_base, 1, 0) OVER (PARTITION BY user_id ORDER BY created_at, id) prev FROM wallet_journal) x
  WHERE ABS(prev + delta_base - balance_after_base) >= 0.005`);
await check('order txn = Σ merchant ledger (per order)', `
  SELECT t.order_id, t.gross_base, l.s FROM wallet_txn t
  LEFT JOIN (SELECT order_id, user_id, SUM(base_amount) s FROM order_ledger GROUP BY order_id, user_id) l ON l.order_id = t.order_id AND l.user_id = t.user_id
  WHERE t.kind = 'order' AND ABS(t.gross_base - COALESCE(l.s, 0)) >= 0.005`);
await check('every merchant ledger group has a txn', `
  SELECT l.order_id, l.user_id FROM order_ledger l
  LEFT JOIN wallet_txn t ON t.order_id = l.order_id AND t.user_id = l.user_id AND t.kind = 'order'
  WHERE l.user_id IS NOT NULL AND t.id IS NULL GROUP BY l.order_id, l.user_id`);
await check('payouts are negative and linked to an approved withdrawal', `
  SELECT t.id FROM wallet_txn t LEFT JOIN wallet_invoice_payment p ON p.wallet_txn_id = t.id
  WHERE t.kind = 'payout' AND (t.gross_base >= 0 OR p.id IS NULL OR p.status <> 'approved')`);
{
  // A merchant whose first orders come back (RTO fee) before any delivery has been paid out is legitimately
  // negative for a while — that is the app's "Invoice" state, not a bug. Report it, don't fail on it.
  const [neg] = await q(`SELECT COUNT(DISTINCT user_id) wallets, COUNT(*) rows_ FROM wallet_journal WHERE balance_after_base < 0`);
  console.log(`  info  ${neg.wallets} wallet(s) dip below zero at some point (${neg.rows_} journal rows) — RTO fees before the first payout`);
}

console.log('— orders');
await check('settled (paid) orders: net matches ledger', `
  SELECT o.id, o.marketer_primary_net, l.amount FROM orders o
  LEFT JOIN order_ledger l ON l.order_id = o.id AND l.account = 'marketer_primary'
  WHERE o.payment = 'paid' AND (l.id IS NULL OR ABS(l.amount - o.marketer_primary_net) >= 0.005)`);
await check('delivered + finance-managed + unpaid has no ledger and a projection', `
  SELECT o.id FROM orders o WHERE o.status = 'delivered' AND o.finance_managed = 1 AND o.payment = 'unpaid'
    AND (o.finance_settled_at IS NOT NULL OR o.projected_payout_base IS NULL OR EXISTS (SELECT 1 FROM order_ledger l WHERE l.order_id = o.id))`);
await check('returned drop-shipping orders carry the RTO fee both ways', `
  SELECT o.id FROM orders o WHERE o.status = 'returned' AND o.finance_managed = 1
    AND (o.rto_fee <= 0 OR (SELECT COUNT(*) FROM order_ledger l WHERE l.order_id = o.id AND l.account = 'fees') <> 2)`);
await check('grand = primary + lift', `SELECT id FROM orders WHERE ABS(grand_total - primary_total - lift_total) >= 0.005`);
await check('lift/primary cost totals match the item lines', `
  SELECT o.id FROM orders o JOIN (SELECT order_id,
      SUM(CASE WHEN kind = 'primary' THEN qty * unit_cost ELSE 0 END) pc,
      SUM(CASE WHEN kind IN ('up_sell','cross_sell') THEN qty * unit_cost ELSE 0 END) lc,
      SUM(CASE WHEN kind IN ('up_sell','cross_sell') THEN qty * unit_price ELSE 0 END) lt FROM order_items GROUP BY order_id) i ON i.order_id = o.id
  WHERE ABS(o.primary_cost_total - i.pc) >= 0.02 OR ABS(o.lift_cost_total - i.lc) >= 0.02 OR ABS(o.lift_total - i.lt) >= 0.02`);
await check('every order has a primary line', `SELECT o.id FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind = 'primary')`);
await check('terminal statuses carry their timestamp', `
  SELECT id, status FROM orders WHERE (status = 'delivered' AND delivered_at IS NULL) OR (status = 'returned' AND returned_at IS NULL)
    OR (status = 'cancelled' AND (cancelled_at IS NULL OR cancel_reason_id IS NULL)) OR (status IN ('delivered','returned','cancelled','duplicated') AND closed_at IS NULL)
    OR (status NOT IN ('delivered','returned','cancelled','duplicated') AND closed_at IS NOT NULL)`);
await check('timeline is ordered and never in the future', `
  SELECT id FROM orders WHERE created_at > NOW() OR updated_at > DATE_ADD(NOW(), INTERVAL 1 MINUTE)
    OR (confirmed_at IS NOT NULL AND confirmed_at < created_at) OR (stock_applied_at IS NOT NULL AND confirmed_at IS NOT NULL AND stock_applied_at < confirmed_at)
    OR (delivered_at IS NOT NULL AND delivered_at < stock_applied_at) OR (returned_at IS NOT NULL AND returned_at < stock_applied_at)`);
await check('delayed orders have delayed_to, nothing else does', `SELECT id FROM orders WHERE (status = 'delayed') <> (delayed_to IS NOT NULL)`);
await check('non-pending agent-handled orders have an agent', `SELECT id FROM orders WHERE type <> 'logistic' AND status <> 'pending' AND agent_id IS NULL`);
await check('stock-taking orders have a stock phase + confirm move', `
  SELECT o.id FROM orders o WHERE o.stock_applied_at IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM order_phase_applied p WHERE p.order_id = o.id AND p.phase = 'stock')
    OR NOT EXISTS (SELECT 1 FROM order_stock_moves m WHERE m.order_id = o.id AND m.reason = 'confirm'))`);
await check('no two OPEN orders share a phone', `
  SELECT client_phone_e164, COUNT(*) n FROM orders WHERE open_phone_key IS NOT NULL GROUP BY client_phone_e164 HAVING n > 1`);
await check('clients.orders_count matches orders', `
  SELECT c.id FROM clients c WHERE c.orders_count <> (SELECT COUNT(*) FROM orders o WHERE o.client_id = c.id)`);

console.log('— stock');
await check('no negative / inconsistent stock', `SELECT id FROM product_skus WHERE stock < 0 OR virtual_stock <> stock`);
await check('sku_list total >= Σ owners', `SELECT l.id FROM sku_list l WHERE l.stock < (SELECT COALESCE(SUM(s.stock),0) FROM product_skus s WHERE s.sku_list_id = l.id)`);
await check('stock bands follow the thresholds', `
  SELECT id, stock, stock_band FROM product_skus WHERE stock_band <> CASE WHEN stock <= 0 THEN 'out' WHEN stock <= 15 THEN 'critical' WHEN stock <= 30 THEN 'low' ELSE 'ok' END`);

console.log('— rollup (074)');
await check('order_money_daily = orders', `
  SELECT 1 FROM (SELECT (SELECT COALESCE(SUM(orders),0) FROM order_money_daily) d, (SELECT COUNT(*) FROM orders WHERE deleted_at IS NULL) o) x WHERE d <> o`);
await check('order_money_daily grand = Σ orders.grand_total', `
  SELECT 1 FROM (SELECT (SELECT COALESCE(SUM(grand),0) FROM order_money_daily) d, (SELECT SUM(grand_total) FROM orders) o) x WHERE ABS(d - o) >= 0.5`);
await check('rollup is marked ready', `SELECT 1 FROM (SELECT COUNT(*) n FROM order_money_snap WHERE order_id = 0) x WHERE n <> 1`);

console.log('— people');
await check('every user has a role membership', `SELECT u.id FROM users u LEFT JOIN user_roles r ON r.user_id = u.id AND r.role_id = u.role_id WHERE r.user_id IS NULL`);

// ── eyeball section ─────────────────────────────────────────────────────────
console.log('\n— shape of the data');
const perWeek = await q(`SELECT YEARWEEK(created_at, 3) wk, COUNT(*) n FROM orders GROUP BY wk ORDER BY wk`);
console.log('orders per week      ', perWeek.map((r) => r.n).join(' '));
const byStatus = await q(`SELECT status, COUNT(*) n FROM orders GROUP BY status ORDER BY n DESC`);
console.log('status               ', byStatus.map((r) => `${r.status}:${r.n}`).join('  '));
const byCountry = await q(`SELECT cn.code, COUNT(*) n FROM orders o JOIN countries cn ON cn.id = o.country_id GROUP BY cn.code ORDER BY n DESC`);
console.log('country              ', byCountry.map((r) => `${r.code}:${r.n}`).join('  '));
const byType = await q(`SELECT type, COUNT(*) n FROM orders GROUP BY type ORDER BY n DESC`);
console.log('type                 ', byType.map((r) => `${r.type}:${r.n}`).join('  '));
const agentRows = await q(`SELECT u.username, COUNT(*) orders, ROUND(100*SUM(o.status IN ('confirmed','wfd','dip','delivered','returned'))/COUNT(*),1) confirm_pct,
  ROUND(100*SUM(o.status='delivered')/NULLIF(SUM(o.status IN ('delivered','returned')),0),1) delivered_pct FROM orders o JOIN users u ON u.id = o.agent_id GROUP BY u.username ORDER BY orders DESC`);
console.log('agents (orders/confirm%/delivered%)\n  ' + agentRows.map((r) => `${r.username}: ${r.orders}/${r.confirm_pct}/${r.delivered_pct}`).join('\n  '));
const merchRows = await q(`SELECT u.username, COUNT(*) orders, ROUND(100*SUM(o.status='returned')/NULLIF(SUM(o.status IN ('delivered','returned')),0),1) return_pct FROM orders o JOIN users u ON u.id = o.merchant_id GROUP BY u.username ORDER BY orders DESC`);
console.log('merchants (orders/return%)\n  ' + merchRows.map((r) => `${r.username}: ${r.orders}/${r.return_pct}`).join('  '));
const money = await q(`SELECT ROUND(SUM(CASE WHEN status='delivered' THEN grand_total/exchange_rate END)) delivered_usd, ROUND(AVG(grand_total/exchange_rate),1) aov_usd FROM orders`);
console.log('delivered revenue USD', JSON.stringify(money[0]));
const wallets = await q(`SELECT u.username, r.withdrawn_base bal FROM wallet_rollup r JOIN users u ON u.id = r.user_id ORDER BY r.withdrawn_base DESC LIMIT 6`);
console.log('top wallets (USD)    ', wallets.map((w) => `${w.username}:${w.bal}`).join('  '));

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nall checks passed');
await c.end();
process.exit(failures ? 1 : 0);
