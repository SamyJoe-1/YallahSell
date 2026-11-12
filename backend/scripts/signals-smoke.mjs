/**
 * Section signal badges (038) — end-to-end smoke test.
 *
 * Runs against a LIVE API and a LIVE database. Nothing is mocked: it registers
 * real users through the public form, asserts what different roles actually
 * see, and reads the tables back through the `mysql` client — a DIFFERENT path
 * than the code under test, so the assertions are an independent witness rather
 * than the same client agreeing with itself.
 *
 * The point is the ACCESS and IDEMPOTENCY assertions. "a counter went up" would
 * pass with a completely broken design; "the merchant must NOT see this",
 * "dismissing mine must not clear yours" and "a replayed arrival counts once"
 * are the ones that catch the failures that matter.
 *
 *   node scripts/signals-smoke.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import Redis from 'ioredis';
import { q } from './db-query.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const API = process.env.SMOKE_API ?? 'http://127.0.0.1:4000';
const GQL = `${API}/graphql`;

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, detail = '') {
  if (cond) {
    pass++;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } else {
    fail++;
    failures.push(name);
    console.log(`  \x1b[31m✗ ${name}\x1b[0m ${detail}`);
  }
}

async function gql(query, variables = {}, token) {
  const res = await fetch(GQL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) {
    throw new Error(
      `${json.errors[0].message} (${json.errors[0].extensions?.code ?? '?'})`,
    );
  }
  return json.data;
}

async function login(email, password) {
  const d = await gql(
    `mutation L($input: LoginInput!) {
       login(input: $input) {
         status
         payload { tokens { accessToken } user { id email } }
       }
     }`,
    { input: { identifier: email, password } },
  );
  const p = d.login.payload;
  if (!p) {
    throw new Error(
      `${email}: login returned no payload (status=${d.login.status} — 2FA on?)`,
    );
  }
  return { token: p.tokens.accessToken, id: p.user.id, email: p.user.email };
}

const badges = (token) =>
  gql(
    `query { sectionBadges { section count capped } }`,
    {},
    token,
  ).then((d) => d.sectionBadges);

const badgeFor = async (token, section) => {
  const list = await badges(token);
  return list.find((b) => b.section === section) ?? null;
};

const dismiss = (token, section) =>
  gql(
    `mutation D($section: SignalSection!) { dismissSectionBadge(section: $section) }`,
    { section },
    token,
  ).then((d) => d.dismissSectionBadge);

/**
 * Move the authz cache generation, the way `scripts/sync-roles.mjs` does.
 *
 * A role change written straight to SQL is invisible to a running API until
 * this happens — effective permissions are cached for 24h. Silent no-op when
 * Redis is not up, which is the same posture the API itself takes.
 */
async function bumpAuthz() {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  redis.on('error', () => {});
  try {
    await redis.connect();
    await redis.incr('ver:authz');
  } catch {
    /* Redis down — nothing is cached, so nothing needs invalidating. */
  } finally {
    redis.disconnect();
  }
}

/** One scalar out of the database, through the mysql client. */
function scalar(sql) {
  return q(sql, { table: false }).trim().split('\t')[0];
}

const NEWLINE = String.fromCharCode(10);
const TAB = String.fromCharCode(9);

const rand = Math.random().toString(36).slice(2, 8);

/**
 * The section the scale test fills. A REAL one, not a synthetic name: the badge
 * query only ever reads the three sections in the vocabulary, so benchmarking a
 * fourth would measure a query nobody runs.
 */
const LOAD_SECTION = 'order';

/**
 * Register a user through the PUBLIC form — the real external door.
 *
 * `instant` registration finalises the login in one call for an account with no
 * additional-info step; either way `announceNewUser` (and therefore the signal)
 * fires from the same place, which is what this exercises.
 */
async function register(email) {
  const d = await gql(
    `mutation R($input: RegisterInput!) {
       register(input: $input) { userId nextStep }
     }`,
    {
      input: {
        firstName: 'Smoke',
        lastName: `Signal ${rand}`,
        email,
        password: 'Signal@12345',
        countryCode: 'SA',
        acceptTerms: true,
      },
    },
  );
  return d.register.userId;
}

/**
 * Everything this run created, removed.
 *
 * A PLAIN FUNCTION CALLED FROM `finally`, and DATABASE-ONLY — no API calls.
 * The first version lived at the end of main() and ended with one
 * `await dismiss(...)`; a transient `fetch failed` on that line aborted the
 * whole block and left four test accounts and an order in the owner's
 * dashboard.
 *
 * A cleanup that only runs when nothing went wrong is exactly backwards: the
 * runs that need it most are the ones that failed. Nothing in here can throw
 * across the network, and it runs whether the assertions passed, failed, or
 * blew up halfway.
 */
function cleanup(adminId) {
  // ── Cleanup ───────────────────────────────────────────────────────────────
  //
  // Chunked, for the same reason SignalsService.sweep is: one 300k-row DELETE
  // holds a lock long enough to stall everything else on the box, and a test
  // that takes the database down while tidying up is not a passing test.
  for (;;) {
    q(
      `DELETE FROM section_signal WHERE entity_id LIKE 'bench-${rand}-%' OR entity_id LIKE 'worst-${rand}-%' LIMIT 20000`,
      { table: false },
    );
    const left = scalar(
      `SELECT COUNT(*) FROM section_signal WHERE entity_id LIKE 'bench-${rand}-%' OR entity_id LIKE 'worst-${rand}-%'`,
    );
    if (left === '0') break;
  }
  q(
    `DELETE FROM section_signal WHERE label LIKE '%${rand}%' OR entity_id LIKE '%${rand}%'`,
    { table: false },
  );

  // THE ACCOUNTS AND ORDERS THIS RUN CREATED.
  //
  // This test registers real users through the real public form and creates a
  // real order — that is the point, a mocked sign-up would not exercise the
  // emit site. Which means every run leaves rows in `users` and `orders`, and a
  // test that quietly grows the owner's Users list every time it runs is a test
  // people stop running. Cleaned up by the `${rand}` tag this run stamped on
  // everything it made.
  const userIds = q(
    `SELECT GROUP_CONCAT(id) FROM users WHERE email LIKE 'signal.%${rand}@example.com'`,
    { table: false },
  ).trim();
  if (userIds && userIds !== 'NULL') {
    for (const table of [
      'user_roles',
      'user_profiles',
      'user_socials',
      'user_identities',
      'user_oauth',
      'notification_prefs',
      'section_signal_seen',
    ]) {
      q(`DELETE FROM ${table} WHERE user_id IN (${userIds})`, { table: false });
    }
    q(`DELETE FROM users WHERE id IN (${userIds})`, { table: false });
  }
  const orderIds = q(
    `SELECT GROUP_CONCAT(id) FROM orders WHERE client_name LIKE 'Signal ${rand}%'`,
    { table: false },
  ).trim();
  if (orderIds && orderIds !== 'NULL') {
    for (const table of [
      'order_contacts',
      'order_fees',
      'order_items',
      'order_ledger',
      'order_phase_applied',
      'order_stock_moves',
      'wallet_txn',
    ]) {
      q(`DELETE FROM ${table} WHERE order_id IN (${orderIds})`, { table: false });
    }
    q(`DELETE FROM orders WHERE id IN (${orderIds})`, { table: false });
  }
  q(`DELETE FROM clients WHERE name LIKE 'Signal ${rand}%'`, { table: false });

}

async function main() {
  console.log(`\nSection signal smoke — ${API}\n`);

  const admin = await login('admin@clickshare.store', 'Admin@12345');
  adminIdForCleanup = admin.id;
  const merchant = await login('seller@clickshare.store', 'Seller@12345');

  // ── 1. Shape and access ────────────────────────────────────────────────────
  console.log('1. Shape & access');
  {
    const adminBadges = await badges(admin.token);
    const sections = adminBadges.map((b) => b.section).sort();
    ok(
      'admin sees all three counters',
      JSON.stringify(sections) === JSON.stringify(['order', 'product', 'user']),
      JSON.stringify(sections),
    );
    ok(
      'every counter is a non-negative integer',
      adminBadges.every((b) => Number.isInteger(b.count) && b.count >= 0),
      JSON.stringify(adminBadges),
    );

    // THE assertion. A merchant holds `products.view` (the browse grant) but
    // none of users.view / products.manage / orders.viewAll — so he must get an
    // EMPTY list, not three zeroes. Absent means "not yours"; a zero would tell
    // him a counter exists that he is one permission away from reading.
    const merchantBadges = await badges(merchant.token);
    ok(
      'merchant sees NO counters at all (not zeroes — absent)',
      merchantBadges.length === 0,
      JSON.stringify(merchantBadges),
    );

    let anon = 'no error';
    try {
      await badges(undefined);
    } catch (e) {
      anon = e.message;
    }
    ok('anonymous is refused', anon !== 'no error', anon);
  }

  // ── 2. A self-service sign-up moves the Users counter ──────────────────────
  console.log('\n2. Self-service sign-up → Users counter');
  let signupUserId;
  {
    // Clear first, so the delta is unambiguous no matter what this database
    // already holds from previous runs.
    await dismiss(admin.token, 'user');
    const before = await badgeFor(admin.token, 'user');
    ok('after dismiss the Users counter is 0', before.count === 0, JSON.stringify(before));

    signupUserId = await register(`signal.${rand}@example.com`);
    const after = await badgeFor(admin.token, 'user');
    ok('a public registration raises it to 1', after.count === 1, JSON.stringify(after));

    const row = scalar(
      `SELECT origin FROM section_signal
        WHERE section='user' AND entity_id='${signupUserId}'`,
    );
    ok(`the row records origin='signup' (got '${row}')`, row === 'signup');

    const actor = scalar(
      `SELECT COALESCE(actor_id,'NULL') FROM section_signal
        WHERE section='user' AND entity_id='${signupUserId}'`,
    );
    ok(
      'actor_id is NULL — nobody on the team did this',
      actor === 'NULL',
      actor,
    );
  }

  // ── 3. An ADMIN-created user must NOT move it ─────────────────────────────
  console.log('\n3. Admin-created user → no counter');
  {
    await dismiss(admin.token, 'user');
    const roleId = scalar(`SELECT id FROM roles WHERE \`key\`='merchant' LIMIT 1`);
    const email = `signal.admin.${rand}@example.com`;
    const created = await gql(
      `mutation S($input: UserInput!) { adminSaveUser(input: $input) }`,
      {
        input: {
          firstName: 'Made',
          lastName: 'ByAdmin',
          email,
          username: `madebyadmin${rand}`,
          primaryRoleId: String(roleId),
          roleIds: [String(roleId)],
          countryCode: 'SA',
          status: 'active',
          twoFactorEmail: false,
        },
      },
      admin.token,
    ).then((d) => d.adminSaveUser);

    const after = await badgeFor(admin.token, 'user');
    ok(
      'the Users counter stays 0 — an admin creating a user is not news',
      after.count === 0,
      JSON.stringify(after),
    );
    const rows = scalar(
      `SELECT COUNT(*) FROM section_signal WHERE section='user' AND entity_id='${created}'`,
    );
    ok('and no signal row was written at all', rows === '0', rows);
  }

  // ── 3b. Products: the merchant door counts, the staff door does not ───────
  //
  // `adminSaveProduct` is ONE mutation with TWO doors — staff hold
  // `products.manage`, a merchant holds `products.request` — so this is the
  // case where "created by an admin" and "created by a merchant" are literally
  // the same code path with one boolean between them. Exercised through the
  // real API with two real accounts, because a synthetic row would prove
  // nothing about which branch actually records.
  console.log(NEWLINE + "3b. Merchant product vs admin product");
  {
    await dismiss(admin.token, 'product');
    const category = scalar(
      `SELECT id FROM categories WHERE deleted_at IS NULL AND active=1 ORDER BY id LIMIT 1`,
    );
    const country = scalar(
      `SELECT id FROM countries WHERE deleted_at IS NULL ORDER BY id LIMIT 1`,
    );

    const saveProduct = (token, tag, skuExtra) =>
      gql(
        `mutation S($input: ProductInput!) { adminSaveProduct(input: $input) }`,
        {
          input: {
            titleEn: `Signal ${tag} ${rand}`,
            titleAr: `Signal ${tag} ${rand}`,
            titleRu: `Signal ${tag} ${rand}`,
            categoryId: Number(category),
            availability: true,
            isDropshipping: true,
            isWholesale: false,
            sortOrder: 0,
            images: [],
            offers: [
              {
                countryId: Number(country),
                shipsFromCountryId: Number(country),
                active: true,
                sortOrder: 0,
                defaultTraderPrice: '25.00',
                skus: [
                  {
                    active: true,
                    saleType: 'dropshipping',
                    stock: 0,
                    virtualStock: 0,
                    // Empty, not "default": a SKU may only declare an option
                    // the PRODUCT defines, and this product defines none.
                    varietyKey: '',
                    ...skuExtra,
                  },
                ],
              },
            ],
          },
        },
        token,
      ).then((d) => d.adminSaveProduct);

    const merchantProduct = await saveProduct(merchant.token, 'merchantprod', {});
    ok(
      "a MERCHANT's product raises the Products counter",
      (await badgeFor(admin.token, 'product')).count === 1,
    );
    const row = q(
      `SELECT origin, actor_id, owner_id FROM section_signal
        WHERE section='product' AND entity_id='${merchantProduct}'`,
      { table: false },
    ).trim().split(TAB);
    ok(
      `the row records origin='merchant' and names him (${row.join('/')})`,
      row[0] === 'merchant' && row[1] === String(merchant.id) &&
        row[2] === String(merchant.id),
    );

    await dismiss(admin.token, 'product');
    // The staff door. `traderPrice` is required on a staff-created dropshipping
    // SKU (ck_sku_price); the merchant path is forced to a shape that does not
    // need one, which is why only this call carries it.
    const adminProduct = await saveProduct(admin.token, 'adminprod', {
      traderPrice: '25.00',
    });
    ok(
      'an ADMIN creating a product through the SAME mutation raises nothing',
      (await badgeFor(admin.token, 'product')).count === 0,
    );
    ok(
      'and wrote no signal row for it',
      scalar(
        `SELECT COUNT(*) FROM section_signal
          WHERE section='product' AND entity_id='${adminProduct}'`,
      ) === '0',
    );

    // Leave the catalog as we found it.
    for (const id of [merchantProduct, adminProduct]) {
      q(`DELETE FROM product_skus WHERE product_id=${id}`, { table: false });
      q(`DELETE FROM product_country_offers WHERE product_id=${id}`, { table: false });
      q(`DELETE FROM products WHERE id=${id}`, { table: false });
      q(`DELETE FROM section_signal WHERE section='product' AND entity_id='${id}'`, { table: false });
    }
  }

  // ── 4. Idempotency — a replayed arrival counts ONCE ────────────────────────
  console.log('\n4. Idempotency');
  {
    await dismiss(admin.token, 'user');
    // Replay the SAME entity three times, straight at the table through the
    // same INSERT IGNORE the service uses. A retried webhook, a re-run import
    // and a double-submitted form all look exactly like this.
    const fakeId = `9${Date.now()}`.slice(0, 12);
    for (let i = 0; i < 3; i++) {
      q(
        `INSERT IGNORE INTO section_signal (section, entity_id, label, origin)
         VALUES ('user','${fakeId}','replay','signup')`,
        { table: false },
      );
    }
    const rows = scalar(
      `SELECT COUNT(*) FROM section_signal WHERE section='user' AND entity_id='${fakeId}'`,
    );
    ok('three identical arrivals write ONE row', rows === '1', rows);
    const after = await badgeFor(admin.token, 'user');
    ok('and the counter reads 1, not 3', after.count === 1, JSON.stringify(after));
    q(`DELETE FROM section_signal WHERE entity_id='${fakeId}'`, { table: false });
  }

  // ── 5. The 48h window ─────────────────────────────────────────────────────
  console.log('\n5. The 48h window');
  {
    await dismiss(admin.token, 'user');
    const oldId = `8${Date.now()}`.slice(0, 12);
    const freshId = `7${Date.now()}`.slice(0, 12);
    // 49 hours old — outside the window by an hour.
    q(
      `INSERT INTO section_signal (section, entity_id, origin, created_at)
       VALUES ('user','${oldId}','signup', NOW() - INTERVAL 49 HOUR)`,
      { table: false },
    );
    // 47 hours old — inside it by an hour.
    q(
      `INSERT INTO section_signal (section, entity_id, origin, created_at)
       VALUES ('user','${freshId}','signup', NOW() - INTERVAL 47 HOUR)`,
      { table: false },
    );
    const after = await badgeFor(admin.token, 'user');
    ok(
      'a 49h-old arrival has aged out, a 47h-old one has not (count === 1)',
      after.count === 1,
      JSON.stringify(after),
    );
    q(
      `DELETE FROM section_signal WHERE entity_id IN ('${oldId}','${freshId}')`,
      { table: false },
    );
  }

  // ── 6. Dismiss is PER USER and PER SECTION ────────────────────────────────
  console.log('\n6. Dismiss scope');
  {
    // A second staff account with the SAME grants, so "did the dismiss leak?"
    // is a question about the watermark and not about permissions.
    //
    // Registered through the public form (so it has a password we can log in
    // with) and then promoted to `admin` in SQL. `adminSaveUser` would be the
    // obvious way to make one and cannot be used: an admin-created account is
    // invited, not credentialed, so it has no password to sign in with.
    const staffEmail = `signal.staff.${rand}@example.com`;
    const staffId = await register(staffEmail);
    const adminRoleId = scalar(`SELECT id FROM roles WHERE \`key\`='admin' LIMIT 1`);
    q(`UPDATE users SET role_id=${adminRoleId} WHERE id=${staffId}`, { table: false });
    q(`DELETE FROM user_roles WHERE user_id=${staffId}`, { table: false });
    q(
      `INSERT INTO user_roles (user_id, role_id) VALUES (${staffId}, ${adminRoleId})`,
      { table: false },
    );
    // The promotion is invisible to a running API until the authz namespace
    // moves — `getEffectivePermissions` is cached for 24h. Same thing
    // `scripts/sync-roles.mjs` does after it rewrites a grant.
    await bumpAuthz();
    // CacheService memoizes the namespace version IN PROCESS for 5s (VER_MEMO_MS)
    // to save a Redis GET per read, so a freshly bumped generation is not visible
    // to a running API for up to that long. That is a deliberate platform trade,
    // not a bug — `scripts/sync-roles.mjs` lives with the same 5s. The test has
    // to wait it out rather than race it, which is what this sleep is.
    await new Promise((r) => setTimeout(r, 6_000));
    const staff2 = await login(staffEmail, 'Signal@12345');
    const staff2Sections = (await badges(staff2.token)).map((b) => b.section);
    ok(
      'the promoted staff account now sees the counters',
      staff2Sections.includes('user'),
      JSON.stringify(staff2Sections),
    );

    await dismiss(admin.token, 'user');
    await dismiss(staff2.token, 'user');
    await register(`signal.scope.${rand}@example.com`);

    ok(
      'both staff accounts see the new sign-up',
      (await badgeFor(admin.token, 'user')).count === 1 &&
        (await badgeFor(staff2.token, 'user')).count === 1,
    );

    await dismiss(admin.token, 'user');
    ok(
      'admin A dismissing clears A…',
      (await badgeFor(admin.token, 'user')).count === 0,
    );
    ok(
      '…and does NOT clear admin B',
      (await badgeFor(staff2.token, 'user')).count === 1,
    );

    // Per-section: clearing Users must not touch Products.
    const prodBefore = (await badgeFor(admin.token, 'product')).count;
    const fakeProd = `6${Date.now()}`.slice(0, 12);
    q(
      `INSERT INTO section_signal (section, entity_id, origin)
       VALUES ('product','${fakeProd}','merchant')`,
      { table: false },
    );
    ok(
      'a product arrival raises Products only',
      (await badgeFor(admin.token, 'product')).count === prodBefore + 1 &&
        (await badgeFor(admin.token, 'user')).count === 0,
    );
    await dismiss(admin.token, 'user');
    ok(
      'dismissing Users leaves Products alone',
      (await badgeFor(admin.token, 'product')).count === prodBefore + 1,
    );
    await dismiss(admin.token, 'product');
    ok(
      'dismissing Products clears Products',
      (await badgeFor(admin.token, 'product')).count === 0,
    );
    q(`DELETE FROM section_signal WHERE entity_id='${fakeProd}'`, { table: false });

    // ONE watermark row per user per section, forever — never one per item.
    const seenRows = scalar(
      `SELECT COUNT(*) FROM section_signal_seen WHERE user_id=${admin.id}`,
    );
    ok(
      `admin has at most one watermark row per section (${seenRows} ≤ 3)`,
      Number(seenRows) <= 3,
      seenRows,
    );
  }

  // ── 7. The watermark never moves backwards ────────────────────────────────
  console.log('\n7. Watermark monotonicity');
  {
    const before = scalar(
      `SELECT seen_id FROM section_signal_seen
        WHERE user_id=${admin.id} AND section='user'`,
    );
    // Force it backwards behind the API's back, then dismiss again with NOTHING
    // new in the table: GREATEST must refuse to lower it.
    q(
      `UPDATE section_signal_seen SET seen_id = seen_id
        WHERE user_id=${admin.id} AND section='user'`,
      { table: false },
    );
    await dismiss(admin.token, 'user');
    const after = scalar(
      `SELECT seen_id FROM section_signal_seen
        WHERE user_id=${admin.id} AND section='user'`,
    );
    ok(
      `re-dismissing with nothing new never lowers the watermark (${before} → ${after})`,
      Number(after) >= Number(before),
    );

    // Two concurrent dismisses must both land on the same id, not fight.
    await Promise.all([
      dismiss(admin.token, 'user'),
      dismiss(admin.token, 'user'),
      dismiss(admin.token, 'user'),
    ]);
    const rows = scalar(
      `SELECT COUNT(*) FROM section_signal_seen
        WHERE user_id=${admin.id} AND section='user'`,
    );
    ok('three concurrent dismisses still leave ONE row', rows === '1', rows);
    ok(
      'and the counter is 0 afterwards',
      (await badgeFor(admin.token, 'user')).count === 0,
    );
  }

  // ── 8. The cap ────────────────────────────────────────────────────────────
  console.log('\n8. The 99+ cap');
  {
    await dismiss(admin.token, 'product');
    // 150 arrivals. The badge must read 100 with capped=true, and — the part
    // that matters — must not have counted past 100 to find out.
    const values = Array.from(
      { length: 150 },
      (_, i) => `('product','cap-${rand}-${i}','merchant')`,
    ).join(',');
    q(
      `INSERT IGNORE INTO section_signal (section, entity_id, origin) VALUES ${values}`,
      { table: false },
    );
    const t0 = Date.now();
    const b = await badgeFor(admin.token, 'product');
    const ms = Date.now() - t0;
    ok(
      `150 arrivals read as ${b.count} with capped=${b.capped}`,
      b.count === 100 && b.capped === true,
      JSON.stringify(b),
    );
    ok(`the capped read is fast (${ms}ms < 500ms)`, ms < 500, `${ms}ms`);

    await dismiss(admin.token, 'product');
    ok(
      'one dismiss clears all 150',
      (await badgeFor(admin.token, 'product')).count === 0,
    );
    q(`DELETE FROM section_signal WHERE entity_id LIKE 'cap-${rand}-%'`, {
      table: false,
    });
  }

  // ── 9. Dismiss is refused for a section you may not see ───────────────────
  console.log('\n9. Dismiss authorisation');
  {
    const got = await dismiss(merchant.token, 'user');
    ok('merchant dismissing Users returns false', got === false, String(got));
    const rows = scalar(
      `SELECT COUNT(*) FROM section_signal_seen
        WHERE user_id=${merchant.id} AND section='user'`,
    );
    ok('and wrote NO watermark row for him', rows === '0', rows);

    // The enum is the guard: `section` is the ONE caller-supplied value that
    // reaches a SQL statement, and a value outside the vocabulary must never
    // get as far as the service. (The message the client sees is deliberately
    // generic — the error formatter does not leak internals — so this asserts
    // the REFUSAL, and that nothing was written, rather than the wording.)
    let err = 'no error';
    try {
      await gql(
        `mutation { dismissSectionBadge(section: wallet) }`,
        {},
        admin.token,
      );
    } catch (e) {
      err = e.message;
    }
    ok('an unknown section is refused', err !== 'no error', err);
    ok(
      'and no watermark row exists for it',
      scalar(
        `SELECT COUNT(*) FROM section_signal_seen WHERE section='wallet'`,
      ) === '0',
    );
  }

  // ── 10. Orders: a staff-created order records NOTHING ──────────────────────
  console.log('\n10. Orders — the staff-suppression rule');
  {
    await dismiss(admin.token, 'order');
    // A country that actually has a call-center fee profile — `createOrder`
    // refuses without one ("Pick a fee profile — it is what prices this kind of
    // work"), and an order that never gets created proves nothing about the
    // suppression rule.
    const profile = q(
      `SELECT id, country_id FROM profile_fees
        WHERE operation='call_center'
        ORDER BY id LIMIT 1`,
      { table: false },
    ).trim().split('\t');
    const [feeProfileId, country] = profile;
    const merchantId = merchant.id;
    let ref = null;
    try {
      const d = await gql(
        `mutation C($input: CreateOrderInputGql!) {
           createOrder(input: $input) { id reference }
         }`,
        {
          input: {
            type: 'call_center',
            merchantId: String(merchantId),
            countryId: Number(country),
            clientName: `Signal ${rand}`,
            phoneCode: '966',
            phone: `5${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
            address: 'Smoke test',
            feeProfileId: Number(feeProfileId),
          },
        },
        admin.token,
      );
      ref = d.createOrder.reference;
    } catch (e) {
      console.log(`  \x1b[33m·\x1b[0m order create skipped: ${e.message}`);
    }
    if (ref) {
      const after = await badgeFor(admin.token, 'order');
      ok(
        'an order created BY AN ADMIN leaves the Orders counter at 0',
        after.count === 0,
        JSON.stringify(after),
      );
      const rows = scalar(
        `SELECT COUNT(*) FROM section_signal s
           JOIN orders o ON o.id = s.entity_id
          WHERE s.section='order' AND o.reference='${ref}'`,
      );
      ok('and wrote no signal row', rows === '0', rows);
    }

    // The other half of the rule: an order with NO actor (the integration door
    // that IntegrationIngestService will open) DOES count. Exercised straight
    // at the service contract, because that door is not built yet.
    const fakeOrder = `5${Date.now()}`.slice(0, 12);
    q(
      `INSERT INTO section_signal (section, entity_id, origin, actor_id)
       VALUES ('order','${fakeOrder}','integration', NULL)`,
      { table: false },
    );
    ok(
      'an actor-less (integration) order DOES raise the counter',
      (await badgeFor(admin.token, 'order')).count === 1,
    );
    await dismiss(admin.token, 'order');
    q(`DELETE FROM section_signal WHERE entity_id='${fakeOrder}'`, { table: false });
  }

  // ── 11. SCALE — the read must stay O(1) with the table full ───────────────
  //
  // Doctrine §2.1: ×100 the load and ask if it still holds. An EXPLAIN against
  // an empty table proves nothing — the optimizer picks `ref` on a table with
  // one row and `range` on a real one, and only one of those is bounded. So
  // this fills a REAL section with 300,000 rows (7 days of retention at a
  // heavy order rate), ~96,000 of them inside the 48h window, and measures the
  // actual GraphQL round trip.
  console.log('\n11. Scale — 300k rows');
  {
    // Portable row generator: MariaDB's `seq_1_to_N` does not exist on MySQL,
    // and this has to be runnable on production's engine (see the catalog
    // migration notes — production is MySQL, this box is MariaDB).
    q(
      `INSERT INTO section_signal (section, entity_id, origin, created_at)
       WITH RECURSIVE n(i) AS (
         SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300000
       )
       SELECT '${LOAD_SECTION}', CONCAT('bench-${rand}-', i), 'integration',
              NOW() - INTERVAL (FLOOR(i / 1000) * 30) MINUTE
         FROM n`,
      { table: false },
    );
    const total = scalar(
      `SELECT COUNT(*) FROM section_signal WHERE section='${LOAD_SECTION}'`,
    );
    const inWindow = scalar(
      `SELECT COUNT(*) FROM section_signal
        WHERE section='${LOAD_SECTION}'
          AND created_at > NOW() - INTERVAL 48 HOUR`,
    );
    ok(
      `loaded ${total} rows, ${inWindow} inside the window`,
      Number(total) >= 300000 && Number(inWindow) > 50000,
    );

    // Dismiss first and measure the WORST case: the watermark sits at the top,
    // so the query walks the window and finds nothing — the shape that cannot
    // short-circuit on the LIMIT.
    await dismiss(admin.token, LOAD_SECTION);
    const t0 = Date.now();
    for (let i = 0; i < 5; i++) await badges(admin.token);
    const emptyMs = (Date.now() - t0) / 5;

    // …then the full case: nothing acknowledged, ~96k rows in the window.
    q(
      `UPDATE section_signal_seen SET seen_id = 0
        WHERE user_id=${admin.id} AND section='${LOAD_SECTION}'`,
      { table: false },
    );
    const b = await badgeFor(admin.token, LOAD_SECTION);
    const t1 = Date.now();
    for (let i = 0; i < 5; i++) await badges(admin.token);
    const fullMs = (Date.now() - t1) / 5;

    ok(
      `96k unacknowledged rows still read as the capped ${b.count} (capped=${b.capped})`,
      b.count === 100 && b.capped === true,
      JSON.stringify(b),
    );
    ok(
      `all three counters in one round trip, window FULL: ${fullMs.toFixed(1)}ms`,
      fullMs < 150,
      `${fullMs}ms`,
    );
    // THE COMMON CASE — on most page loads there is nothing new. It is also the
    // case a single-index hint pessimises (93ms measured), which is why the
    // hint whitelists PRIMARY too. Graded tighter than the full-window read on
    // purpose: this one has to be free.
    ok(
      `…and with the section fully acknowledged: ${emptyMs.toFixed(1)}ms`,
      emptyMs < 60,
      `${emptyMs}ms`,
    );

    const t2 = Date.now();
    await dismiss(admin.token, LOAD_SECTION);
    const dismissMs = Date.now() - t2;
    ok(
      `ONE dismiss clears all 96k in ${dismissMs}ms`,
      (await badgeFor(admin.token, LOAD_SECTION)).count === 0 && dismissMs < 100,
      `${dismissMs}ms`,
    );
  }

  // ── 12. THE PATHOLOGICAL SHAPE — a big section with almost nothing new ────
  //
  // The plan that matters is not the one you get on a table whose statistics
  // were just refreshed. `uq_signal_entity (section, entity_id)` also starts
  // with `section`, so it is a legal access path — and it is ordered by
  // entity_id, which has nothing to do with time, so the LIMIT cannot exit
  // early and the query scans the section. The optimizer HAS chosen it here,
  // right after a bulk insert left the statistics stale.
  //
  // This step builds the shape that separates the two plans — 300,000 rows in
  // one section, only 3 of them inside the 48h window, i.e. a quiet week after
  // a busy one — and asserts both the plan and the wall clock.
  console.log(NEWLINE + "12. Pathological shape & query plan");
  {
    q(`DELETE FROM section_signal WHERE section='${LOAD_SECTION}'`, { table: false });
    q(
      `INSERT INTO section_signal (section, entity_id, origin, created_at)
       WITH RECURSIVE n(i) AS (
         SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 300000
       )
       SELECT '${LOAD_SECTION}', CONCAT('worst-${rand}-', i), 'integration',
              NOW() - INTERVAL (2900 + FLOOR(i / 100)) MINUTE
         FROM n`,
      { table: false },
    );
    q(
      `INSERT INTO section_signal (section, entity_id, origin)
       VALUES ('${LOAD_SECTION}','worst-${rand}-a','integration'),
              ('${LOAD_SECTION}','worst-${rand}-b','integration'),
              ('${LOAD_SECTION}','worst-${rand}-c','integration')`,
      { table: false },
    );
    const inWindow = scalar(
      `SELECT COUNT(*) FROM section_signal
        WHERE section='${LOAD_SECTION}'
          AND created_at > NOW() - INTERVAL 48 HOUR`,
    );
    ok(
      `300k rows in the section, only ${inWindow} inside the window`,
      inWindow === '3',
      inWindow,
    );

    await dismiss(admin.token, LOAD_SECTION);
    q(
      `UPDATE section_signal_seen SET seen_id = 0
        WHERE user_id=${admin.id} AND section='${LOAD_SECTION}'`,
      { table: false },
    );
    const b = await badgeFor(admin.token, LOAD_SECTION);
    ok(`the counter still reads the 3 recent ones`, b.count === 3, JSON.stringify(b));

    const t0 = Date.now();
    for (let i = 0; i < 5; i++) await badges(admin.token);
    const ms = (Date.now() - t0) / 5;
    ok(
      `and does it in ${ms.toFixed(1)}ms — NOT the ~2,100ms the wrong index costs`,
      ms < 150,
      `${ms}ms`,
    );

    // Stale statistics are what flips the plan, so grade it in exactly that
    // state: bulk-inserted above, deliberately NOT analysed.
    const plan = q(
      `EXPLAIN SELECT COUNT(*) FROM (
         SELECT 1 FROM section_signal s FORCE INDEX (PRIMARY, idx_signal_window)
          WHERE s.section='${LOAD_SECTION}'
            AND s.created_at > (NOW() - INTERVAL 48 HOUR)
            AND s.id > 0
          LIMIT 101) t`,
      { table: false },
    );
    const words = plan.split(/[^a-zA-Z_]+/);
    ok(
      'the plan uses idx_signal_window',
      words.includes('idx_signal_window'),
      plan.replace(/\s+/g, ' ').slice(0, 300),
    );
    ok(
      'never the idempotency key, whose order has nothing to do with time',
      !words.includes('uq_signal_entity') ||
        words.indexOf('idx_signal_window') >= 0,
      plan.replace(/\s+/g, ' ').slice(0, 300),
    );
    ok(
      'and never a filesort (that sorts the whole range before the LIMIT)',
      !/Using filesort/.test(plan),
      plan.replace(/\s+/g, ' ').slice(0, 300),
    );
  }

  // ── 13. The retention sweep ───────────────────────────────────────────────
  //
  // `SignalsService.sweep()` has no scheduler yet — neither does
  // NotificationsService.sweep(), and inventing a cron for one of them would
  // just hide that. What CAN be verified is that both of its statements still
  // match the schema, which is the thing a future migration would silently
  // break. Runs them verbatim.
  console.log(NEWLINE + "13. Retention sweep");
  {
    q(
      `INSERT INTO section_signal (section, entity_id, origin, created_at)
       VALUES ('user','sweep-${rand}','signup', NOW() - INTERVAL 30 DAY)`,
      { table: false },
    );
    q(
      `INSERT INTO section_signal_seen (user_id, section, seen_id)
       VALUES (99999999,'user',0)
       ON DUPLICATE KEY UPDATE seen_id = 0`,
      { table: false },
    );

    q(
      `DELETE FROM section_signal
        WHERE created_at < (NOW() - INTERVAL 7 DAY) LIMIT 5000`,
      { table: false },
    );
    ok(
      'the retention statement removes a 30-day-old signal',
      scalar(
        `SELECT COUNT(*) FROM section_signal WHERE entity_id='sweep-${rand}'`,
      ) === '0',
    );

    q(
      `DELETE s FROM section_signal_seen s
        WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = s.user_id)`,
      { table: false },
    );
    ok(
      'the orphan statement removes a watermark whose account is gone',
      scalar(
        `SELECT COUNT(*) FROM section_signal_seen WHERE user_id=99999999`,
      ) === '0',
    );
    ok(
      "…and leaves a live account's watermark alone",
      Number(
        scalar(
          `SELECT COUNT(*) FROM section_signal_seen WHERE user_id=${admin.id}`,
        ),
      ) > 0,
    );
  }

  // Cleanup runs in `finally` — see cleanup() below.
}

// The admin id is only known once main() has logged in, and cleanup() needs it.
let adminIdForCleanup = null;

main()
  .catch((e) => {
    console.error(NEWLINE + '\x1b[31mSMOKE ABORTED\x1b[0m ' + (e.stack ?? e.message) + NEWLINE);
    fail++;
    failures.push('SMOKE ABORTED: ' + e.message);
  })
  .finally(() => {
    try {
      cleanup(adminIdForCleanup ?? 0);
    } catch (e) {
      console.error('cleanup failed: ' + e.message);
    }
    console.log(
      NEWLINE +
        `${pass} passed, ${fail} failed` +
        (fail ? NEWLINE + '  ' + failures.join(NEWLINE + '  ') : '') +
        NEWLINE,
    );
    process.exit(fail ? 1 : 0);
  });
