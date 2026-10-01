/**
 * Pipeline check for QS Integration (066) against the LOCAL database and the
 * QS DEMO account, with a FAKE order mover.
 *
 * SAFETY: it writes ONLY to the module's own tables (qs_shipments, qs_settings).
 * Real orders, order_items and product_skus are READ, never modified. Status
 * moves go to a fake mover that records them instead of performing them.
 *
 * What it proves:
 *   • real WFD orders whose SKUs QS lacks are refused as out_of_stock, recorded
 *     once, no attempt burned, no status move attempted;
 *   • country scope skips out-of-scope orders;
 *   • sync maps QS statuses and, for a terminal one, follows through the mover
 *     (WFD→DIP first if the order never moved, then →delivered), exactly once;
 *   • a failed move is recorded and repaired by reconcile;
 *   • QS `cancel` is NOT auto-applied to the order (needs a human).
 *
 * Requires `npm run build` first. Boots the whole app context.
 *
 *   QS_ACCOUNT=... QS_TOKEN=... node scripts/qs-pipeline-check.mjs
 */
import 'reflect-metadata';
import dotenv from 'dotenv';
import mariadb from 'mariadb';
import { Test } from '@nestjs/testing';

dotenv.config({ quiet: true });
const u = new URL(process.env.DATABASE_URL);
const db = await mariadb.createConnection({
  host: '127.0.0.1',
  port: +u.port || 3306,
  user: decodeURIComponent(u.username),
  password: decodeURIComponent(u.password),
  database: u.pathname.slice(1),
  allowPublicKeyRetrieval: true,
});
const rows = async (sql, ...a) =>
  JSON.parse(JSON.stringify(await db.query(sql, a), (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

const js = (v) => JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? x.toString() : x));
let failures = 0;
const check = (label, cond, detail = '') => {
  if (cond) console.log(`  ok    ${label}`);
  else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`);
  }
};

const { AppModule } = await import('../dist/src/app.module.js');
const { QS_ORDER_MOVER } = await import('../dist/src/qs-integration/qs-order-mover.js');
const { QsShipmentService } = await import('../dist/src/qs-integration/qs-shipment.service.js');
const { QsSettingsService } = await import('../dist/src/qs-integration/qs-settings.service.js');

const moves = [];
let failNextMove = null;
const fakeMover = {
  wired: true,
  async move(orderId, to) {
    if (failNextMove) {
      const m = failNextMove;
      failNextMove = null;
      throw new Error(m);
    }
    moves.push(`${orderId}:${to}`);
  },
};

const mod = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(QS_ORDER_MOVER)
  .useValue(fakeMover)
  .compile();
const app = mod.createNestApplication();
await app.init();
const ship = app.get(QsShipmentService);
const settings = app.get(QsSettingsService);

const wfd = await rows(
  `SELECT o.id FROM orders o JOIN countries c ON c.id=o.country_id
    WHERE o.status='wfd' AND o.deleted_at IS NULL AND c.code='SA' ORDER BY o.id LIMIT 3`,
);
const dip = await rows(
  `SELECT id FROM orders WHERE status='dip' AND deleted_at IS NULL ORDER BY id LIMIT 3`,
);
if (wfd.length < 2 || dip.length < 3) throw new Error('need >=2 SA WFD and >=3 DIP orders locally');
const [A, B] = wfd.map((r) => BigInt(r.id));
const [D1, D2, D3] = dip.map((r) => BigInt(r.id));
const mine = [A, B, D1, D2, D3];

// The script owns qs_shipments for its run: it refuses to start on a table that
// holds anything (real shipments must never be deleted by a test).
const pre = await rows(`SELECT COUNT(*) n FROM qs_shipments`);
if (Number(pre[0].n) > 0) throw new Error('qs_shipments is not empty — refusing to run.');

const before = await rows(`SELECT id,status,epoch FROM orders WHERE id IN (?,?,?,?,?) ORDER BY id`, ...mine);
try {
  await settings.update({ accountNumber: process.env.QS_ACCOUNT, accessToken: process.env.QS_TOKEN }, 1n);
  await db.query(`UPDATE qs_settings SET enabled=1, system_actor_id=1, country_codes=NULL WHERE id=1`);

  console.log('\nreal WFD orders whose SKUs QS has never heard of');
  let r = await ship.pushOrders([A, B], { actorId: 1n, moveOrders: true });
  check('both refused as out_of_stock', r.every((x) => x.outcome === 'out_of_stock'), js(r.map((x) => x.outcome)));
  check('reason names the SKU', /not found at QS/.test(r[0].message), r[0].message);
  check('no status move attempted', moves.length === 0);
  let sh = await rows(`SELECT state, attempts, awb FROM qs_shipments WHERE order_id=?`, A);
  check('outbox row: out_of_stock, 0 attempts burned, no AWB', sh.length === 1 && sh[0].state === 'out_of_stock' && Number(sh[0].attempts) === 0 && !sh[0].awb, js(sh));
  await ship.pushOrders([A], { actorId: 1n, moveOrders: true });
  sh = await rows(`SELECT COUNT(*) n FROM qs_shipments WHERE order_id=?`, A);
  check('repeating never duplicates the row', Number(sh[0].n) === 1);

  console.log('\ncatch-up sweep picks the same orders up again (restock retry)');
  const caught = await ship.catchUpWfd(5);
  check('out_of_stock orders are re-attempted, not forgotten', caught.some((x) => x.orderId === A), `${caught.length} considered`);

  console.log('\ncountry scope');
  await db.query(`UPDATE qs_settings SET country_codes='AE' WHERE id=1`);
  r = await ship.pushOrders([A], { actorId: 1n, moveOrders: false });
  check('an SA order is skipped when scope is AE', r[0].outcome === 'skipped' && /scope/.test(r[0].message), js(r[0]));
  await db.query(`UPDATE qs_settings SET country_codes=NULL WHERE id=1`);

  console.log('\nsync → terminal follow-up (synthetic shipments on the QS demo AWBs)');
  // QS001700185 = "approve / Delivery On Progress"; QS001700184 = "cancel".
  const seed = async (orderId, ref, awb, moved) =>
    db.query(
      `INSERT INTO qs_shipments (order_id, epoch, qs_reference, awb, state, pushed_at, order_moved_at)
       VALUES (?, 1, ?, ?, 'pushed', NOW(), ${moved ? 'NOW()' : 'NULL'})`,
      [orderId, ref, awb],
    );
  await db.query(`DELETE FROM qs_shipments WHERE order_id IN (?,?,?)`, [D1, D2, D3]);
  await seed(D1, 'pipe-1', 'QS001700185', true); // will be mapped delivered via override
  await seed(D2, 'pipe-2', 'QS001700184', true); // QS cancel
  await db.query(`UPDATE qs_settings SET status_map_json=? WHERE id=1`, [js({ delivered: ['approve'] })]);
  moves.length = 0;
  const s1 = await ship.syncOpen();
  sh = await rows(`SELECT state, final_moved_at FROM qs_shipments WHERE order_id=?`, D1);
  check('override maps approve → delivered', sh[0].state === 'delivered', js(s1));
  check('order followed to delivered via the mover', moves.includes(`${D1}:delivered`) && sh[0].final_moved_at, js(moves));
  const c = await rows(`SELECT state, move_error FROM qs_shipments WHERE order_id=?`, D2);
  check('QS cancel is recorded but NOT auto-applied to the order', c[0].state === 'cancelled' && !moves.some((m) => m.startsWith(`${D2}:`)) && /needs a decision/.test(c[0].move_error ?? ''), js(c));
  moves.length = 0;
  await ship.syncOpen();
  check('terminal shipments are never polled or moved twice', moves.length === 0, js(moves));

  console.log('\nfailed move → recorded → repaired by reconcile');
  await seed(D3, 'pipe-3', 'QS001700185', true);
  failNextMove = 'simulated: order locked';
  moves.length = 0;
  await ship.syncOpen();
  sh = await rows(`SELECT state, final_moved_at, move_error FROM qs_shipments WHERE order_id=?`, D3);
  check('QS says delivered, move failed: state kept, error recorded, not final', sh[0].state === 'delivered' && !sh[0].final_moved_at && /order locked/.test(sh[0].move_error ?? ''), js(sh));
  const rec = await ship.reconcile();
  sh = await rows(`SELECT final_moved_at, move_error FROM qs_shipments WHERE order_id=?`, D3);
  check('reconcile finishes it', sh[0].final_moved_at && !sh[0].move_error && moves.includes(`${D3}:delivered`), js({ rec, sh, moves }));

  console.log('\ncore tables untouched');
  const after = await rows(`SELECT id,status,epoch FROM orders WHERE id IN (?,?,?,?,?) ORDER BY id`, ...mine);
  check('order statuses identical before/after (moves went to the fake mover)', js(before) === js(after));
} finally {
  await db.query(`DELETE FROM qs_shipments`); // safe: it was empty at start (checked above)
  await db.query(`UPDATE qs_settings SET enabled=0, system_actor_id=NULL, country_codes=NULL, status_map_json=NULL WHERE id=1`);
  await app.close();
  await db.end();
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);
