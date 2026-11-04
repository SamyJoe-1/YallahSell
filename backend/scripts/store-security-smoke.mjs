/**
 * 103 — store security probes, run against a live API:
 *   TEST_BASE=http://localhost:4100 node scripts/store-security-smoke.mjs
 *
 * Attacks it plays, each of which must FAIL for the attacker:
 *   1. rotate a forged CF-Connecting-IP per request to dodge the per-IP limit;
 *   2. order from a blocked phone number;
 *   3. probe slugs through the public report form;
 *   4. an unproven custom-domain claim must not be served (Host lookup = null).
 * Writes only rows it removes again (blocked phone, test report).
 * Wait ~60s after other order suites (shared per-IP limiter).
 */
import dotenv from 'dotenv';
import mariadb from 'mariadb';
import { randomUUID } from 'node:crypto';

dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });
const BASE = (process.env.TEST_BASE ?? 'http://localhost:4000').replace(/\/$/, '');
const db = await mariadb.createConnection(process.env.DATABASE_URL.replace(/^mysql:/, 'mariadb:'));

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : ` ${extra}`}`);
};
const gql = async (query, variables, headers = {}) => {
  const r = await fetch(`${BASE}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ query, variables }),
  });
  return r.json();
};
const ORDER = `mutation($input: LandingOrderInput!) { submitLandingOrder(input: $input) { id duplicate } }`;

// A live page + one of its SKUs.
const [page] = await db.query(
  `SELECT lp.id, lp.merchant_id AS merchantId, c.phone_code AS code
     FROM landing_pages lp JOIN countries c ON c.id = lp.country_id
    WHERE lp.status = 'approved' AND lp.deleted_at IS NULL LIMIT 1`,
);
if (!page) {
  console.log('no approved landing page — nothing to probe');
  process.exit(1);
}

console.log('1. forged CF-Connecting-IP rotation');
{
  let limited = false;
  for (let i = 0; i < 8; i++) {
    const res = await gql(
      ORDER,
      {
        input: {
          landingPageId: 'zzzzzzz', // never exists: only the limiter is exercised
          skuCode: 'x', quantity: 1, fullName: 'Probe', phoneCode: '20', phone: '1000000000',
          city: 'x', address: 'xxxx', paymentMethod: 'cod', idempotencyKey: randomUUID(),
        },
      },
      { 'cf-connecting-ip': `203.0.113.${i + 1}` },
    );
    if (/several orders/i.test(res.errors?.[0]?.message ?? '')) limited = true;
  }
  check('rotating a forged header does NOT reset the per-IP limit', limited);
}

console.log('2. blocked phone');
{
  const phone = `9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
  const code = String(page.code ?? '20').replace(/\D/g, '') || '20';
  await db.query(`INSERT INTO blocked_phones (merchant_id, phone, reason) VALUES (?, ?, 'probe')`, [
    page.merchantId,
    `${code}${phone}`,
  ]);
  const [sku] = await db.query(
    `SELECT sl.code FROM landing_page_skus lps
       JOIN product_skus ps ON ps.id = lps.sku_id JOIN sku_list sl ON sl.id = ps.sku_list_id
      WHERE lps.landing_page_id = ? LIMIT 1`,
    [page.id],
  );
  const [city] = await db.query(
    `SELECT ci.name_en AS name FROM cities ci JOIN landing_pages lp ON lp.country_id = ci.country_id
      WHERE lp.id = ? LIMIT 1`,
    [page.id],
  ).catch(() => [{}]);
  // Wait out the window probe 1 filled.
  await new Promise((r) => setTimeout(r, 61_000));
  const res = await gql(ORDER, {
    input: {
      landingPageId: page.id, skuCode: sku?.code ?? 'x', quantity: 1, fullName: 'Probe Blocked',
      phoneCode: code, phone, city: city?.name ?? 'x', address: 'probe street 1',
      paymentMethod: 'cod', idempotencyKey: randomUUID(),
    },
  });
  const msg = res.errors?.[0]?.message ?? '';
  check('an order from a blocked number is refused', /could not place this order/i.test(msg), msg || 'order was ACCEPTED');
  check('the refusal does not say "blocked"', !/block/i.test(msg));
  if (res.data?.submitLandingOrder?.id) {
    await db.query(`DELETE FROM orders WHERE id = ?`, [res.data.submitLandingOrder.id]).catch(() => undefined);
  }
  await db.query(`DELETE FROM blocked_phones WHERE reason = 'probe'`);
}

console.log('3. public report form');
{
  const unknown = await gql(`mutation($i: ReportStoreInput!) { reportStore(input: $i) }`, {
    i: { storeSlug: `nope-${Date.now()}`, reason: 'scam' },
  });
  check('unknown slug answers true (no slug probing)', unknown.data?.reportStore === true, JSON.stringify(unknown.errors));
  const bad = await gql(`mutation($i: ReportStoreInput!) { reportStore(input: $i) }`, {
    i: { storeSlug: 'x', reason: 'not-a-reason' },
  });
  check('an unknown reason is refused by validation', Boolean(bad.errors?.length));
}

console.log('4. unproven custom domain is not served');
{
  const [store] = await db.query(`SELECT id FROM merchant_stores WHERE active = 1 LIMIT 1`);
  if (store) {
    const host = `probe-${Date.now()}.example.com`;
    await db.query(`INSERT INTO store_domains (store_id, hostname, status) VALUES (?, ?, 'active')`, [store.id, host]).catch(
      (e) => console.log('   (skipped: store already has a domain)', e.code),
    );
    const res = await gql(`query($h: String!) { storeHost(host: $h) { slug } }`, { h: host });
    check('an "active" but TXT-unproven host resolves to null', res.data?.storeHost === null, JSON.stringify(res));
    await db.query(`DELETE FROM store_domains WHERE hostname = ?`, [host]);
  } else {
    console.log('   (skipped: no active store)');
  }
}

await db.end();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
