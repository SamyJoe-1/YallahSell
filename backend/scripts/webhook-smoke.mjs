/**
 * Webhook ingress smoke test (015).
 *
 * Exercises the whole funnel against a RUNNING server with REAL HTTP requests
 * and a REAL seeded integration: authentication, the no-information-leak
 * property of rejections, HMAC verification, replay protection, passive
 * verification, the paused state, and the delivery counters. Everything it
 * creates is deleted in the `finally`.
 *
 * It is an integration test, not a unit test, and that is the point — the
 * things most worth checking here (raw-body HMAC, Express middleware ordering,
 * Redis SET NX) are precisely the ones that pass in isolation and fail wired up.
 *
 *   # server must be running with a known key
 *   PORT=4001 SECRETS_KEY=$KEY npm run start
 *   TEST_BASE=http://localhost:4001 TEST_SECRETS_KEY=$KEY node scripts/webhook-smoke.mjs
 *
 * TEST_SECRETS_KEY must MATCH the server's SECRETS_KEY: the HMAC section seals
 * an app secret the way the app would, and the server has to be able to open
 * it. Without the variable that section is skipped rather than silently passed.
 */
import mariadb from 'mariadb';
import dotenv from 'dotenv';
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

dotenv.config({ path: '.env' });
const BASE = process.env.TEST_BASE ?? 'http://localhost:4001';

const u = new URL(process.env.CATALOG_DATABASE_URL);
const c = await mariadb.createConnection({
  host: u.hostname, port: u.port || 3306,
  user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
  database: u.pathname.slice(1),
});

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { console.log(`  ok    ${name}`); pass++; }
  else { console.log(`  FAIL  ${name} ${detail}`); fail++; }
};

const post = async (path, { body = '{}', headers = {} } = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

const ID = '9911223';
// Event ids must be unique PER RUN: the replay guard keeps them in Redis for
// 48h, so reusing `evt-1-${RUN}` makes the second run's first delivery a duplicate.
const RUN = Date.now().toString(36);
const token = randomBytes(32).toString('base64url');
const hash = createHash('sha256').update(token).digest('hex');
// The app secret must be sealed with the SAME SECRETS_KEY the server runs with,
// so HMAC-enforced mode is exercised separately below via the unconfigured path.
const country = (await c.query('SELECT id FROM countries LIMIT 1'))[0].id;

try {
  await c.query('DELETE FROM integrations WHERE id = ?', [ID]);
  const sh = await c.query(
    'INSERT INTO integration_shopify (user_id, store_name) VALUES (?,?)',
    [1n, 'webhook-test-store'],
  );
  const shopifyId = Number(sh.insertId);
  await c.query(
    `INSERT INTO integrations (id,user_id,country_id,type,label,market,status,secret_hash,shopify_id)
     VALUES (?,?,?,'shopify',?, 'dropshipping', 0, ?, ?)`,
    [ID, 1n, country, `webhook-test-${Date.now()}`, hash, shopifyId],
  );

  console.log('\nAuthentication');
  check('no token is rejected',
    (await post(`/webhook/shopify/${ID}`)).json?.status === 'rejected');
  check('wrong token is rejected',
    (await post(`/webhook/shopify/${ID}?t=${'x'.repeat(43)}`)).json?.status === 'rejected');
  {
    const r = await post(`/webhook/shopify/9999999?t=${token}`);
    check('valid token on a mismatched path id is rejected',
      r.json?.status === 'rejected');
  }
  {
    const r = await post(`/webhook/custom/${ID}?t=${token}`);
    check('valid token on the wrong type is rejected', r.json?.status === 'rejected');
  }

  console.log('\nRejections leak nothing');
  {
    const a = await post(`/webhook/shopify/${ID}?t=${'x'.repeat(43)}`);
    const b = await post(`/webhook/shopify/0000001?t=${'x'.repeat(43)}`);
    check('unknown token and unknown id are indistinguishable',
      a.status === b.status && JSON.stringify(a.json) === JSON.stringify(b.json),
      `${JSON.stringify(a.json)} vs ${JSON.stringify(b.json)}`);
    check('every response is HTTP 200 (Shopify must not retry a forgery)',
      a.status === 200 && b.status === 200);
  }

  console.log('\nAccepted delivery');
  const order = (n) => JSON.stringify({
    id: n, order_number: n, total_price: '250.00', currency: 'SAR',
    shipping_address: { first_name: 'A', last_name: 'B', phone: '+966500000000', city: 'Riyadh', address1: 'St 1' },
    line_items: [{ sku: 'TEST-SKU', quantity: 2, price: '125.00' }],
  });
  {
    const r = await post(`/webhook/shopify/${ID}?t=${token}`, {
      body: order(1001),
      headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-1-${RUN}`, 'X-Shopify-Shop-Domain': `wh-${RUN}.myshopify.com` },
    });
    check('signed-less delivery accepted (no app secret configured)', r.json?.status === 'ok', JSON.stringify(r.json));
  }

  console.log('\nReplay protection');
  {
    const r = await post(`/webhook/shopify/${ID}?t=${token}`, {
      body: order(1001),
      headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-1-${RUN}` },
    });
    check('same X-Shopify-Webhook-Id is ignored as a duplicate',
      r.json?.message === 'duplicate ignored', JSON.stringify(r.json));
  }
  {
    const r = await post(`/webhook/shopify/${ID}?t=${token}`, {
      body: order(1002),
      headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-2-${RUN}` },
    });
    check('a genuinely new event id is accepted', r.json?.status === 'ok');
  }

  console.log('\nPassive verification + counters');
  await new Promise((r) => setTimeout(r, 1500)); // fire-and-forget ingest
  {
    const row = (await c.query('SELECT verified_at, status, orders_received FROM integrations WHERE id = ?', [ID]))[0];
    check('first inbound call verified the integration', row.verified_at !== null);
    check('and switched it live', row.status === 1);
    check('orders_received counted both accepted deliveries',
      Number(row.orders_received) === 2, `got ${row.orders_received}`);
    const shop = (await c.query('SELECT shop_domain FROM integration_shopify WHERE id = ?', [shopifyId]))[0];
    check('shop domain claimed from X-Shopify-Shop-Domain',
      shop.shop_domain === `wh-${RUN}.myshopify.com`, `got ${shop.shop_domain}`);
  }

  console.log('\nPaused connection');
  await c.query('UPDATE integrations SET status = 0 WHERE id = ?', [ID]);
  {
    const r = await post(`/webhook/shopify/${ID}?t=${token}`, {
      body: order(1003),
      headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-3-${RUN}` },
    });
    check('a paused integration ignores deliveries', r.json?.message === 'integration is paused', JSON.stringify(r.json));
  }

  console.log('\nHMAC enforcement (app secret present)');
  {
    // Seal a known secret with the server's own key so the server can open it.
    const key = process.env.TEST_SECRETS_KEY;
    if (!key) {
      console.log('  skip  needs TEST_SECRETS_KEY matching the server');
    } else {
      const appSecret = 'shpss_test_secret';
      // Same wire format as src/common/crypto/secret-box.ts:
      // [version:1][iv:12][tag:16][ciphertext]
      const seal = (pt) => {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
        const body = Buffer.concat([cipher.update(pt, 'utf8'), cipher.final()]);
        return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), body]);
      };
      await c.query('UPDATE integration_shopify SET api_secret_enc = ? WHERE id = ?', [seal(appSecret), shopifyId]);
      await c.query('UPDATE integrations SET status = 1 WHERE id = ?', [ID]);

      const body = order(2001);
      const good = createHmac('sha256', appSecret).update(Buffer.from(body)).digest('base64');
      const r1 = await post(`/webhook/shopify/${ID}?t=${token}`, {
        body, headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-h1-${RUN}`, 'X-Shopify-Hmac-Sha256': good },
      });
      check('correct HMAC is accepted', r1.json?.status === 'ok', JSON.stringify(r1.json));

      const r2 = await post(`/webhook/shopify/${ID}?t=${token}`, {
        body, headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-h2-${RUN}`, 'X-Shopify-Hmac-Sha256': good.replace(/^./, 'Z') },
      });
      check('tampered HMAC is rejected', r2.json?.status === 'rejected', JSON.stringify(r2.json));

      const r3 = await post(`/webhook/shopify/${ID}?t=${token}`, {
        body, headers: { 'X-Shopify-Topic': 'orders/create', 'X-Shopify-Webhook-Id': `evt-h3-${RUN}` },
      });
      check('missing HMAC is rejected once a secret is configured',
        r3.json?.status === 'rejected', JSON.stringify(r3.json));
    }
  }
} finally {
  await c.query('DELETE FROM integrations WHERE id = ?', [ID]);
  await c.query("DELETE FROM integration_shopify WHERE store_name = 'webhook-test-store'");
  await c.end();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
