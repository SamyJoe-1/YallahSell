/**
 * Wallet grid + export: COD Amount / Fees / Commission.
 *
 *   SMOKE_API=http://localhost:4000/graphql node scripts/wallet-columns-smoke.mjs
 *
 * Read-only. Needs a merchant with order settlements (SMOKE_USER_ID, default
 * 13 on the seeded dev data).
 */
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const BASE = API.replace(/\/graphql$/, '');
const USER = process.env.SMOKE_USER_ID ?? '13';
let failures = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
};
async function gql(token, query) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query }),
  });
  return r.json();
}
const d = await gql(null, `mutation{login(input:{identifier:"${process.env.SMOKE_EMAIL ?? 'admin@clickshare.store'}",password:"${process.env.SMOKE_PASSWORD ?? 'Admin@12345'}"}){status payload{tokens{accessToken}}}}`);
const token = d.data.login.payload.tokens.accessToken;

console.log('\ngrid rows');
const l = await gql(
  token,
  `{walletTransactions(page:1,perPage:50,userId:"${USER}"){rows{id kind orderId grossSrc currencyCode codAmount primaryTotal feesTotal}}}`,
);
const rows = l.data?.walletTransactions.rows ?? [];
const orderRows = rows.filter((r) => r.kind === 'order');
check('query returns the new fields', !l.errors && rows.length > 0, JSON.stringify(l.errors));
check('every order row carries COD, primary and fees', orderRows.length > 0 && orderRows.every((r) => r.codAmount != null && r.primaryTotal != null && r.feesTotal != null), JSON.stringify(orderRows[0]));
check('COD is never below primary (extras only add)', orderRows.every((r) => Number(r.codAmount) >= Number(r.primaryTotal)), JSON.stringify(orderRows.find((r) => Number(r.codAmount) < Number(r.primaryTotal))));
check('fees are non-negative', orderRows.every((r) => Number(r.feesTotal) >= 0));
const nonOrder = rows.filter((r) => r.kind !== 'order');
check('non-order rows have null COD/fees', nonOrder.every((r) => r.codAmount == null && r.feesTotal == null));

console.log('\nexport');
const s = await gql(token, `mutation{adminStartExport(kind:"wallet-txn",page:1,perPage:50,userId:"${USER}"){id}}`);
const id = s.data.adminStartExport.id;
let job;
for (let i = 0; i < 20; i++) {
  await new Promise((r) => setTimeout(r, 750));
  job = (await gql(token, `{adminExportJob(id:"${id}"){status downloadUrl rowsDone error}}`)).data.adminExportJob;
  if (job.status !== 'running' && job.status !== 'queued') break;
}
check('export ready', job.status === 'ready' && job.rowsDone === rows.length, JSON.stringify(job));
const res = await fetch(BASE + job.downloadUrl, { headers: { authorization: `Bearer ${token}` } });
const tmp = `${process.env.TEMP ?? '.'}/wallet-cols-${Date.now()}.xlsx`;
fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
const sheet = execSync(`unzip -p "${tmp}" xl/worksheets/sheet1.xml`, { maxBuffer: 1 << 26 }).toString();
fs.unlinkSync(tmp);
const header = [...sheet.match(/<row r="1".*?<\/row>/s)[0].matchAll(/<v>([^<]*)<\/v>/g)].map((m) => m[1]);
console.log('  header:', header.join(' | '));
const at = (h) => header.indexOf(h);
check('COD Amount, Fees, Commission, Commission (USD) in that order, adjacent',
  at('COD Amount') >= 0 && at('Fees') === at('COD Amount') + 1 && at('Commission') === at('Fees') + 1 && at('Commission (USD)') === at('Commission') + 1);
check('old "Amount (USD)" / "Order amount" labels are gone', at('Amount (USD)') < 0 && at('Order amount') < 0);
const row2 = [...(sheet.match(/<row r="2".*?<\/row>/s)?.[0] ?? '').matchAll(/<c [^>]*?(?:\/>|>.*?<\/c>)/gs)].map((m) => m[0]);
const cell = (h) => (row2[at(h)]?.match(/<v>([^<]*)<\/v>/) ?? [])[1];
const first = rows.find((r) => r.kind === 'order' && r.id === rows[0].id) ?? null;
check('first data row: COD + Fees + Commission match the grid (order rows) / blank (other rows)', first
  ? Number(cell('COD Amount')) === Number(first.codAmount) && Number(cell('Fees')) === Number(first.feesTotal) && Number(cell('Commission')) === Number(first.grossSrc)
  : cell('COD Amount') === undefined && cell('Fees') === undefined, `${cell('COD Amount')}/${cell('Fees')}/${cell('Commission')} vs ${rows[0]?.codAmount}/${rows[0]?.feesTotal}/${rows[0]?.grossSrc}`);

console.log('\nfooter totals (whole filtered set, not just the visible page)');
{
  const all = await gql(token, `{walletTransactions(page:1,perPage:200,userId:"${USER}"){rows{kind status currencyCode grossBase grossSrc codAmount feesTotal} pageInfo{total}}}`);
  const all_rows = all.data.walletTransactions.rows;
  const total = all.data.walletTransactions.pageInfo.total;
  const sums = new Map();
  for (const r of all_rows.filter((x) => x.status === 'approved')) {
    const c = r.currencyCode ?? 'USD';
    const t = sums.get(c) ?? { count: 0, cod: 0, fees: 0, commission: 0, base: 0 };
    t.count += 1; t.cod += Number(r.codAmount ?? 0); t.fees += Number(r.feesTotal ?? 0);
    t.commission += Number(r.grossSrc ?? r.grossBase); t.base += Number(r.grossBase);
    sums.set(c, t);
  }
  const q = (extra = '') => gql(token, `{walletTotals(userId:"${USER}"${extra}){currencyCode count cod fees commission commissionBase}}`);
  const t1 = (await q()).data.walletTotals;
  check(`covers all ${total} rows of the wallet (fits one 200-row page for this check)`, total <= 200, `total=${total}`);
  const close = (a, b) => Math.abs(Number(a) - b) < 0.015;
  check('totals equal the sum of every approved row, per currency',
    t1.length === sums.size && t1.every((t) => { const m = sums.get(t.currencyCode); return m && t.count === m.count && close(t.cod, m.cod) && close(t.fees, m.fees) && close(t.commission, m.commission) && close(t.commissionBase, m.base); }),
    JSON.stringify({ server: t1, client: [...sums] }));
  const small = await gql(token, `{walletTransactions(page:1,perPage:2,userId:"${USER}"){rows{id} pageInfo{total}}}`);
  check('a 2-row page is smaller than the total (so the footer really spans pages)', small.data.walletTransactions.rows.length < total || total <= 2);
  const t2 = (await gql(token, `{walletTotals(page:2,perPage:2,userId:"${USER}"){currencyCode count cod fees commission commissionBase}}`)).data.walletTotals;
  check('totals do not change with page / perPage', JSON.stringify(t1) === JSON.stringify(t2));
  const pay = (await q(',docType:payout')).data.walletTotals;
  check('totals follow the filters (payout-only is a subset)', pay.reduce((a, t) => a + t.count, 0) <= t1.reduce((a, t) => a + t.count, 0));
  const none = (await q(',orderIds:["0"]')).data.walletTotals;
  check('a filter matching nothing gives no totals', none.length === 0);
}

console.log('\nbalance before / after on every transaction');
{
  const list = await gql(token, `{walletTransactions(page:1,perPage:200,userId:"${USER}",dir:asc,sort:"date"){rows{id kind status grossBase createdAt}}}`);
  const txns = list.data.walletTransactions.rows;
  const ov = await gql(token, `{walletOverview(userId:"${USER}"){withdrawnBase}}`);
  const details = [];
  for (const t of txns) {
    const d = await gql(token, `{walletTransaction(id:"${t.id}"){balance{beforeBase afterBase beforeSrc afterSrc currencyCode}}}`);
    details.push({ t, b: d.data?.walletTransaction.balance });
  }
  check('every transaction has a balance before and after', details.length > 0 && details.every((x) => x.b && x.b.beforeBase != null && x.b.afterBase != null), JSON.stringify(details.find((x) => !x.b)));
  const near = (a, b) => Math.abs(Number(a) - Number(b)) < 0.015;
  check('an approved row moves the balance by exactly its amount', details.every(({ t, b }) => t.status !== 'approved' || near(Number(b.afterBase) - Number(b.beforeBase), t.grossBase)));
  check('a non-approved row leaves the balance unchanged', details.every(({ t, b }) => t.status === 'approved' || near(b.afterBase, b.beforeBase)));
  const asc = [...details].sort((x, y) => (x.t.createdAt === y.t.createdAt ? Number(x.t.id) - Number(y.t.id) : x.t.createdAt < y.t.createdAt ? -1 : 1));
  check('chain: each row starts where the previous one ended', asc.every((x, i) => i === 0 || near(x.b.beforeBase, asc[i - 1].b.afterBase)), JSON.stringify(asc.map((x) => [x.t.id, x.b.beforeBase, x.b.afterBase])));
  const wb = ov.data?.walletOverview?.withdrawnBase;
  if (wb != null) check('the newest row ends at the wallet current balance', near(asc.at(-1).b.afterBase, wb), `${asc.at(-1).b.afterBase} vs ${wb}`);
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
