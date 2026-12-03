/**
 * Bank accounts — country is a plain ISO code (075), not a `countries` link.
 *
 *   node scripts/bank-accounts-smoke.mjs        (backend on :4000, seeded admin)
 *
 * Creates its own rows and deletes them at the end. Covers: add with a country
 * that is NOT a shipping market, edit, clear, rejection of bad codes, the
 * merchant self-door, the list's country name, the Bank Accounts export, and
 * that the migrated pre-075 rows still carry their country.
 */
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const API = process.env.SMOKE_API ?? 'http://localhost:4000/graphql';
const BASE = API.replace(/\/graphql$/, '');
let failures = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
};

async function gql(token, query, variables = {}) {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}
async function login(identifier, password) {
  const d = await gql(null, `mutation($i:LoginInput!){login(input:$i){status payload{tokens{accessToken}}}}`, {
    i: { identifier, password },
  });
  if (d.data?.login?.status !== 'AUTHENTICATED') throw new Error(`login ${identifier}: ${JSON.stringify(d.errors ?? d.data)}`);
  return d.data.login.payload.tokens.accessToken;
}

const SAVE = `mutation($input:BankAccountInput!){saveMerchantBankAccount(input:$input)}`;
const LIST = `query($u:ID){merchantBankAccounts(page:1,perPage:100,userId:$u){rows{id userId bankName countryCode countryName isPrimary}}}`;

const admin = await login(process.env.SMOKE_EMAIL ?? 'admin@clickshare.store', process.env.SMOKE_PASSWORD ?? 'Admin@12345');
const merchant = await login('seller@clickshare.store', process.env.SMOKE_SELLER_PASSWORD ?? 'Seller@12345').catch(() => null);

// A seeded merchant id to own the rows.
const me = await gql(merchant ?? admin, `{me{id}}`);
const ownerId = me.data.me.id;
const created = [];

console.log('\nadmin door');
{
  // Iceland is in the world list; it is not one of our shipping markets.
  let r = await gql(admin, SAVE, { input: { userId: ownerId, bankName: 'Smoke Bank IS', fields: [{ key: 'Account number', value: 'IS-0001' }], countryCode: 'IS', isPrimary: false } });
  check('add with a non-market country (IS)', !r.errors && r.data?.saveMerchantBankAccount, JSON.stringify(r.errors));
  const id = r.data?.saveMerchantBankAccount;
  if (id) created.push(id);

  let l = await gql(admin, LIST, { u: ownerId });
  let row = l.data?.merchantBankAccounts.rows.find((x) => x.id === id);
  check('list returns code + name from the world list', row?.countryCode === 'IS' && row?.countryName === 'Iceland', JSON.stringify(row));

  r = await gql(admin, SAVE, { input: { id, userId: ownerId, bankName: 'Smoke Bank IS', fields: [{ key: 'Account number', value: 'IS-0001' }], countryCode: 'EG', isPrimary: false } });
  check('edit country', !r.errors, JSON.stringify(r.errors));
  l = await gql(admin, LIST, { u: ownerId });
  row = l.data.merchantBankAccounts.rows.find((x) => x.id === id);
  check('edit persisted (EG / Egypt)', row?.countryCode === 'EG' && row?.countryName === 'Egypt', JSON.stringify(row));

  r = await gql(admin, SAVE, { input: { id, userId: ownerId, bankName: 'Smoke Bank IS', fields: [{ key: 'Account number', value: 'IS-0001' }], countryCode: null, isPrimary: false } });
  l = await gql(admin, LIST, { u: ownerId });
  row = l.data.merchantBankAccounts.rows.find((x) => x.id === id);
  check('clearing the country stores NULL', row?.countryCode === null && row?.countryName === null, JSON.stringify(row));

  for (const bad of ['ZZ', 'sa', 'SAU', '1']) {
    r = await gql(admin, SAVE, { input: { userId: ownerId, bankName: 'Bad', fields: [{ key: 'Account number', value: 'X' }], countryCode: bad, isPrimary: false } });
    check(`rejects bad code "${bad}"`, Boolean(r.errors) && !r.data?.saveMerchantBankAccount);
  }

  r = await gql(admin, SAVE, { input: { userId: ownerId, bankName: 'Old shape', fields: [{ key: 'Account number', value: 'X' }], countryId: 1, isPrimary: false } });
  check('old `countryId` input is gone', Boolean(r.errors));
}

if (merchant) {
  console.log('\nmerchant self door');
  const r = await gql(merchant, SAVE, { input: { bankName: 'Smoke Self FR', fields: [{ key: 'Account number', value: 'FR-0001' }], countryCode: 'FR', isPrimary: false } });
  check('merchant adds own account with a country', !r.errors && r.data?.saveMerchantBankAccount, JSON.stringify(r.errors));
  if (r.data?.saveMerchantBankAccount) created.push(r.data.saveMerchantBankAccount);
  const l = await gql(merchant, LIST);
  const row = l.data?.merchantBankAccounts.rows.find((x) => x.id === r.data?.saveMerchantBankAccount);
  check('merchant list shows France', row?.countryName === 'France', JSON.stringify(row));
}

console.log('\ndynamic fields (133)');
{
  const Q = `query($u:ID){merchantBankAccounts(page:1,perPage:100,userId:$u){rows{id fields{key value}}} bankAccountOptions(userId:$u){id label}}`;
  const save = (extra) => gql(admin, SAVE, { input: { userId: ownerId, bankName: 'Smoke Fields', isPrimary: false, ...extra } });
  const read = async (id) => {
    const d = (await gql(admin, Q, { u: ownerId })).data;
    return { fields: d.merchantBankAccounts.rows.find((x) => x.id === id)?.fields, label: d.bankAccountOptions.find((x) => x.id === id)?.label };
  };
  const three = [{ key: 'IBAN', value: ' EG990001 ' }, { key: 'SWIFT', value: 'CIBEEGCX' }, { key: 'رقم الحساب', value: '123' }];
  let r = await save({ fields: three });
  const id = r.data?.saveMerchantBankAccount;
  check('add with three custom fields', Boolean(id), JSON.stringify(r.errors));
  if (id) created.push(id);
  let got = await read(id);
  check('order kept, values trimmed, Arabic key intact', got.fields?.map((f) => f.key + '=' + f.value).join() === 'IBAN=EG990001,SWIFT=CIBEEGCX,رقم الحساب=123', JSON.stringify(got));
  check('picker label shows the FIRST pair', got.label === 'Smoke Fields · IBAN: EG990001', got.label);

  r = await save({ id, fields: [three[1], three[0]] });
  got = await read(id);
  check('reorder + delete persisted; label follows', got.fields?.length === 2 && got.label === 'Smoke Fields · SWIFT: CIBEEGCX', JSON.stringify(got));

  for (const [name, fields] of [['empty list', []], ['blank key', [{ key: ' ', value: 'x' }]], ['blank value', [{ key: 'x', value: '' }]], ['101 fields', Array(101).fill({ key: 'a', value: 'b' })]]) {
    r = await save({ id, fields });
    check('rejects ' + name, Boolean(r.errors));
  }
  r = await save({ id, accountNumber: 'X', fields: three });
  check('old `accountNumber` input is gone', Boolean(r.errors));
}

console.log('\nexport');
{
  const s = await gql(admin, `mutation{adminStartExport(kind:"bank-accounts",page:1,perPage:100){id}}`);
  const jobId = s.data?.adminStartExport?.id;
  let job;
  for (let i = 0; i < 20 && jobId; i++) {
    await new Promise((r) => setTimeout(r, 750));
    job = (await gql(admin, `{adminExportJob(id:"${jobId}"){status downloadUrl rowsDone error}}`)).data.adminExportJob;
    if (job.status !== 'running' && job.status !== 'queued') break;
  }
  check('bank-accounts export is ready with rows', job?.status === 'ready' && job.rowsDone > 0, JSON.stringify(job));
  if (job?.status === 'ready') {
    const res = await fetch(BASE + job.downloadUrl, { headers: { authorization: `Bearer ${admin}` } });
    const tmp = `${process.env.TEMP ?? '.'}/bank-smoke-${Date.now()}.xlsx`;
    fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    const strings = execSync(`unzip -p "${tmp}" xl/worksheets/sheet1.xml`, { maxBuffer: 1 << 26 }).toString();
    fs.unlinkSync(tmp);
    check('export carries the country name', /Saudi Arabia|France|Egypt/.test(strings));
  }
}

console.log('\nmigrated rows (pre-075 data)');
{
  const l = await gql(admin, `{merchantBankAccounts(page:1,perPage:100){rows{id countryCode countryName}}}`);
  const withCountry = l.data.merchantBankAccounts.rows.filter((r) => r.countryCode);
  check('existing accounts kept their country after the migration', withCountry.length > 0 && withCountry.every((r) => r.countryName), `${withCountry.length} rows`);
}

for (const id of created) await gql(admin, `mutation($id:ID!){deleteMerchantBankAccount(id:$id)}`, { id });
console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
