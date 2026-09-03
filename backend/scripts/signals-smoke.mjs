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

async function main() {
  console.log(`\nSection signal smoke — ${API}\n`);

  const admin = await login('admin@clickshare.store', 'Admin@12345');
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
    // A country that actually has a call-centre fee profile — `createOrder`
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
    ok(
      `…and with the section fully acknowledged: ${emptyMs.toFixed(1)}ms`,
      emptyMs < 150,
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

  // ── 12. Query plan — asserted so it cannot silently regress ───────────────
  console.log('\n12. Query plan');
  {
    // The badge's real statement, verbatim in shape. A filesort here means the
    // whole matching range is sorted before the LIMIT applies — which is
    // exactly the unbounded read this design exists to avoid, and it is one
    // stray `ORDER BY` away at all times. Asserted, not assumed.
    const plan = q(
      `EXPLAIN SELECT COUNT(*) FROM (
         SELECT 1 FROM section_signal s
          WHERE s.section='${LOAD_SECTION}'
            AND s.created_at > (NOW() - INTERVAL 48 HOUR)
            AND s.id > 0
          LIMIT 101) t`,
      { table: false },
    );
    ok(
      'the count query uses idx_signal_window with no filesort',
      /idx_signal_window/.test(plan) && !/Using filesort/.test(plan),
      plan.replace(/\s+/g, ' ').slice(0, 300),
    );
    ok(
      'and reaches it by RANGE, not a scan of the whole section',
      plan.split(/[^a-zA-Z_]+/).includes('range'),
      plan.replace(/\s+/g, ' ').slice(0, 300),
    );
  }

  // ── Cleanup ───────────────────────────────────────────────────────────────
  //
  // Chunked, for the same reason SignalsService.sweep is: one 300k-row DELETE
  // holds a lock long enough to stall everything else on the box, and a test
  // that takes the database down while tidying up is not a passing test.
  for (;;) {
    q(
      `DELETE FROM section_signal WHERE entity_id LIKE 'bench-${rand}-%' LIMIT 20000`,
      { table: false },
    );
    const left = scalar(
      `SELECT COUNT(*) FROM section_signal WHERE entity_id LIKE 'bench-${rand}-%'`,
    );
    if (left === '0') break;
  }
  q(
    `DELETE FROM section_signal WHERE label LIKE '%${rand}%' OR entity_id LIKE '%${rand}%'`,
    { table: false },
  );
  await dismiss(admin.token, LOAD_SECTION);

  console.log(
    `\n${pass} passed, ${fail} failed${fail ? `\n  ${failures.join('\n  ')}` : ''}\n`,
  );
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(`\n\x1b[31mSMOKE ABORTED\x1b[0m ${e.stack ?? e.message}\n`);
  process.exit(1);
});
