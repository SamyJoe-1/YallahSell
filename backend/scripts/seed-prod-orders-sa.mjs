/**
 * Bulk demo orders for Saudi Arabia (country_id=1), spread realistically over
 * the last N days, so the Reports page has something to show for a walkthrough
 * / recording. FOR PRODUCTION USE — reads `DATABASE_URL`, same single
 * app-datasource variable every other script here uses (catalog-migrate.mjs),
 * so it connects wherever the running backend actually connects, with nothing
 * hardcoded to localhost.
 *
 * This is seed / demo data for internal testing and walkthroughs. It is not a
 * record of real sales — do not present it externally as real performance.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IT DOES
 * ─────────────────────────────────────────────────────────────────────────────
 * - Inserts `orders` + `order_items` (+ `order_stock_moves`, `order_ledger`,
 *   `order_phase_applied`, a few `order_contacts`) for `--count` (default 2792)
 *   drop_shipping orders, country SA, owned by `--merchant` (default 34).
 * - Every one of the last `--days` (default 30) days gets at least a handful
 *   of orders; volume and status mix are randomized per day, with older days
 *   mostly resolved (delivered/returned/cancelled/...) and the most recent
 *   days skewed toward still-open (pending/processing/wfd/dip) — the shape a
 *   real 30-day order book actually has.
 * - Stock is ONLY touched the way the real app touches it: at the `wfd` gate
 *   (`ATOMIC UPDATE ... WHERE stock >= qty`, never a blind decrement — see
 *   CLAUDE.md §5) and restored on `returned`. An order that cannot get the
 *   stock it needs falls back to a non-stock-consuming status instead of
 *   pushing any SKU negative.
 * - Money mirrors the real settlement formula in order-money.ts: primaryNet,
 *   lift split, RTO/callcentre/delivery fee snapshots — so the Reports margin
 *   expression (reports.sql.ts) adds up.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SAFETY / REVERSIBILITY
 * ─────────────────────────────────────────────────────────────────────────────
 * - Refuses to write anything unless `--yes` is passed. Without it, prints
 *   what it WOULD do (host/db, merchant row, SKU pool, stock available, day
 *   spread) and exits.
 * - Every inserted order id (+ any stock this run took and has not given back)
 *   is appended to a local manifest file next to this script
 *   (`.seed-prod-orders-sa-manifest.json`, gitignored). `--undo` reads that
 *   manifest and removes exactly those rows, in dependency order, restoring
 *   any stock still outstanding — nothing else in the database is touched.
 * - Commits in per-day batches (not one giant transaction) so a failure
 *   partway through only rolls back the day in progress, and so this does not
 *   hold long locks against real traffic on the orders table.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CONNECTION
 * ─────────────────────────────────────────────────────────────────────────────
 * Reads `DATABASE_URL` (mysql://user:pass@host:port/db) from the environment,
 * or from backend/.env if it's not already set — exactly what
 * catalog-migrate.mjs does. On the live stack that variable is already the
 * production database (docker-compose.yml), so running this INSIDE the
 * backend container needs no credentials typed anywhere:
 *
 *   docker compose exec backend npm run seed:orders-sa                 (dry run)
 *   docker compose exec backend npm run seed:orders-sa -- --yes        (writes)
 *   docker compose exec backend npm run seed:orders-sa -- --undo       (reverts, from the manifest)
 *   docker compose exec backend npm run seed:orders-sa -- --reconcile  (reverts EVERY order under
 *                                                                        --merchant, no manifest needed —
 *                                                                        only safe if that id is seed-only)
 *
 * Running it outside the container (e.g. from this repo on your machine)
 * works the same way — just export DATABASE_URL first:
 *   DATABASE_URL='mysql://user:pass@host:3306/clickshare-v2' \
 *     node scripts/seed-prod-orders-sa.mjs [--yes|--undo]
 */
import mariadb from 'mariadb';
import dotenv from 'dotenv';
import { randomBytes } from 'node:crypto';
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

// ── CLI ───────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const YES = args.includes('--yes');
const UNDO = args.includes('--undo');
const RECONCILE = args.includes('--reconcile');
const flag = (name, def) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : def;
};
const COUNT = parseInt(flag('count', '2792'), 10);
const MERCHANT = BigInt(flag('merchant', '34'));
const DAYS = parseInt(flag('days', '30'), 10);
const COUNTRY_ID = 1; // Saudi Arabia
const CURRENCY = 'SAR';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// `/app/storage` is the one path the container mounts as a persisted named
// volume (backend_storage — see docker-compose.yml). The scripts/ directory
// is baked into the image and is gone on the next `docker compose up --build`,
// which would silently strand this run's manifest (and with it, --undo).
// Falls back to sitting next to this script for a non-container run.
const MANIFEST_PATH = existsSync('/app/storage')
  ? '/app/storage/seed-prod-orders-sa-manifest.json'
  : path.join(__dirname, '.seed-prod-orders-sa-manifest.json');

// ── Reference generator — CS-YYMMDD-XXXXXXXX, same alphabet/shape as
//    order-intake.ts::newReference, dated to the order's createdAt. ─────────
const REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
function referenceFor(date) {
  const yy = String(date.getUTCFullYear() % 100).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const bytes = randomBytes(8);
  let suffix = '';
  for (let i = 0; i < 8; i++)
    suffix += REF_ALPHABET[bytes[i] % REF_ALPHABET.length];
  return `CS-${yy}${mm}${dd}-${suffix}`;
}

// ── The real SKUs from the sheet: [product_skus.id, product_id, code] ──────
// Every one is SA (country_id=1), sale_type=dropshipping per the sheet. Live
// trader_price / stock / active are re-read from the DB at run time — the
// sheet is a point-in-time export, not authoritative.
const SKU_POOL = [
  [106, 105, 'SA-17-1C-831'],
  [293, 474, 'SA-17-1D-961'],
  [315, 496, 'SA-17-1D-983'],
  [92, 91, 'SA-17-1H-817'],
  [119, 118, 'SA-17-1U-944'],
  [93, 92, 'SA-17-AB-818'],
  [408, 587, 'SA-17-AB-914'],
  [396, 575, 'SA-17-AC-902'],
  [311, 492, 'SA-17-AC-979'],
  [368, 547, 'SA-17-AD-868'],
  [370, 549, 'SA-17-AD-870'],
  [371, 550, 'SA-17-AD-871'],
  [378, 557, 'SA-17-AF-883'],
  [104, 103, 'SA-17-AH-829'],
  [423, 602, 'SA-17-AL-931'],
  [118, 117, 'SA-17-AM-943'],
  [373, 552, 'SA-17-AN-873'],
  [366, 545, 'SA-17-AR-866'],
  [82, 81, 'SA-17-AS-111'],
  [369, 548, 'SA-17-AS-869'],
  [372, 551, 'SA-17-AS-872'],
  [405, 584, 'SA-17-AT-911'],
  [363, 542, 'SA-17-AV-861'],
  [397, 576, 'SA-17-BC-903'],
  [297, 478, 'SA-17-BC-965'],
];

const CITIES = [
  'Riyadh',
  'Jeddah',
  'Dammam',
  'Mecca',
  'Medina',
  'Khobar',
  'Taif',
  'Abha',
  'Buraidah',
  'Tabuk',
  'Jubail',
  'Hail',
  'Najran',
  'Yanbu',
  'Khamis Mushait',
];
const FIRST = [
  'Fahad',
  'Noura',
  'Sara',
  'Khalid',
  'Lama',
  'Abdullah',
  'Reem',
  'Faisal',
  'Hessa',
  'Turki',
  'Maha',
  'Nasser',
  'Aisha',
  'Bandar',
  'Wafa',
  'Sultan',
  'Munira',
  'Omar',
  'Fatimah',
  'Yousef',
  'Amal',
  'Majed',
  'Layla',
  'Saeed',
  'Ghada',
];
const LAST = [
  'Al-Otaibi',
  'Al-Qahtani',
  'Al-Harbi',
  'Al-Zahrani',
  'Al-Dosari',
  'Al-Ghamdi',
  'Al-Shehri',
  'Al-Mutairi',
  'Al-Subaie',
  'Al-Anazi',
  'Al-Malki',
  'Al-Amri',
  'Al-Rashidi',
  'Al-Qurashi',
];

// ── RNG helpers ──────────────────────────────────────────────────────────
const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];
function weightedPick(entries) {
  // entries: [[value, weight], ...]
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of entries) {
    if ((r -= w) <= 0) return v;
  }
  return entries[entries.length - 1][0];
}
function money(n) {
  return Math.round(n * 100) / 100;
}
function addHours(date, h) {
  return new Date(date.getTime() + h * 3600_000);
}
/** Belt-and-braces: any stray BigInt (mariadb's native type for BIGINT columns)
 *  must never crash a manifest write — that's exactly what stranded day 1. */
function toJson(value) {
  return JSON.stringify(
    value,
    (_k, v) => (typeof v === 'bigint' ? Number(v) : v),
    2,
  );
}
/** Never let a derived event timestamp land after the real current time. */
function clampNow(date) {
  if (!date) return date;
  const now = new Date();
  return date.getTime() > now.getTime() ? now : date;
}

// STOCK-CONSUMING statuses — everything from `wfd` onward, per stockAppliesAt().
const STOCK_STATUSES = new Set(['wfd', 'dip', 'delivered', 'returned']);

/** Per-age-bucket status weights. `age` = days since the order's day, 0 = today. */
function statusWeightsForAge(age) {
  if (age <= 1) {
    // Very recent: mostly still open.
    return [
      ['pending', 20],
      ['processing', 20],
      ['no_answer', 10],
      ['confirmed', 15],
      ['wfd', 15],
      ['dip', 10],
      ['delivered', 6],
      ['cancelled', 3],
      ['duplicated', 1],
    ];
  }
  if (age <= 4) {
    return [
      ['pending', 5],
      ['processing', 10],
      ['no_answer', 8],
      ['confirmed', 8],
      ['wfd', 10],
      ['dip', 14],
      ['delivered', 30],
      ['returned', 5],
      ['cancelled', 8],
      ['duplicated', 2],
    ];
  }
  // Resolved history — the bulk of the 30 days.
  return [
    ['delivered', 54],
    ['returned', 15],
    ['cancelled', 14],
    ['no_answer', 8],
    ['duplicated', 4],
    ['confirmed', 2],
    ['dip', 1],
    ['wfd', 1],
    ['processing', 1],
  ];
}

async function main() {
  const opts = connOpts();
  const conn = await mariadb.createConnection(opts);
  console.log(
    `Connected: ${opts.user}@${opts.host}:${opts.port}/${opts.database}`,
  );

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

  // ── Resolve merchant (id 34 / --merchant), print it, never guess silently ──
  const [merchantRow] = await conn.query(
    'SELECT id, email, phone FROM users WHERE id = ? LIMIT 1',
    [MERCHANT],
  );
  if (!merchantRow) {
    console.error(
      `No row in users for id=${MERCHANT}. Refusing to seed orders for a merchant that does not exist.`,
    );
    await conn.end();
    process.exit(1);
  }
  console.log(
    `Merchant: users.id=${merchantRow.id} email=${merchantRow.email ?? '(none)'} phone=${merchantRow.phone ?? '(none)'}`,
  );

  // ── Resolve SA fee snapshot ──────────────────────────────────────────────
  const [fee] = await conn.query(
    'SELECT delivery_fee, rto_fee, callcenter_fee FROM country_fees WHERE country_id = ? LIMIT 1',
    [COUNTRY_ID],
  );
  if (!fee) {
    console.error(
      `No country_fees row for country_id=${COUNTRY_ID} (SA). Cannot snapshot delivery/RTO/callcentre fees.`,
    );
    await conn.end();
    process.exit(1);
  }
  const DELIVERY_FEE = Number(fee.delivery_fee);
  const RTO_FEE = Number(fee.rto_fee);
  const CALLCENTER_FEE = Number(fee.callcenter_fee);
  console.log(
    `SA fees: delivery=${DELIVERY_FEE} rto=${RTO_FEE} callcenter=${CALLCENTER_FEE}`,
  );

  // ── Cancellation reasons — ck_orders_cancel_reason requires a non-NULL
  //    cancel_reason_id on every `cancelled` row. type=0 is the cancellation
  //    category (id 56 = the no-answer-streak auto-cancel, reused below for
  //    orders this script demotes for lack of stock). ────────────────────────
  const cancelReasons = await conn.query(
    'SELECT id FROM reasons WHERE type = 0 AND active = 1 AND deleted_at IS NULL',
  );
  if (cancelReasons.length === 0) {
    console.error(
      'No active cancellation reasons (reasons.type=0) — cannot seed a `cancelled` status without violating ck_orders_cancel_reason.',
    );
    await conn.end();
    process.exit(1);
  }
  const CANCEL_REASON_IDS = cancelReasons.map((r) => r.id);
  console.log(`Cancel reasons: ${CANCEL_REASON_IDS.length} active.`);

  // ── Resolve live SKU rows ────────────────────────────────────────────────
  const skuIds = SKU_POOL.map(([id]) => id);
  const rows = await conn.query(
    `SELECT id, product_id, trader_price, stock, active, sale_type, merchant_key
     FROM product_skus
     WHERE id IN (${skuIds.map(() => '?').join(',')})
       AND country_id = ? AND active = 1 AND deleted_at IS NULL`,
    [...skuIds, COUNTRY_ID],
  );
  const resolved = rows.map((r) => ({
    id: r.id,
    productId: r.product_id,
    traderPrice: Number(r.trader_price),
    stock: r.stock,
    merchantKey: r.merchant_key,
  }));
  // A trader_price of 0 (or negative/junk) makes the margin math meaningless:
  // rawPrimary = unitCost * qty * (1 + marginPct) is 0 regardless of marginPct,
  // so the order falls through to the flat "+5" floor and, once delivery/
  // callcenter fees are subtracted, settles negative — no margin setting can
  // fix that. Exclude these SKUs instead of silently seeding loss-making orders.
  const skus = resolved.filter((s) => s.traderPrice > 0);
  const excluded = resolved.filter((s) => s.traderPrice <= 0);
  if (excluded.length > 0) {
    console.warn(
      `Excluding ${excluded.length} SKU(s) with trader_price <= 0 (would force negative-margin orders regardless of marginPct): ${excluded.map((s) => `${s.id}(price=${s.traderPrice})`).join(', ')}`,
    );
  }
  if (skus.length === 0) {
    console.error(
      'None of the sheet SKUs resolved to an active SA dropshipping row with a usable (>0) trader_price. Nothing to seed with — check trader_price on these SKUs or send an updated SKU list.',
    );
    await conn.end();
    process.exit(1);
  }
  console.log(
    `SKU pool: ${skus.length}/${SKU_POOL.length} resolved. Stock: ${skus.map((s) => `${s.id}:${s.stock}`).join(', ')}`,
  );

  // ── Build the day plan ───────────────────────────────────────────────────
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayCounts = planDayCounts(DAYS, COUNT);

  if (!YES) {
    console.log(
      `\nDRY RUN — nothing written. Plan: ${COUNT} orders across ${DAYS} days for merchant ${MERCHANT} in SA.`,
    );
    console.log(`Per-day counts: ${dayCounts.join(', ')}`);
    console.log(
      'Re-run with --yes to actually write these to the database above.',
    );
    await conn.end();
    return;
  }

  const manifest = {
    runAt: new Date().toISOString(),
    merchantId: MERCHANT.toString(),
    orders: [],
  };
  let totalInserted = 0;

  for (let dayIdx = 0; dayIdx < DAYS; dayIdx++) {
    // dayIdx=0 -> oldest day (DAYS-1 days ago); last dayIdx -> today (0 days ago).
    const daysAgo = DAYS - 1 - dayIdx;
    const dayDate = new Date(today.getTime() - daysAgo * 86_400_000);
    const n = dayCounts[dayIdx];

    await conn.beginTransaction();
    try {
      for (let i = 0; i < n; i++) {
        const order = await insertOneOrder(conn, {
          dayDate,
          age: daysAgo, // 0 = today, larger = older/more resolved
          skus,
          merchant: MERCHANT,
          deliveryFee: DELIVERY_FEE,
          rtoFee: RTO_FEE,
          callcenterFee: CALLCENTER_FEE,
          cancelReasonIds: CANCEL_REASON_IDS,
        });
        if (order) manifest.orders.push(order);
      }
      await conn.commit();
      totalInserted += n;
      console.log(
        `Day ${dayDate.toISOString().slice(0, 10)}: ${n} orders committed (running total ${totalInserted}/${COUNT}).`,
      );
    } catch (err) {
      await conn.rollback();
      console.error(
        `Day ${dayDate.toISOString().slice(0, 10)} FAILED, rolled back:`,
        err.message,
      );
      throw err;
    }

    // Persist progress after every day, so a later crash still leaves an
    // accurate, undo-able manifest for everything committed so far.
    await writeFile(MANIFEST_PATH, toJson(manifest));
  }

  console.log(
    `\nDone. ${manifest.orders.length} orders seeded, manifest written to ${MANIFEST_PATH}.`,
  );
  console.log('Undo with the same env vars + --undo.');
  await conn.end();
}

/** Randomized per-day counts summing to `total`, every day getting at least a handful. */
function planDayCounts(days, total) {
  const base = total / days;
  const weights = Array.from({ length: days }, () => 0.6 + Math.random() * 0.8); // 0.6x..1.4x
  const sumW = weights.reduce((a, b) => a + b, 0);
  let counts = weights.map((w) => Math.max(3, Math.round((w / sumW) * total)));
  let diff = total - counts.reduce((a, b) => a + b, 0);
  // Spread the rounding remainder across random days so the total is exact.
  while (diff !== 0) {
    const idx = rand(days);
    if (diff > 0) {
      counts[idx]++;
      diff--;
    } else if (counts[idx] > 3) {
      counts[idx]--;
      diff++;
    }
  }
  return counts;
}

async function insertOneOrder(conn, ctx) {
  const {
    dayDate,
    age,
    skus,
    merchant,
    deliveryFee,
    rtoFee,
    callcenterFee,
    cancelReasonIds,
  } = ctx;
  const status = weightedPick(statusWeightsForAge(age));
  const wantsStock = STOCK_STATUSES.has(status);
  const createdAt = clampNow(addHours(dayDate, 8 + Math.random() * 15)); // 08:00-23:00

  // Pick SKU + qty, honoring real stock ATOMICALLY if this order will consume it.
  // Timestamps are computed AFTER this, from `effectiveStatus` — never from the
  // tentative `status` — so a demoted order never carries a delivered/returned
  // timestamp it didn't earn.
  const qty = 1 + rand(3);
  let sku = null;
  let stockTaken = 0;
  let effectiveStatus = status;

  if (wantsStock) {
    // Try a few candidates weighted toward SKUs with more stock; fall back to
    // a non-stock status if nothing has enough (never oversell).
    const candidates = [...skus].sort(() => Math.random() - 0.5);
    for (const cand of candidates) {
      const res = await conn.query(
        'UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock - ?, s.virtual_stock = s.virtual_stock - ?, l.stock = l.stock - ? WHERE s.id = ? AND s.stock >= ?',
        [qty, qty, qty, cand.id, qty],
      );
      if (res.affectedRows > 0) {
        sku = cand;
        stockTaken = qty;
        break;
      }
    }
    if (!sku) {
      // Every SKU is out — this order just never got confirmed stock. Keep it
      // realistic instead of skipping it: demote to a call-center-only status.
      effectiveStatus = 'no_answer';
      sku = pick(skus);
    }
  } else {
    sku = pick(skus);
  }

  // Money. Target is a FLAT profit amount in SAR (not a %) once delivered:
  // primaryTotal - primaryCostTotal - deliveryFee - callcenterFee lands in
  // [45, 65] SAR. Built from the actual fee snapshot so it's a real number,
  // not a percentage that can collapse to nothing on a low/zero-cost SKU.
  const unitCost = sku.traderPrice;
  const targetProfit = 45 + Math.random() * 20; // flat 45-65 SAR, never above or below
  const rawPrimary =
    unitCost * qty + deliveryFee + callcenterFee + targetProfit;
  const primaryTotal = money(
    Math.max(unitCost * qty + 5, Math.round(rawPrimary / 5) * 5),
  );
  const hasUpsell = Math.random() < 0.22;
  const upsellQty = hasUpsell ? 1 : 0;
  const upsellUnitPrice = hasUpsell ? money(unitCost * 1.5) : 0;
  const liftTotal = money(upsellUnitPrice * upsellQty);
  const liftCostTotal = money(unitCost * upsellQty);
  const primaryCostTotal = money(unitCost * qty);
  const grandTotal = money(primaryTotal + liftTotal);

  const isDelivered = effectiveStatus === 'delivered';
  const isReturned = effectiveStatus === 'returned';
  const snapDeliveryFee = isDelivered ? deliveryFee : 0;
  const snapCallcenterFee = isDelivered ? callcenterFee : 0;
  const snapRtoFee = isReturned ? rtoFee : 0;

  // Timestamps, derived from `effectiveStatus` (post stock-demotion) only, and
  // clamped so a fresh day's event chain can never land in the future.
  const reachesConfirm = [
    'confirmed',
    'wfd',
    'dip',
    'delivered',
    'returned',
  ].includes(effectiveStatus);
  const confirmedAt = reachesConfirm
    ? clampNow(addHours(createdAt, 1 + Math.random() * 47))
    : null;
  const stockAppliedAt =
    stockTaken > 0 && confirmedAt
      ? clampNow(addHours(confirmedAt, Math.random()))
      : null;
  const deliveredAt =
    isDelivered && stockAppliedAt
      ? clampNow(addHours(stockAppliedAt, 24 + Math.random() * 96))
      : null;
  const returnedAt =
    isReturned && stockAppliedAt
      ? clampNow(addHours(stockAppliedAt, 48 + Math.random() * 144))
      : null;
  const cancelledAt =
    effectiveStatus === 'cancelled'
      ? clampNow(addHours(createdAt, Math.random() * 48))
      : null;
  const closedAt =
    deliveredAt ??
    returnedAt ??
    cancelledAt ??
    (effectiveStatus === 'duplicated'
      ? clampNow(addHours(createdAt, Math.random() * 6))
      : null);
  const updatedAt = closedAt ?? stockAppliedAt ?? confirmedAt ?? createdAt;
  const financeSettledAt =
    isDelivered || isReturned ? (deliveredAt ?? returnedAt) : null;
  // ck_orders_cancel_reason: NOT NULL whenever status = 'cancelled', NULL otherwise.
  const cancelReasonId =
    effectiveStatus === 'cancelled' ? pick(cancelReasonIds) : null;

  let marketerPrimaryNet = null,
    marketerLiftNet = null,
    companyLiftNet = null;
  if (isDelivered) {
    const primaryNet =
      primaryTotal -
      primaryCostTotal -
      snapDeliveryFee -
      snapCallcenterFee -
      snapRtoFee;
    const liftProfit = money(liftTotal - liftCostTotal);
    const marketerLift = money(liftProfit * 0.5);
    const companyLift = money(liftProfit - marketerLift);
    marketerPrimaryNet = money(primaryNet);
    marketerLiftNet = money(Math.max(0, marketerLift));
    companyLiftNet = companyLift;
  }

  const reference = referenceFor(createdAt);
  const clientName = `${pick(FIRST)} ${pick(LAST)}`;
  const clientCity = pick(CITIES);
  const clientPhoneNational = String(500000000 + rand(99999999)).slice(0, 9);
  const clientPhone = clientPhoneNational;
  const clientPhoneE164 = `966${clientPhoneNational}`;

  const insertRes = await conn.query(
    `INSERT INTO orders
     (reference, type, status, country_id, currency_code, merchant_id, merchant_key,
      fee_profile_id, stock_managed, finance_managed, epoch,
      client_name, client_phone, client_phone_code, client_phone_e164, client_city,
      primary_total, lift_total, grand_total, primary_cost_total, lift_cost_total, free_gift_cost,
      delivery_fee, rto_fee, callcenter_fee, lift_split_bp,
      marketer_primary_net, marketer_lift_net, company_lift_net, cancel_reason_id,
      confirmed_at, stock_applied_at, finance_settled_at, delivered_at, cancelled_at, returned_at, closed_at,
      created_at, updated_at)
     VALUES (?,?,?,?,?,?,0,
             NULL, 1, 1, 1,
             ?,?,'966',?,?,
             ?,?,?,?,?,0,
             ?,?,?,5000,
             ?,?,?,?,
             ?,?,?,?,?,?,?,
             ?,?)`,
    [
      reference,
      'drop_shipping',
      effectiveStatus,
      COUNTRY_ID,
      CURRENCY,
      merchant,
      clientName,
      clientPhone,
      clientPhoneE164,
      clientCity,
      primaryTotal,
      liftTotal,
      grandTotal,
      primaryCostTotal,
      liftCostTotal,
      snapDeliveryFee,
      snapRtoFee,
      snapCallcenterFee,
      marketerPrimaryNet,
      marketerLiftNet,
      companyLiftNet,
      cancelReasonId,
      confirmedAt,
      stockAppliedAt,
      financeSettledAt,
      deliveredAt,
      cancelledAt,
      returnedAt,
      closedAt,
      createdAt,
      updatedAt,
    ],
  );
  const orderId = insertRes.insertId;

  // Items.
  await conn.query(
    `INSERT INTO order_items (order_id, sku_id, product_id, kind, merchant_key, qty, unit_cost, unit_price, line_total)
     VALUES (?,?,?, 'primary', 0, ?, ?, NULL, 0)`,
    [orderId, sku.id, sku.productId, qty, unitCost],
  );
  if (hasUpsell) {
    await conn.query(
      `INSERT INTO order_items (order_id, sku_id, product_id, kind, merchant_key, qty, unit_cost, unit_price, line_total)
       VALUES (?,?,?, 'up_sell', 0, ?, ?, ?, ?)`,
      [
        orderId,
        sku.id,
        sku.productId,
        upsellQty,
        unitCost,
        upsellUnitPrice,
        money(upsellUnitPrice * upsellQty),
      ],
    );
  }

  // A call attempt or two for anything the call centre actually touched.
  if (effectiveStatus !== 'pending') {
    const attempts = 1 + rand(effectiveStatus === 'no_answer' ? 4 : 2);
    for (let a = 0; a < attempts; a++) {
      const result =
        effectiveStatus === 'no_answer'
          ? 'no_answer'
          : a === attempts - 1
            ? 'answered'
            : 'no_answer';
      await conn.query(
        `INSERT INTO order_contacts (order_id, epoch, channel, result, occurred_at)
         VALUES (?, 1, 'phone', ?, ?)`,
        [orderId, result, addHours(createdAt, a * 3 + Math.random())],
      );
    }
    await conn.query(
      'UPDATE orders SET call_attempts = ?, no_answer_streak = ? WHERE id = ?',
      [attempts, effectiveStatus === 'no_answer' ? attempts : 0, orderId],
    );
  }

  // Stock move + phase, mirroring OrderApplyService (only if stock actually moved).
  if (stockTaken > 0) {
    await conn.query(
      `INSERT INTO order_stock_moves (order_id, epoch, sku_id, qty, reason, created_at) VALUES (?,1,?,?,'confirm',?)`,
      [orderId, sku.id, -stockTaken, stockAppliedAt],
    );
    await conn.query(
      `INSERT INTO order_phase_applied (order_id, epoch, phase, applied_at) VALUES (?,1,'stock',?)`,
      [orderId, stockAppliedAt],
    );
    if (isReturned) {
      await conn.query(
        'UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock + ?, s.virtual_stock = s.virtual_stock + ?, l.stock = l.stock + ? WHERE s.id = ?',
        [stockTaken, stockTaken, stockTaken, sku.id],
      );
      await conn.query(
        `INSERT INTO order_stock_moves (order_id, epoch, sku_id, qty, reason, created_at) VALUES (?,1,?,?,'return',?)`,
        [orderId, sku.id, stockTaken, returnedAt],
      );
    }
  }

  // Finance settlement ledger, only at the real billing point (delivered/returned).
  if (isDelivered) {
    await conn.query(
      `INSERT INTO order_phase_applied (order_id, epoch, phase, applied_at) VALUES (?,1,'finance',?)`,
      [orderId, deliveredAt],
    );
    const ledgerRows = [];
    if (marketerPrimaryNet !== 0)
      ledgerRows.push(['marketer_primary', merchant, marketerPrimaryNet]);
    if (marketerLiftNet !== 0)
      ledgerRows.push(['marketer_lift', merchant, marketerLiftNet]);
    if (companyLiftNet !== 0)
      ledgerRows.push(['company_lift', null, companyLiftNet]);
    for (const [account, userId, amount] of ledgerRows) {
      await conn.query(
        `INSERT INTO order_ledger (order_id, epoch, user_id, account, amount, base_amount, reason, created_at)
         VALUES (?,1,?,?,?,?, 'settle', ?)`,
        [orderId, userId, account, amount, amount, deliveredAt],
      );
    }
  } else if (isReturned && snapRtoFee > 0) {
    await conn.query(
      `INSERT INTO order_phase_applied (order_id, epoch, phase, applied_at) VALUES (?,1,'finance',?)`,
      [orderId, returnedAt],
    );
    await conn.query(
      `INSERT INTO order_ledger (order_id, epoch, user_id, account, amount, base_amount, reason, created_at) VALUES (?,1,?,'fees',?,?,'settle',?)`,
      [orderId, merchant, -snapRtoFee, -snapRtoFee, returnedAt],
    );
    await conn.query(
      `INSERT INTO order_ledger (order_id, epoch, user_id, account, amount, base_amount, reason, created_at) VALUES (?,1,NULL,'fees',?,?,'settle',?)`,
      [orderId, snapRtoFee, snapRtoFee, returnedAt],
    );
  }

  return {
    id: orderId.toString(),
    reference,
    status: effectiveStatus,
    // mariadb returns BIGINT columns (product_skus.id) as JS BigInt, which
    // JSON.stringify cannot serialize — cast to Number (SKU ids are small).
    stockDeductions:
      stockTaken > 0 && !isReturned
        ? [{ skuId: Number(sku.id), qty: stockTaken }]
        : [],
  };
}

async function undo(conn) {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  } catch {
    console.log(`No manifest at ${MANIFEST_PATH} — nothing to undo.`);
    return;
  }
  const ids = manifest.orders.map((o) => o.id);
  if (ids.length === 0) {
    console.log('Manifest has no orders. Nothing to undo.');
    return;
  }
  console.log(`Undoing ${ids.length} orders from run at ${manifest.runAt}...`);

  // Restore stock this run took and never gave back.
  const outstanding = new Map();
  for (const o of manifest.orders) {
    for (const d of o.stockDeductions ?? []) {
      outstanding.set(d.skuId, (outstanding.get(d.skuId) ?? 0) + d.qty);
    }
  }
  for (const [skuId, qty] of outstanding) {
    await conn.query(
      'UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock + ?, s.virtual_stock = s.virtual_stock + ?, l.stock = l.stock + ? WHERE s.id = ?',
      [qty, qty, qty, skuId],
    );
  }
  console.log(`Stock restored for ${outstanding.size} SKUs.`);

  const chunk = 500;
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
    await conn.query(`DELETE FROM orders WHERE id IN (${ph})`, batch);
    await conn.commit();
    console.log(`Removed ${Math.min(i + chunk, ids.length)}/${ids.length}.`);
  }

  await writeFile(
    MANIFEST_PATH,
    toJson({
      runAt: manifest.runAt,
      merchantId: manifest.merchantId,
      orders: [],
    }),
  );
  console.log('Undo complete.');
}

/**
 * Recovery path for when the manifest cannot be trusted (e.g. this script
 * crashed writing it, after a day's orders had already committed — exactly
 * what stranded 122 orders on 2026-08-16). Rebuilds the "what did this script
 * insert" answer from the DATABASE ITSELF instead of the manifest: every
 * order under `--merchant` (default 34) IS this script's output, because that
 * id is a dedicated seed/test account and nothing else writes orders for it.
 *
 * Computes outstanding stock the same way `undo` does, but from
 * `order_stock_moves` (SUM(qty) per SKU; negative = still taken) rather than
 * from manifest entries, then deletes every row exactly like `undo`.
 *
 * NOT run automatically — only via `--reconcile`, and only sensible if you
 * are certain `--merchant` is seed-only. If it is ever used for a real
 * merchant too, do not run this.
 */
async function reconcile(conn, merchant) {
  const orders = await conn.query(
    'SELECT id FROM orders WHERE merchant_id = ?',
    [merchant],
  );
  const ids = orders.map((o) => o.id);
  if (ids.length === 0) {
    console.log(
      `No orders found for merchant ${merchant}. Nothing to reconcile.`,
    );
    return;
  }
  console.log(
    `Found ${ids.length} orders for merchant ${merchant}. Reconciling assumes ALL of them are this script's output (merchant ${merchant} is a seed-only account) — every one of them will be DELETED and any outstanding stock restored.`,
  );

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
    await conn.query(`DELETE FROM orders WHERE id IN (${ph})`, batch);
    await conn.commit();
    console.log(`Removed ${Math.min(i + chunk, ids.length)}/${ids.length}.`);
  }

  // Clear any manifest too, so a later --undo doesn't try to act on rows that
  // no longer exist.
  await writeFile(
    MANIFEST_PATH,
    toJson({ runAt: null, merchantId: merchant.toString(), orders: [] }),
  );
  console.log('Reconcile complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
