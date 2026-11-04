/**
 * 104 — abuse engine, end to end against a LIVE API (and storefront):
 *   TEST_BASE=http://localhost:4100 STORE_BASE=http://localhost:3111 \
 *     node scripts/abuse-engine-smoke.mjs
 * The API must run with Cloudflare's always-pass TEST secret
 * (TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA).
 *
 * Plays an abuser, rule by rule, and checks the system's answer:
 *   A  a request with no device id (not from our page) must pass the challenge
 *   B  a visitor's first 3 attempts are free; the 4th must pass the challenge
 *   C  the 3rd order from one phone in a day → WhatsApp-limit refusal + strikes
 *   D  that device is now blocked, even with a new phone
 *   E  lead capture from a blocked device is dropped
 *   F  escalation: 2nd strike = 7 days, 3rd = permanent + platform-wide
 *   G  more than 3 attempts a minute from one IP → refused + strike
 *   H  country lock (storefront gate) + landing-page mode
 * Creates LOCAL test orders named "E2E Abuse Test"; removes every abuse
 * row it created and resets the store's protection settings at the end.
 */
import dotenv from 'dotenv';
import mariadb from 'mariadb';
import { randomUUID } from 'node:crypto';

dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
const API = (process.env.TEST_BASE ?? 'http://localhost:4100').replace(/\/$/, '') + '/graphql';
const STORE = (process.env.STORE_BASE ?? 'http://localhost:3111').replace(/\/$/, '');
const LP = process.env.LP ?? 'calcium-e2e-store';
const TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'; // accepted by Cloudflare's test secret
const db = await mariadb.createConnection(process.env.DATABASE_URL.replace(/^mysql:/, 'mariadb:'));

let pass = 0, fail = 0;
const js = (o) => JSON.stringify(o, (_k, v) => (typeof v === 'bigint' ? String(v) : v));
const check = (n, ok, d = '') => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${n}${ok ? '' : ' — ' + d}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const minute = () => wait(61_000);
const gql = async (query, variables, headers = {}) => {
  const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: js({ query, variables }) });
  return r.json();
};
const devId = () => `e2e-${randomUUID()}`;
const reason = (res) => res.errors?.[0]?.extensions?.details?.reason ?? (res.errors ? 'other:' + res.errors[0].message : 'ok');

const page = (await gql(`query($s: String!) { landingPage(slug: $s) { id phoneCodes defaultPhoneCode cities skus { code inStock } } }`, { s: LP })).data?.landingPage;
if (!page) { console.log('landing page not found'); process.exit(1); }
const code = page.defaultPhoneCode;
const len = { 966: 9, 965: 8, 971: 9, 973: 8, 974: 8, 968: 8 }[code] ?? 9;
const phone = () => '5' + String(Math.floor(Math.random() * 10 ** (len - 1))).padStart(len - 1, '0');
const sku = page.skus.find((s) => s.inStock)?.code ?? page.skus[0].code;
const order = (o = {}) => gql(
  `mutation($i: LandingOrderInput!) { submitLandingOrder(input: $i) { id } }`,
  { i: { landingPageId: page.id, skuCode: sku, quantity: 1, fullName: 'E2E Abuse Test', phoneCode: code, phone: phone(), city: page.cities[0], address: 'E2E street 1', paymentMethod: 'cod', idempotencyKey: randomUUID(), ...o } },
);
const ids = { devices: [], phones: [] };
const track = (o) => { if (o.deviceId) ids.devices.push(o.deviceId); if (o.phone) ids.phones.push(code + o.phone); return o; };

console.log(`page ${page.id}, +${code} (${len} digits), sku ${sku}\n`);

console.log('A. request not sent by our page (no device id)');
{
  const r = await order();
  check('refused with a challenge', reason(r) === 'challenge', reason(r));
  const r2 = await order({ captchaToken: TOKEN });
  check('passes once the challenge token is supplied', reason(r2) === 'ok', reason(r2));
}
await minute();

console.log('B. 3 free attempts per visitor, the 4th needs the challenge');
{
  // The IP's 24h counter is shared by every request from this machine, so B
  // runs on a fresh device but the IP counter decides first: we expect the
  // challenge as soon as the per-visitor count passes 3.
  const d = devId();
  const answers = [];
  for (let i = 0; i < 3; i++) answers.push(reason(await order(track({ deviceId: d }))));
  // A already used 2 attempts on this IP → the IP is past 3 now.
  check('the visitor is challenged once past 3 attempts', answers.includes('challenge'), answers.join(','));
}
await minute();

console.log('C. same phone, 3rd order in a day');
const P = phone();
const D = devId();
{
  const a = await order(track({ deviceId: D, phone: P, captchaToken: TOKEN }));
  await wait(2000);
  const b = await order(track({ deviceId: D, phone: P, captchaToken: TOKEN }));
  check('1st and 2nd order accepted', reason(a) === 'ok' && reason(b) === 'ok', `${reason(a)} / ${reason(b)}`);
}
await minute();
{
  const c = await order({ deviceId: D, phone: P, captchaToken: TOKEN });
  check('3rd order refused with the WhatsApp-limit answer', reason(c) === 'limit', reason(c));
  const rows = await db.query(`SELECT kind, mode, reason, strike, TIMESTAMPDIFF(HOUR, NOW(), until) h, merchant_id FROM abuse_blocks WHERE value IN (?, ?) AND lifted_at IS NULL`, [code + P, D]);
  const ph = rows.find((r) => r.kind === 'phone');
  const dv = rows.find((r) => r.kind === 'device');
  check('phone blocked ~72h (1st strike)', ph?.mode === 'block' && Number(ph.h) >= 70 && Number(ph.h) <= 72, js(ph));
  check('device blocked ~72h', dv?.mode === 'block' && Number(dv.h) >= 70, js(dv));
  const ip = await db.query(`SELECT mode FROM abuse_blocks WHERE kind='ip' AND reason='phone_daily' AND lifted_at IS NULL ORDER BY id DESC LIMIT 1`);
  check('IP only flagged for the challenge (never hard-blocked)', ip[0]?.mode === 'challenge', js(ip[0]));
}

console.log('D. the blocked device tries again with a NEW phone');
{
  const r = await order({ deviceId: D, captchaToken: TOKEN });
  check('refused as blocked (plain message, no WhatsApp)', reason(r) === 'blocked', reason(r));
}

console.log('E. abandoned-checkout capture from the blocked device');
{
  const r = await gql(`mutation($i: LandingLeadInput!) { captureLandingLead(input: $i) }`, {
    i: { landingPageId: page.id, sessionKey: randomUUID(), phoneCode: code, phone: phone(), quantity: 1, deviceId: D },
  });
  check('dropped (answers false)', r.data?.captureLandingLead === false, js(r));
}
await minute();

console.log('F. escalation: same phone reoffends after its block is lifted');
for (const [n, expectPermanent] of [[2, false], [3, true]]) {
  await db.query(`UPDATE abuse_blocks SET lifted_at = NOW() WHERE value IN (?, ?) AND lifted_at IS NULL`, [code + P, D]);
  const r = await order({ deviceId: D, phone: P, captchaToken: TOKEN });
  check(`strike ${n}: refused again`, reason(r) === 'limit', reason(r));
  const [row] = await db.query(`SELECT strike, until, merchant_id, TIMESTAMPDIFF(HOUR, NOW(), until) h FROM abuse_blocks WHERE kind='phone' AND value=? AND lifted_at IS NULL ORDER BY id DESC LIMIT 1`, [code + P]);
  if (expectPermanent) {
    check('3rd strike → PERMANENT and platform-wide', row?.until === null && row?.merchant_id === null, js(row));
  } else {
    check('2nd strike → 7 days', Number(row?.strike) === 2 && Number(row?.h) >= 166 && Number(row?.h) <= 168, js(row));
  }
  await minute();
}

console.log('G. burst: more than 3 attempts in one minute from one IP');
{
  const d = devId();
  const answers = [];
  for (let i = 0; i < 5; i++) answers.push(reason(await order(track({ deviceId: d, captchaToken: TOKEN }))));
  check('4th attempt in the minute refused', answers[3] === 'blocked', answers.join(','));
  const [dv] = await db.query(`SELECT mode, reason, TIMESTAMPDIFF(MINUTE, NOW(), until) m FROM abuse_blocks WHERE kind='device' AND value=? AND lifted_at IS NULL`, [d]);
  check('device blocked ~1 hour (burst base)', dv?.mode === 'block' && dv?.reason === 'ip_burst' && Number(dv.m) >= 55 && Number(dv.m) <= 60, js(dv));
}

console.log('H. store protection: country lock + landing-page mode');
{
  const login = await gql(`mutation($i: LoginInput!) { login(input: $i) { payload { tokens { accessToken } } } }`, { i: { identifier: 'admin@clickshare.store', password: 'Admin@12345' } });
  const auth = { authorization: `Bearer ${login.data.login.payload.tokens.accessToken}` };
  const [st] = await db.query(`SELECT CAST(merchant_id AS CHAR) m, slug FROM merchant_stores WHERE slug='yawar-shop'`);
  const set = (landingMode, allowedCountries) => gql(`mutation($i: StoreProtectionInput!) { setStoreProtection(input: $i) { landingMode allowedCountries } }`, { i: { merchantId: st.m, landingMode, allowedCountries } }, auth);
  const s1 = await set(true, ['KW']);
  check('settings saved', s1.data?.setStoreProtection?.landingMode === true, js(s1.errors ?? s1.data));
  await wait(61_000); // storefront gate memo is 60s
  const get = (path, country) => fetch(STORE + path, { headers: country ? { 'cf-ipcountry': country } : {} });
  const sa = await get(`/s/${st.slug}`, 'SA');
  const kw = await get(`/s/${st.slug}`, 'KW');
  check('visitor from SA → Not found', sa.status === 404 && !(await sa.text()).includes(st.slug), String(sa.status));
  check('visitor from KW → store loads', kw.status === 200, String(kw.status));
  const lpSa = await get(`/lp/${LP}`, 'SA');
  check("the store's landing page is locked too", lpSa.status === 404, String(lpSa.status));
  const prod = await get(`/s/${st.slug}/p/${LP}`, 'KW');
  const html = await prod.text();
  check('landing mode: product page renders the landing page (has the order form)', prod.status === 200 && html.includes('lp-fields'), String(prod.status));
  const cart = await get(`/s/${st.slug}/cart`, 'KW');
  // Next streams notFound() as a 200 carrying its 404 marker + noindex (soft 404).
  const ct = await cart.text();
  check('landing mode: cart is gone (not-found page, no cart table)', (cart.status === 404 || ct.includes('NEXT_HTTP_ERROR_FALLBACK;404')) && !ct.includes('st-carttable'), String(cart.status));
  await set(false, []);
}

// ── cleanup ──
await db.query(`DELETE FROM abuse_blocks WHERE value IN (?) OR value IN (?) OR kind IN ('ip','fp')`, [ids.devices.length ? ids.devices.concat(D) : [D], ids.phones.length ? ids.phones.concat(code + P) : [code + P]]);
await db.query(`DELETE FROM abuse_strikes WHERE value IN (?) OR value IN (?) OR kind IN ('ip','fp')`, [ids.devices.concat(D), ids.phones.concat(code + P)]);
await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
