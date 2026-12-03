/**
 * Demo-data builder.
 *
 * Builds a COMPLETE, self-contained demo database (schema + ~90 days of synthetic
 * orders, users, agents, merchants, stock, wallet money and analytics inputs) on a
 * THROWAWAY MySQL instance and dumps it to ONE importable .sql file, so a developer
 * can look at how the platform behaves without ever receiving a live database.
 *
 *   node scripts/demo-data/build.mjs                 # defaults: 90 days, ~6000 orders
 *   node scripts/demo-data/build.mjs --days=60 --orders=3000 --seed=7
 *
 * SAFETY — this script never reads backend/.env and never touches DATABASE_URL.
 * It talks only to a scratch MySQL you start yourself (default 127.0.0.1:3399, user
 * root, no password) and refuses to run if that server holds any schema other than
 * `clickshare_demo` (so it cannot be pointed at a real database by accident).
 *
 * Source of the schema: scripts/demo-data/schema-base.sql (the table definitions as of
 * migration 072, extracted once from a local backup — see extract-ddl.mjs) plus every
 * prisma/catalog/migrations/*.sql above 072, applied in order. Public reference data
 * (categories, reasons, SA/BH/QA cities and areas) is replayed from the repo's own
 * seed migrations. Everything else is invented here.
 */
import mariadb from 'mariadb';
import argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeRng, insertMany, round2, DAY, HOUR, uuid } from './lib.mjs';
import {
  COUNTRIES, EXTRA_GEO, CITY_WEIGHT_HINTS, GULF_MALE, GULF_FEMALE, GULF_LAST, EG_MALE, EG_FEMALE, EG_LAST,
  STORES, BANKS, PRODUCTS, WHOLESALE_PRODUCTS,
} from './pools.mjs';
import { simulate } from './simulate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.join(HERE, '..', '..');
const REPO = path.join(BACKEND, '..');
const MIGRATIONS = path.join(BACKEND, 'prisma', 'catalog', 'migrations');
const arg = (name, def) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : def;
};

const DB = 'clickshare_demo';
const PORT = Number(arg('port', '3399'));
const DAYS = Number(arg('days', '90'));
const ORDERS = Number(arg('orders', '6000'));
const SEED = Number(arg('seed', '20261020'));
const ASOF = arg('asof') ? new Date(arg('asof')) : new Date();
const MYSQLDUMP = arg('mysqldump', 'C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysqldump.exe');
const OUT_DIR = path.join(REPO, 'docs', 'demo-data');
const OUT_SQL = path.join(OUT_DIR, 'clickshare-demo.sql');
const PASSWORD = 'Demo@12345';

const rng = makeRng(SEED);
const asOf = new Date(Math.floor(ASOF.getTime() / 60000) * 60000);
const start = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate()) - (DAYS - 1) * DAY);
const log = (...a) => console.log(...a);

// ── connect + guard ─────────────────────────────────────────────────────────
const conn = await mariadb.createConnection({
  host: '127.0.0.1', port: PORT, user: 'root', password: '', multipleStatements: true,
  charset: 'utf8mb4', allowPublicKeyRetrieval: true, connectTimeout: 5000,
});
const schemas = (await conn.query(`SELECT SCHEMA_NAME s FROM information_schema.SCHEMATA WHERE SCHEMA_NAME NOT IN ('mysql','sys','information_schema','performance_schema')`)).map((r) => r.s);
const foreign = schemas.filter((s) => s !== DB);
if (foreign.length) {
  console.error(`Refusing to run: this server also holds ${foreign.join(', ')}. The builder only runs against a scratch MySQL that contains nothing but ${DB}.`);
  process.exit(1);
}
await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
await conn.query(`USE \`${DB}\``);
await conn.query(`SET time_zone = '+00:00'`);
await conn.query(`SET SESSION max_allowed_packet = 67108864`).catch(() => {});

// ── schema ──────────────────────────────────────────────────────────────────
log('schema…');
await conn.query(readFileSync(path.join(HERE, 'schema-base.sql'), 'utf8'));
const migrationFiles = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const post072 = migrationFiles.filter((f) => parseInt(f.slice(0, 3), 10) > 72);
for (const f of post072) {
  await conn.query(readFileSync(path.join(MIGRATIONS, f), 'utf8'));
}
log(`  base (≤072) + ${post072.length} migrations (${post072[0]} … ${post072[post072.length - 1]})`);

// ── reference data replayed from the repo's own seed migrations ─────────────
log('reference data…');
const country = (c) => [c.id, c.ar, c.en, c.ru, c.code, c.phone, c.cur, c.cur, c.rate, asOf, `/flags/${c.code.toLowerCase()}.svg`, null, 1, c.id * 10, 0];
await insertMany(conn, 'countries', ['id', 'name_ar', 'name_en', 'name_ru', 'code', 'phone_code', 'currency_code', 'currency_symbol', 'exchange_rate', 'rate_updated_at', 'flag_svg', 'image', 'active', 'sort_order', 'products_count'], COUNTRIES.map(country));
await conn.query(readFileSync(path.join(MIGRATIONS, '003_restore_categories_data.sql'), 'utf8'));
const reasonsSql = readFileSync(path.join(MIGRATIONS, '016_orders.sql'), 'utf8').match(/INSERT IGNORE INTO `reasons`[\s\S]*?;\n/);
if (!reasonsSql) throw new Error('could not find the reasons seed in 016_orders.sql');
await conn.query(reasonsSql[0]);
await conn.query(readFileSync(path.join(MIGRATIONS, '019_geo_seed.sql'), 'utf8'));

// extra cities for AE / KW / EG (the repo's geo seed covers SA, BH, QA)
{
  const cities = [], areas = [];
  let cid = 2001, aid = 20001;
  for (const [countryId, list] of Object.entries(EXTRA_GEO)) {
    for (const [en, ar, , aEn, aAr] of list) {
      cities.push([cid, Number(countryId), en, ar]);
      aEn.forEach((n, i) => areas.push([aid++, cid, n, aAr[i]]));
      cid++;
    }
  }
  await insertMany(conn, 'cities', ['id', 'country_id', 'name_en', 'name_ar'], cities);
  await insertMany(conn, 'areas', ['id', 'city_id', 'name_en', 'name_ar'], areas);
}

// geo per country, weighted toward the big cities
for (const c of COUNTRIES) {
  const rows = await conn.query(
    `SELECT c.id, c.name_en, c.name_ar, (SELECT COUNT(*) FROM areas a WHERE a.city_id = c.id) AS ac FROM cities c WHERE c.country_id = ?`, [c.id],
  );
  const extra = EXTRA_GEO[c.id];
  const chosen = [];
  for (const r of rows) {
    let w = null;
    if (extra) {
      const hit = extra.find((e) => e[0] === r.name_en);
      w = hit ? hit[2] : null;
    } else {
      const hint = CITY_WEIGHT_HINTS.find(([re]) => re.test(r.name_en));
      w = hint ? hint[1] : null;
    }
    chosen.push({ ...r, ac: Number(r.ac), w });
  }
  const hinted = chosen.filter((r) => r.w !== null);
  const rest = extra ? [] : chosen.filter((r) => r.w === null && r.ac > 0).sort((a, b) => b.ac - a.ac).slice(0, hinted.length ? 30 : 20).map((r) => ({ ...r, w: 0.7 }));
  c.geo = [...hinted, ...rest];
  for (const city of c.geo) {
    city.areas = (await conn.query(`SELECT id, name_en, name_ar FROM areas WHERE city_id = ? ORDER BY id LIMIT 40`, [city.id]));
  }
  if (c.w > 0 && c.geo.length === 0) throw new Error(`no cities for country ${c.code}`);
}

// ── roles & permissions (from the repo's own vocabulary) ─────────────────────
log('roles & permissions…');
const { PERMISSIONS } = await import(pathToFileURL(path.join(BACKEND, 'prisma', 'permissions.mjs')).href);
const { ROLES } = await import(pathToFileURL(path.join(BACKEND, 'prisma', 'roles.mjs')).href);
const permId = new Map(PERMISSIONS.map(([k], i) => [k, i + 1]));
const roleId = new Map(ROLES.map((r, i) => [r.key, i + 1]));
await insertMany(conn, 'permissions', ['id', 'key', 'group', 'description', 'created_at', 'updated_at'], PERMISSIONS.map(([k, g], i) => [i + 1, k, g, null, start, start]));
await insertMany(conn, 'roles', ['id', 'name', 'key', 'scope', 'description', 'is_system', 'created_at', 'updated_at'], ROLES.map((r, i) => [i + 1, r.name, r.key, r.scope, r.description ?? null, 1, start, start]));
const rp = [];
for (const r of ROLES) for (const k of r.permissions) if (permId.has(k)) rp.push([roleId.get(r.key), permId.get(k)]);
await insertMany(conn, 'role_permissions', ['role_id', 'permission_id'], rp, 500);

await insertMany(conn, 'app_settings', ['id', 'key', 'value', 'description', 'created_at', 'updated_at'], [
  [1, 'debug_mode', 'false', 'When ON, API errors include full developer detail.', start, start],
  [2, 'diagnostics_mode', 'false', 'When ON, the frontend console prints performance & status telemetry.', start, start],
  [3, 'perf_log_mode', 'false', 'When ON, every GraphQL operation and page load is persisted to the performance logs.', start, start],
]);

// ── users ───────────────────────────────────────────────────────────────────
log('users…');
const passwordHash = await argon2.hash(PASSWORD);
const usedEmails = new Set();
const personName = (egypt = false) => {
  const male = rng.chance(0.6);
  const first = rng.pick(egypt ? (male ? EG_MALE : EG_FEMALE) : (male ? GULF_MALE : GULF_FEMALE));
  const last = rng.pick(egypt ? EG_LAST : GULF_LAST);
  return { first: first[0], last: last[0] };
};
const phoneFor = (c) => '+' + c.phone + c.mobile[0] + String(rng.int(0, 10 ** (c.nat - c.mobile[0].length) - 1)).padStart(c.nat - c.mobile[0].length, '0');
const cById = new Map(COUNTRIES.map((c) => [c.id, c]));
const cByCode = new Map(COUNTRIES.map((c) => [c.code, c]));

const STAFF = [
  ['developer', 'developer'], ['super-admin', 'superadmin'], ['admin', 'admin'], ['moderation', 'moderator'],
  ['supervisor', 'supervisor1'], ['supervisor', 'supervisor2'],
  ...Array.from({ length: 8 }, (_, i) => ['agent', `agent${i + 1}`]),
  ['marketing', 'marketing'], ['staff', 'staff'],
];
const users = []; // {id, role, email, first, last, country, createdAt}
const mkUser = (role, local, countryCode, createdAt, extra = {}) => {
  const c = cByCode.get(countryCode);
  const n = personName(countryCode === 'EG');
  const email = `${local}@demo.clickshare.test`;
  if (usedEmails.has(email)) throw new Error(`duplicate ${email}`);
  usedEmails.add(email);
  const u = { id: users.length + 1, role, email, username: local, first: n.first, last: n.last, country: c, phone: phoneFor(c), createdAt, ...extra };
  users.push(u);
  return u;
};
for (const [role, local] of STAFF) mkUser(role, local, 'SA', new Date(asOf.getTime() - (130 + rng.int(0, 200)) * DAY));

const MERCH_WEIGHT = [100, 85, 70, 55, 45, 38, 30, 24, 20, 16, 13, 10, 8, 6];
const MERCH_QUALITY = [0.8, 0.9, 1.0, 0.85, 1.1, 1.3, 0.95, 1.0, 1.4, 0.9, 1.2, 1.0, 0.8, 1.5];
const MERCH_COUNTRY_PLAN = [['SA'], ['SA', 'AE'], ['SA'], ['AE', 'SA'], ['SA', 'KW'], ['KW', 'SA'], ['SA', 'AE'], ['EG', 'SA'], ['AE'], ['SA', 'QA'], ['QA', 'AE'], ['SA', 'BH'], ['EG'], ['SA', 'AE']];
const NEW_MERCHANT_DAY = { 11: 12, 12: 38, 13: 62 }; // index → day of the window they joined
const WH_IDX = [2, 6, 9]; // merchants who keep their own (wholesale) stock → call-center / logistic orders
const merchants = [];
for (let i = 0; i < 14; i++) {
  const cc = MERCH_COUNTRY_PLAN[i];
  const first = cc[0];
  const joinedMs = NEW_MERCHANT_DAY[i] !== undefined ? start.getTime() + NEW_MERCHANT_DAY[i] * DAY : asOf.getTime() - (100 + rng.int(0, 300)) * DAY;
  const u = mkUser('merchant', `merchant${i + 1}`, first, new Date(joinedMs));
  const cats = [rng.int(1, 10), rng.int(1, 10)];
  merchants.push({
    id: u.id, user: u, label: `${u.first} ${u.last} (merchant)`, createdAt: u.createdAt, weight: MERCH_WEIGHT[i], quality: MERCH_QUALITY[i],
    cats, countries: cc.map((code) => cByCode.get(code).id), store: STORES[i], wholesale: null,
  });
}
const WH_MERCHANTS = WH_IDX.map((i) => merchants[i]);
const accountManagers = users.filter((u) => ['admin', 'supervisor'].includes(u.role));

await insertMany(conn, 'users',
  ['id', 'first_name', 'last_name', 'username', 'email', 'email_verified_at', 'phone', 'account_manager_id', 'phone_verified_at', 'country_code', 'password', 'status', 'active', 'two_factor_email', 'avatar', 'banner', 'role_id', 'created_at', 'updated_at', 'referred_by', 'timezone'],
  users.map((u) => [
    u.id, u.first, u.last, u.username, u.email, u.createdAt, u.phone,
    u.role === 'merchant' ? rng.pick(accountManagers).id : null, u.createdAt, u.country.code, passwordHash, 'active', 1, 0, null, null,
    roleId.get(u.role), u.createdAt, u.createdAt, null, u.country.tz,
  ]),
);
await insertMany(conn, 'user_roles', ['user_id', 'role_id', 'assigned_by', 'created_at'], users.map((u) => [u.id, roleId.get(u.role), 1, u.createdAt]));
await insertMany(conn, 'user_profiles', ['user_id', 'store_name', 'dropshipping_experience', 'main_concern', 'created_at', 'updated_at'],
  merchants.map((m) => [m.id, m.store, rng.pick(['beginner', 'intermediate', 'experienced']), rng.pick(['Finding winning products', 'Delivery speed', 'Return rate', 'Cash collection time', 'Scaling ads profitably']), m.createdAt, m.createdAt]));

const agentUsers = users.filter((u) => u.role === 'agent');
const AG_W = [1.4, 1.2, 1.1, 1, 1, 0.9, 0.8, 0.6];
const AG_SKILL = [1.12, 1.05, 1.0, 1.0, 0.95, 0.92, 0.88, 0.82];
const agents = agentUsers.map((u, i) => ({ id: u.id, weight: AG_W[i], skill: AG_SKILL[i], label: `${u.first} ${u.last} (agent)` }));
const adminId = users.find((u) => u.role === 'admin').id;

// bank accounts
const bankRows = [];
const bankByMerchant = new Map();
for (const m of merchants) {
  const cc = cById.get(m.countries[0]).code;
  const list = BANKS[cc] ?? BANKS.SA;
  const n = rng.chance(0.4) ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const id = bankRows.length + 1;
    const digits = (len) => Array.from({ length: len }, () => rng.int(0, 9)).join('');
    bankRows.push([id, m.id, list[(k + id) % list.length], JSON.stringify([{ key: 'IBAN', value: `${cc}${digits(2)}${digits(20)}` }]), `${m.user.first} ${m.user.last}`, cc, k === 0 ? 1 : 0, adminId, m.createdAt, m.createdAt]);
    if (k === 0) bankByMerchant.set(m.id, { id, name: list[(k + id) % list.length], fields: bankRows[bankRows.length - 1][3] });
  }
}
await insertMany(conn, 'merchant_bank_account', ['id', 'user_id', 'bank_name', 'fields', 'holder_name', 'country_code', 'is_primary', 'created_by', 'created_at', 'updated_at'], bankRows);

// ── fees, margins, profiles, traders ─────────────────────────────────────────
await insertMany(conn, 'country_fees', ['country_id', 'delivery_fee', 'rto_fee', 'callcenter_fee', 'markup_min_bp', 'markup_max_bp', 'active'], COUNTRIES.map((c) => [c.id, c.fees.del, c.fees.rto, c.fees.cc, 22000, 27000, 1]));
await insertMany(conn, 'margin_profiles', ['country_id', 'merchant_profit', 'system_fee', 'auto_uplift'], COUNTRIES.map((c) => [c.id, c.margin[0], c.margin[1], c.margin[2]]));
await insertMany(conn, 'profile_fees', ['id', 'name', 'country_id', 'operation', 'payment', 'inventory', 'public', 'details'], [
  [1, 'Call Center — Standard (SA)', 1, 'call_center', 0, 0, 1, JSON.stringify({ call_center: { 'order.confirmed': '12.00', 'contact.call': '2.00' } })],
  [2, 'Logistics — Standard (SA)', 1, 'logistic', 0, 1, 1, JSON.stringify({ logistic: { 'order.delivered': '15.00' } })],
]);
const TRADERS = [{ id: 1, name: 'Gulf Source Trading', code: '17' }, { id: 2, name: 'Eastline Supply', code: '21' }];
await insertMany(conn, 'traders', ['id', 'name', 'code', 'active'], TRADERS.map((t) => [t.id, t.name, t.code, 1]));

// exchange rates: EGP drifts weekly, the rest are pegged
{
  const eg = cByCode.get('EG');
  const weeks = Math.ceil(DAYS / 7) + 1;
  const series = [];
  let r = 47.9;
  for (let w = 0; w < weeks; w++) { r = round2(r + 0.05 + (rng.next() - 0.35) * 0.25); series.push(r); }
  eg.rateAt = (ts) => series[Math.min(series.length - 1, Math.max(0, Math.floor((ts - start.getTime()) / (7 * DAY))))];
  eg.rate = series[series.length - 1];
  const hist = [];
  for (let w = 1; w < series.length; w++) {
    if (series[w] !== series[w - 1]) hist.push([eg.id, 'EGP', series[w - 1], series[w], 'auto', 'open.er-api.com', null, new Date(start.getTime() + w * 7 * DAY + 2 * HOUR)]);
  }
  await insertMany(conn, 'exchange_rate_history', ['country_id', 'currency_code', 'old_rate', 'new_rate', 'source', 'provider', 'changed_by', 'changed_at'], hist.filter((h) => h[7] <= asOf));
  await conn.query(`UPDATE countries SET exchange_rate = ?, rate_updated_at = ? WHERE id = ?`, [eg.rate, asOf, eg.id]);
}

// ── catalog ─────────────────────────────────────────────────────────────────
log('catalog…');
const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const SELL_COUNTRIES = COUNTRIES.filter((c) => ['SA', 'AE', 'KW', 'QA', 'BH', 'EG'].includes(c.code));
const productRows = [], offerRows = [], listRows = [], skuRows = [];
const products = [];
const skuObjs = [];
let listId = 0, skuId = 0, offerId = 0;
const sku_stock_target = () => rng.wpick([
  [() => rng.int(60, 900), 62], [() => rng.int(16, 30), 12], [() => rng.int(1, 15), 12], [() => 0, 4], [() => rng.int(1500, 4000), 6], [() => rng.int(31, 59), 4],
])();
const bandOf = (n) => (n <= 0 ? 'out' : n <= 15 ? 'critical' : n <= 30 ? 'low' : 'ok');
const COLOR_AR = { pink: 'وردي', white: 'أبيض', green: 'أخضر', black: 'أسود', silver: 'فضي', 'rose gold': 'ذهبي وردي', blue: 'أزرق', purple: 'بنفسجي', brown: 'بني', beige: 'بيج', red: 'أحمر' };
const COLOR_HEX = { pink: '#f8a5c2', white: '#ffffff', green: '#2ecc71', black: '#111111', silver: '#c0c0c0', 'rose gold': '#b76e79', blue: '#3b82f6', purple: '#8e44ad', brown: '#7b4a2b', beige: '#d9c3a0', red: '#dc2626' };
/** varieties[] → { groupKey, json (products.varieties), values:[{v,label}] } */
const varietyDef = (vals) => {
  if (!vals) return null;
  const isSize = vals.every((x) => /^(\d|XS$|S$|M$|L$|XL$|XXL$)/i.test(x) || /inch/i.test(x));
  const key = isSize ? 'size' : 'color';
  const values = vals.map((x) => ({ v: x.toLowerCase(), label: { en: x, ar: COLOR_AR[x.toLowerCase()] ?? x }, ...(isSize ? {} : { hex: COLOR_HEX[x.toLowerCase()] }) }));
  return { key, values, json: JSON.stringify([{ key, label: { en: isSize ? 'Size' : 'Color', ar: isSize ? 'المقاس' : 'اللون' }, values }]) };
};
const REJECT = { 33: 'moderator_approval', 34: 'admin_approval', 35: 'rejected_callcenter' };
const RISK_BY_CAT = { 1: 1.0, 2: 1.35, 3: 0.9, 4: 1.1, 5: 0.9, 6: 1.0, 7: 0.8, 8: 0.95, 9: 1.1, 10: 0.9 };
const ALL = [
  ...PRODUCTS.map((p, i) => ({ title: p[0], ar: p[1], cat: p[2], usd: p[3], pop: p[4], varieties: p[5] ?? null, owner: null, idx: i })),
  ...WHOLESALE_PRODUCTS.map((p, i) => ({ title: p[0], ar: p[1], cat: p[2], usd: p[3], pop: 3, varieties: null, owner: WH_MERCHANTS[p[4]], idx: PRODUCTS.length + i })),
];
for (const p of ALL) {
  const id = p.idx + 1;
  const status = p.owner ? 'accepted_admin' : (REJECT[p.idx] ?? 'accepted_admin');
  const createdAt = p.owner ? new Date(asOf.getTime() - 120 * DAY)
    : p.idx < 26 ? new Date(asOf.getTime() - rng.int(110, 300) * DAY)
      : p.idx < 33 ? new Date(start.getTime() + rng.int(5, Math.max(6, DAYS - 20)) * DAY)
        : new Date(asOf.getTime() - rng.int(1, 5) * DAY);
  const vdef = varietyDef(p.varieties);
  productRows.push([
    id, p.ar, p.title, p.title, `${slug(p.title)}-${id}`,
    `<p>${p.ar}</p><p>منتج عالي الجودة مع إمكانية الدفع عند الاستلام وتوصيل سريع.</p>`,
    `<p>${p.title}. High-quality product, cash on delivery, fast shipping.</p>`,
    `<p>${p.title}. High-quality product, cash on delivery, fast shipping.</p>`,
    status, p.owner ? 0 : 1, p.owner ? 1 : 0, 1, 1, p.owner ? p.owner.id : null, p.cat, `P-${String(id).padStart(4, '0')}`,
    p.title.toLowerCase().split(' ').join(', '), vdef ? vdef.json : null, p.idx, createdAt,
  ]);
  const prod = {
    id, catId: p.cat, popularity: p.pop, createdAt, status, risk: round2((RISK_BY_CAT[p.cat] ?? 1) * (0.85 + rng.next() * 0.35)),
    byCountry: new Map(), wholesale: !!p.owner,
  };
  products.push(prod);
  const offerCountries = p.owner ? [cById.get(1)] : SELL_COUNTRIES.filter((c) => c.code !== 'EG' || p.idx % 2 === 0);
  for (const c of offerCountries) {
    const costLocal = round2(p.usd * c.rate * (0.96 + rng.next() * 0.08));
    offerRows.push([++offerId, id, c.id, c.id, costLocal, round2(costLocal * 0.95), round2(costLocal * 1.1), round2(costLocal * 2.6), createdAt]);
    const varieties = p.varieties ?? [null];
    const list = [];
    varieties.forEach((v, vi) => {
      const code = p.owner ? `W${p.owner.id}-${id}${vi}` : `${c.code}-${TRADERS[p.idx % 2].code}-${id.toString(36).toUpperCase().padStart(2, '0')}${vi}`;
      const lid = ++listId;
      const sid = ++skuId;
      const stock = sku_stock_target();
      listRows.push({ lid, country: c.id, code, productId: id, ds: p.owner ? 0 : 1, services: p.owner ? 1 : 0, sid });
      const cost = round2(costLocal + (v && vi ? vi * 0.5 * (c.rate > 40 ? 10 : c.rate < 1 ? 0.05 : 1) : 0));
      const sku = { id: sid, productId: id, countryId: c.id, cost, consumed: 0, returned: 0, stock, listId: lid, merchantKey: p.owner ? p.owner.id : 0 };
      skuObjs.push(sku);
      list.push(sku);
      skuRows.push([
        sid, id, c.id, lid, v ? `${vdef.key}:${v.toLowerCase()}` : '', v ? JSON.stringify({ [vdef.key]: v.toLowerCase() }) : null, p.owner ? 'wholesale' : 'dropshipping',
        p.owner ? p.owner.id : null, p.owner ? null : TRADERS[p.idx % 2].id, sku.merchantKey, cost, stock, stock, bandOf(stock), 0, createdAt,
      ]);
    });
    prod.byCountry.set(c.id, list);
    if (p.owner) {
      p.owner.wholesale ??= { countryId: 1, skus: [] };
      p.owner.wholesale.skus.push(...list);
    }
  }
}
await insertMany(conn, 'products',
  ['id', 'title_ar', 'title_en', 'title_ru', 'slug', 'description_ar', 'description_en', 'description_ru', 'status', 'is_dropshipping', 'is_wholesale', 'show_price', 'show_request', 'owner_seller_id', 'category_id', 'code', 'keywords', 'varieties', 'sort_order', 'created_at'],
  productRows);
await insertMany(conn, 'product_country_offers',
  ['id', 'product_id', 'country_id', 'ships_from_country_id', 'default_trader_price', 'min_trader_price', 'max_trader_price', 'compare_at_price', 'created_at'], offerRows);
// physical SKUs first (sku_list), then the per-owner rows that reference them
await insertMany(conn, 'sku_list', ['id', 'country_id', 'code', 'product_id', 'is_dropshipping', 'is_services', 'stock'], listRows.map((l) => [l.lid, l.country, l.code, l.productId, l.ds, l.services, 0]));
await insertMany(conn, 'product_skus',
  ['id', 'product_id', 'country_id', 'sku_list_id', 'variety_key', 'variety_json', 'sale_type', 'merchant_id', 'trader_id', 'merchant_key', 'trader_price', 'stock', 'virtual_stock', 'stock_band', 'on_request', 'created_at'], skuRows);

// ── simulate the order book ─────────────────────────────────────────────────
log(`simulating ~${ORDERS} orders over ${DAYS} days…`);
const world = {
  rng, asOf, days: DAYS, total: ORDERS, countries: SELL_COUNTRIES.filter((c) => c.w > 0), merchants, agents, products: products.filter((p) => !p.wholesale),
  profiles: { callCenter: 1, logistic: 2 },
};
const sim = simulate(world);
log(`  ${sim.orders.length} orders, ${sim.items.length} items, ${sim.contacts.length} contacts, ${sim.customers.length} customers`);

// stock: each SKU's chosen figure is what is LEFT on the shelf today (opening stock is implied by the stock moves)
// physical total per sku_list = Σ owners' stock + a little unallocated for ~40 % of them
await conn.query(`UPDATE sku_list l SET l.stock = COALESCE((SELECT SUM(s.stock) FROM product_skus s WHERE s.sku_list_id = l.id), 0) + IF(MOD(l.id, 5) < 2, MOD(l.id * 7, 40), 0)`);

// clients
log('writing orders…');
const clientRows = sim.customers.filter((c) => c.orders > 0).map((c) => [
  c.id, c.e164, c.code, c.nat, c.alt, c.name, c.email, c.countryId, c.cityId, c.areaId, c.address, c.note, c.orders, c.lastOrderAt, c.createdAt, c.lastOrderAt,
]);
await insertMany(conn, 'clients', ['id', 'phone_e164', 'phone_code', 'phone_national', 'phone_alt', 'name', 'email', 'country_id', 'city_id', 'area_id', 'address', 'note', 'orders_count', 'last_order_at', 'created_at', 'updated_at'], clientRows);

const O = sim.orders;
await insertMany(conn, 'orders',
  ['id', 'reference', 'type', 'status', 'dispatch_stage', 'country_id', 'currency_code', 'exchange_rate', 'merchant_id', 'merchant_key', 'agent_id', 'assigned_at', 'fee_profile_id', 'stock_managed', 'finance_managed', 'epoch',
    'client_id', 'client_name', 'client_phone', 'client_phone_code', 'client_phone_e164', 'client_phone_alt', 'client_email', 'client_city_id', 'client_area_id', 'client_city', 'client_address', 'client_note',
    'primary_total', 'lift_total', 'grand_total', 'primary_cost_total', 'lift_cost_total', 'free_gift_cost', 'delivery_fee', 'rto_fee', 'callcenter_fee', 'lift_split_bp',
    'marketer_primary_net', 'marketer_lift_net', 'company_lift_net', 'projected_payout_base', 'call_attempts', 'no_answer_streak', 'cancel_reason_id', 'delayed_to',
    'stock_applied_at', 'finance_settled_at', 'payment', 'confirmed_at', 'delivered_at', 'cancelled_at', 'returned_at', 'closed_at', 'created_at', 'updated_at'],
  O.map((o) => [
    o.id, null, o.type, o.status, o.dispatchStage, o.country.id, o.currency, o.rate, o.merchantId, o.merchantKey, o.agentId, o.assignedAt, o.feeProfileId, o.stockManaged, o.financeManaged, 1,
    o.cust.id, o.cust.name, o.cust.nat, o.cust.code, o.cust.e164, o.cust.alt, o.cust.email, o.cust.cityId, o.cust.areaId, o.cust.cityName, o.cust.address, o.cust.note,
    o.primaryTotal, o.liftTotal, o.grandTotal, o.primaryCost, o.liftCost, 0, o.deliveryFee, o.rtoFee, o.callcenterFee, 5000,
    o.mPrimNet, o.mLiftNet, o.cLiftNet, o.projected, o.callAttempts, o.noAnswerStreak, o.cancelReasonId, o.delayedTo,
    o.stockAppliedAt, o.financeSettledAt, o.payment, o.confirmedAt, o.deliveredAt, o.cancelledAt, o.returnedAt, o.closedAt, o.createdAt, o.updatedAt,
  ]), 250);
await insertMany(conn, 'order_items', ['order_id', 'sku_id', 'product_id', 'kind', 'merchant_key', 'qty', 'unit_cost', 'unit_price', 'rate_bp', 'line_total', 'created_at', 'updated_at'],
  sim.items.map((i) => [i.orderId, i.skuId, i.productId, i.kind, i.merchantKey, i.qty, i.unitCost, i.unitPrice, 0, i.lineTotal, i.at, i.at]), 500);
await insertMany(conn, 'order_contacts', ['order_id', 'epoch', 'channel', 'result', 'note', 'occurred_at', 'agent_id', 'created_at'],
  sim.contacts.map((c) => [c.orderId, 1, c.channel, c.result, c.note, new Date(c.t), c.agent ? c.agent.id : null, new Date(c.t)]), 500);
await insertMany(conn, 'order_stock_moves', ['order_id', 'epoch', 'sku_id', 'qty', 'reason', 'actor_id', 'created_at'], sim.stockMoves.map((m) => [m.orderId, 1, m.skuId, m.qty, m.reason, m.actor, m.at]), 500);
await insertMany(conn, 'order_phase_applied', ['order_id', 'epoch', 'phase', 'actor_id', 'applied_at'], sim.phases.map((p) => [p.orderId, 1, p.phase, p.actor, p.at]), 500);
await insertMany(conn, 'order_ledger', ['order_id', 'epoch', 'user_id', 'account', 'amount', 'base_amount', 'reason', 'created_at'], sim.ledger.map((l) => [l.orderId, 1, l.userId, l.account, l.amount, l.base, 'settle', l.at]), 500);

// ── wallet: txns, rollup, journal, withdrawals ───────────────────────────────
log('wallet…');
{
  const orderById = new Map(O.map((o) => [o.id, o]));
  const events = []; // per merchant timeline
  const grouped = new Map();
  for (const l of sim.ledger) {
    if (l.userId === null) continue;
    const key = `${l.userId}:${l.orderId}`;
    const g = grouped.get(key) ?? { userId: l.userId, orderId: l.orderId, base: 0, src: 0, at: l.at };
    g.base = round2(g.base + l.base); g.src = round2(g.src + l.amount);
    grouped.set(key, g);
  }
  for (const g of grouped.values()) events.push({ t: g.at.getTime(), kind: 'order', ...g, cur: orderById.get(g.orderId).currency });

  const txns = [], journal = [], payments = [];
  let txnId = 0;
  const state = new Map(); // userId → {bal, local, cur, ver}
  const st = (u) => state.get(u) ?? (state.set(u, { bal: 0, local: 0, cur: null, ver: 0 }), state.get(u));
  const journalRow = (userId, event, delta, deltaSrc, cur, txnIdRef, orderId, note, actor, at) => {
    const s = st(userId);
    const before = s.bal;
    s.bal = round2(s.bal + delta);
    s.ver += 1;
    let local;
    if (s.bal === 0) local = 0;
    else if (s.local !== null && (s.cur === null || s.cur === cur || before === 0)) local = round2((before === 0 ? 0 : s.local) + deltaSrc);
    else if (before === 0) local = deltaSrc;
    else local = null;
    s.local = local; s.cur = cur;
    journal.push([userId, event, delta, s.bal, deltaSrc, local, cur, txnIdRef, orderId, orderId ? 1 : null, note, actor, at]);
    return { before, after: s.bal };
  };

  // payout triggers: each merchant withdraws roughly every two weeks once there is something to take
  for (const m of merchants) {
    const c = cById.get(m.countries[0]);
    let t = start.getTime() + (16 + rng.int(0, 10)) * DAY;
    while (t < asOf.getTime() - 3 * DAY) {
      events.push({ t: t + (6 + rng.next() * 30) * HOUR, kind: 'payout', userId: m.id, requestedAt: t, cur: c.cur, rate: c.rate });
      t += (12 + rng.int(0, 6)) * DAY;
    }
  }
  events.sort((a, b) => a.t - b.t);
  let payId = 0;
  for (const e of events) {
    const at = new Date(e.t);
    if (e.kind === 'order') {
      const id = ++txnId;
      txns.push([id, e.userId, 'order', e.orderId, 1, e.base, e.cur, e.src, 'approved', null, null, null, at]);
      journalRow(e.userId, 'order_settled', e.base, e.src, e.cur, id, e.orderId, null, null, at);
    } else {
      const s = st(e.userId);
      if (s.bal < 120) continue;
      const frac = 0.6 + rng.next() * 0.35;
      const base = Math.floor(s.bal * frac / 10) * 10;
      if (base < 100) continue;
      const src = round2(base * e.rate);
      const id = ++txnId;
      txns.push([id, e.userId, 'payout', null, null, -base, e.cur, -src, 'approved', `Withdrawal to bank account`, adminId, at, at]);
      const b = journalRow(e.userId, 'withdrawal', -base, -src, e.cur, id, null, 'Withdrawal to bank account', adminId, at);
      const bank = bankByMerchant.get(e.userId);
      payments.push([++payId, e.userId, 'withdrawal', bank.id, bank.name, bank.number, src, e.cur, base, round2(src / base), b.before, b.after, 'approved', 'merchant', id, 'Weekly withdrawal', e.userId, adminId, at, new Date(e.requestedAt)]);
    }
  }
  // a couple of requests still waiting for approval, and a rejected one
  const pendingFor = merchants.slice(4, 7);
  for (const m of pendingFor) {
    const s = st(m.id);
    if (s.bal < 150) continue;
    const c = cById.get(m.countries[0]);
    const base = Math.floor(s.bal * 0.5 / 10) * 10;
    const bank = bankByMerchant.get(m.id);
    payments.push([++payId, m.id, 'withdrawal', bank.id, bank.name, bank.number, round2(base * c.rate), c.cur, base, round2(c.rate), null, null, 'pending', 'merchant', null, 'Please process this week', m.id, null, null, new Date(asOf.getTime() - rng.int(1, 3) * DAY)]);
  }
  {
    const m = merchants[2]; const c = cById.get(m.countries[0]); const bank = bankByMerchant.get(m.id);
    payments.push([++payId, m.id, 'withdrawal', bank.id, bank.name, bank.number, round2(300 * c.rate), c.cur, 300, round2(c.rate), null, null, 'rejected', 'merchant', null, 'Bank details do not match the account holder', m.id, adminId, new Date(asOf.getTime() - 20 * DAY), new Date(asOf.getTime() - 21 * DAY)]);
  }

  await insertMany(conn, 'wallet_txn', ['id', 'user_id', 'kind', 'order_id', 'epoch', 'gross_base', 'currency_code', 'gross_src', 'status', 'note', 'decided_by', 'decided_at', 'created_at'], txns, 500);
  await insertMany(conn, 'wallet_journal', ['user_id', 'event', 'delta_base', 'balance_after_base', 'delta_src', 'balance_after_src', 'currency_code', 'wallet_txn_id', 'order_id', 'epoch', 'note', 'actor_id', 'created_at'], journal, 500);
  await insertMany(conn, 'wallet_invoice_payment', ['id', 'user_id', 'direction', 'bank_account_id', 'bank_name_snap', 'fields_snap', 'amount_src', 'currency_code', 'amount_base', 'blended_rate', 'balance_before_base', 'balance_after_base', 'status', 'source', 'wallet_txn_id', 'note', 'created_by', 'decided_by', 'decided_at', 'created_at'], payments);
  await insertMany(conn, 'wallet_rollup', ['user_id', 'pending_base', 'withdrawn_base', 'ver'], [...state].map(([u, s]) => [u, 0, s.bal, s.ver]));
}

// ── activity log ────────────────────────────────────────────────────────────
log('activity log…');
{
  const rows = [];
  const ip = () => `${rng.int(11, 223)}.${rng.int(0, 255)}.${rng.int(0, 255)}.${rng.int(1, 254)}`;
  for (const a of sim.activity) {
    rows.push([uuid(rng), a.at, a.actorId, a.actorLabel, a.action, 'order', String(a.orderId), `#${a.orderId}`, a.summary, null, a.actorId ? ip() : null, uuid(rng)]);
  }
  for (const p of ALL) rows.push([uuid(rng), products[p.idx].createdAt, adminId, 'Admin', 'product.created', 'product', String(p.idx + 1), p.title, `Product "${p.title}" created`, null, ip(), uuid(rng)]);
  for (const u of users) rows.push([uuid(rng), u.createdAt, 1, 'Developer', 'user.created', 'user', String(u.id), u.email, `User ${u.email} created`, null, ip(), uuid(rng)]);
  rows.sort((a, b) => a[1] - b[1]);
  await insertMany(conn, 'activity_log', ['event_id', 'occurred_at', 'actor_id', 'actor_label', 'action', 'entity_type', 'entity_id', 'entity_label', 'summary', 'diff_json', 'ip', 'request_id'],
    rows.filter((r) => r[1] <= asOf), 500);
}

// ── denormalised counters + the 074 money rollup ─────────────────────────────
log('rollups…');
await conn.query(`UPDATE product_country_offers o SET
  sku_count = (SELECT COUNT(*) FROM product_skus s WHERE s.product_id = o.product_id AND s.country_id = o.country_id),
  available_units = (SELECT COALESCE(SUM(s.stock), 0) FROM product_skus s WHERE s.product_id = o.product_id AND s.country_id = o.country_id)`);
await conn.query(`UPDATE categories c SET products_count = (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.deleted_at IS NULL)`);
await conn.query(`UPDATE countries c SET products_count = (SELECT COUNT(*) FROM product_country_offers o JOIN products p ON p.id = o.product_id WHERE o.country_id = c.id AND p.status = 'accepted_admin' AND p.deleted_at IS NULL)`);
await conn.query(`
  INSERT INTO order_money_snap (order_id, day, merchant_id, agent_id, country_id, type, status, currency_code, exchange_rate, grand, margin, ret_fees)
  SELECT id, DATE(created_at), merchant_id, COALESCE(agent_id, 0), country_id, type, status, currency_code, exchange_rate, grand_total,
         grand_total - primary_cost_total - lift_cost_total - free_gift_cost - delivery_fee - callcenter_fee - rto_fee - COALESCE(fees_total, 0),
         rto_fee + COALESCE(fees_total, 0)
    FROM orders WHERE deleted_at IS NULL`);
await conn.query(`
  INSERT INTO order_money_daily (day, merchant_id, agent_id, country_id, type, status, currency_code, exchange_rate, orders, grand, margin, ret_fees)
  SELECT day, merchant_id, agent_id, country_id, type, status, currency_code, exchange_rate, COUNT(*), SUM(grand), SUM(margin), SUM(ret_fees)
    FROM order_money_snap GROUP BY day, merchant_id, agent_id, country_id, type, status, currency_code, exchange_rate`);
await conn.query(`INSERT INTO order_money_snap (order_id, day, merchant_id, agent_id, country_id, type, status, currency_code, exchange_rate, grand, margin, ret_fees)
  VALUES (0, '1970-01-01', 0, 0, 0, 'ready', 'ready', 'XXX', 1, 0, 0, 0)`);

// ── migration bookkeeping so the repo's runners see an up-to-date DB ─────────
const checksum = (sql) => createHash('sha256').update(sql.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('--')).join('\n')).digest('hex');
await conn.query('DELETE FROM `_catalog_migrations`');
await insertMany(conn, '_catalog_migrations', ['name', 'checksum', 'applied_at', 'duration_ms'], migrationFiles.map((f) => [f, checksum(readFileSync(path.join(MIGRATIONS, f), 'utf8')), start, 0]));
const prismaDir = path.join(BACKEND, 'prisma', 'migrations');
const prismaMigs = readdirSync(prismaDir).filter((f) => statSync(path.join(prismaDir, f)).isDirectory()).sort();
await conn.query('DELETE FROM `_prisma_migrations`');
await insertMany(conn, '_prisma_migrations', ['id', 'checksum', 'finished_at', 'migration_name', 'logs', 'rolled_back_at', 'started_at', 'applied_steps_count'],
  prismaMigs.map((f) => [randomUUID(), createHash('sha256').update(readFileSync(path.join(prismaDir, f, 'migration.sql'))).digest('hex'), start, f, null, null, start, 1]));

// ── summary ─────────────────────────────────────────────────────────────────
const [stat] = await conn.query(`SELECT
  (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM orders) orders, (SELECT COUNT(*) FROM order_items) items,
  (SELECT COUNT(*) FROM order_contacts) contacts, (SELECT COUNT(*) FROM clients) clients, (SELECT COUNT(*) FROM wallet_txn) txns,
  (SELECT COUNT(*) FROM products) products, (SELECT COUNT(*) FROM product_skus) skus, (SELECT COUNT(*) FROM activity_log) activity,
  (SELECT MIN(created_at) FROM orders) first_order, (SELECT MAX(created_at) FROM orders) last_order`);
const byStatus = await conn.query(`SELECT status, COUNT(*) n FROM orders GROUP BY status ORDER BY n DESC`);
log(JSON.stringify(stat, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)));
log(byStatus.map((r) => `${r.status}:${r.n}`).join('  '));

// ── dump ────────────────────────────────────────────────────────────────────
log('dumping…');
mkdirSync(OUT_DIR, { recursive: true });
const dump = spawnSync(MYSQLDUMP, [
  '-h127.0.0.1', `-P${PORT}`, '-uroot', '--databases', DB, '--single-transaction', '--skip-comments', '--no-tablespaces',
  '--set-gtid-purged=OFF', '--default-character-set=utf8mb4', '--routines=false', `--result-file=${OUT_SQL}`,
], { encoding: 'utf8' });
if (dump.status !== 0) { console.error(dump.stderr); process.exit(1); }
log(`wrote ${OUT_SQL} (${(statSync(OUT_SQL).size / 1048576).toFixed(1)} MB)`);
writeFileSync(`${OUT_SQL}.gz`, gzipSync(readFileSync(OUT_SQL), { level: 9 }));
log(`wrote ${OUT_SQL}.gz (${(statSync(`${OUT_SQL}.gz`).size / 1048576).toFixed(1)} MB)`);
await conn.end();
