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
const first = orderRows[0];
check('first data row: COD + Fees + Commission match the grid', first && Number(cell('COD Amount')) === Number(first.codAmount) && Number(cell('Fees')) === Number(first.feesTotal) && Number(cell('Commission')) === Number(first.grossSrc), `${cell('COD Amount')}/${cell('Fees')}/${cell('Commission')} vs ${first?.codAmount}/${first?.feesTotal}/${first?.grossSrc}`);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
