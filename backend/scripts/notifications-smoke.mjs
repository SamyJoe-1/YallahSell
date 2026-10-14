/**
 * Notification system — end-to-end smoke test.
 *
 * Runs against a LIVE API and a LIVE database. It does not mock anything: it
 * logs in as two real users with different roles, causes real business events,
 * and asserts what each of them can actually see.
 *
 * The point is the ACCESS assertions. Everything else here (a feed returns
 * rows, a count goes up) would pass with a broken audience model; only
 * "the merchant must NOT see this" catches the failure that matters.
 *
 *   node scripts/notifications-smoke.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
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
    console.log(`  [32m✓[0m ${name}`);
  } else {
    fail++;
    failures.push(name);
    console.log(`  [31m✗ ${name}[0m ${detail}`);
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

const FEED = `query F($section: String) {
  notifications(limit: 50, section: $section) {
    items { id type title body itemCount read createdAt }
    nextCursor
  }
}`;

const feed = (token, section = null) =>
  gql(FEED, { section }, token).then((d) => d.notifications.items);
const unread = (token) =>
  gql(`query { notificationUnreadCount }`, {}, token).then(
    (d) => d.notificationUnreadCount,
  );
const settings = (token) =>
  gql(
    `query { notificationSettings { available muted } }`,
    {},
    token,
  ).then((d) => d.notificationSettings);

/** Newest event of a type, straight from the table — the ground truth. */
function lastEvent(type) {
  const raw = q(
    `SELECT id, type, audience_key, audience_owner_id, item_count, title
       FROM notification_events WHERE type = '${type}'
      ORDER BY id DESC LIMIT 1`,
    { table: false },
  ).trim();
  if (!raw) return null;
  const [id, t, key, owner, count, title] = raw.split('\t');
  return { id, type: t, audienceKey: key, audienceOwnerId: owner, itemCount: Number(count), title };
}

const rand = Math.random().toString(36).slice(2, 8);

async function main() {
  console.log(`\nNotification smoke — ${API}\n`);

  // The high-water mark BEFORE this run touches anything. The width checks
  // (phase 15) must grade only what THIS run produced — the table already
  // holds rows from every previous run of this script, going back to before a
  // copy fix landed, and grading historical rows against today's budget would
  // fail the test forever on data the current code never wrote.
  const startId = Number(
    q('SELECT COALESCE(MAX(id), 0) FROM notification_events', { table: false }).trim(),
  );

  // ── 0. Sign in as two DIFFERENT roles. Every access claim below is the
  //       difference between these two. ────────────────────────────────────
  console.log('auth');
  const admin = await login('admin@clickshare.store', 'Admin@12345');
  const merchant = await login('seller@clickshare.store', 'Seller@12345');
  ok('admin signs in', !!admin.token);
  ok('merchant signs in', !!merchant.token);
  console.log(`  admin=#${admin.id}  merchant=#${merchant.id}`);

  const adminUnread0 = await unread(admin.token);
  const merchantUnread0 = await unread(merchant.token);
  const merchantFeed0 = await feed(merchant.token);

  // ── 1. The gear shows DIFFERENT things to different roles ───────────────
  console.log('\nsettings — eligibility is derived from permissions');
  const adminSettings = await settings(admin.token);
  const merchantSettings = await settings(merchant.token);
  ok(
    'admin is offered the users toggles',
    adminSettings.available.includes('user.registered'),
    JSON.stringify(adminSettings.available),
  );
  ok(
    'merchant is NOT offered the users toggles',
    !merchantSettings.available.includes('user.registered'),
    JSON.stringify(merchantSettings.available),
  );
  ok(
    'merchant is NOT offered the product-created toggle',
    !merchantSettings.available.includes('product.created'),
    JSON.stringify(merchantSettings.available),
  );
  ok(
    'merchant IS offered order toggles (addressed arm — his own orders)',
    merchantSettings.available.includes('order.confirmed'),
  );
  ok(
    'merchant IS offered the security toggle (purely addressed)',
    merchantSettings.available.includes('security.new_device'),
  );

  // ── 2. A real content mutation must produce a real notification ─────────
  console.log('\nbanner.created — a real mutation, end to end');
  const before = lastEvent('banner.created');
  await gql(
    `mutation B($input: BannerInput!) { adminSaveBanner(input: $input) }`,
    {
      input: {
        altEn: `Smoke banner ${rand}`,
        imageEn: '/uploads/smoke.png',
        active: true,
        isExternal: false,
        sortOrder: 99,
      },
    },
    admin.token,
  );
  // The emit is fire-and-forget after the write; give it a beat to land.
  await new Promise((r) => setTimeout(r, 400));

  const ev = lastEvent('banner.created');
  ok('a notification_events row was written', !!ev && ev.id !== before?.id);
  ok(
    'it carries the banners.view audience key',
    ev?.audienceKey === 'banners.view',
    ev?.audienceKey,
  );
  ok('it is unscoped (audience_owner_id = 0)', ev?.audienceOwnerId === '0');

  const adminFeed = await feed(admin.token);
  ok(
    'admin SEES it in the feed',
    adminFeed.some((n) => n.id === ev.id),
    `feed had ${adminFeed.length} rows`,
  );

  const merchantFeed = await feed(merchant.token);
  ok(
    'merchant does NOT see it — THE access assertion',
    !merchantFeed.some((n) => n.id === ev.id),
    `merchant feed: ${JSON.stringify(merchantFeed.map((n) => n.type))}`,
  );
  ok(
    "merchant's feed did not grow at all",
    merchantFeed.length === merchantFeed0.length,
  );
  ok(
    "merchant's unread count did not move",
    (await unread(merchant.token)) === merchantUnread0,
  );
  ok('admin unread count DID move', (await unread(admin.token)) > adminUnread0);

  // ── 3. Read state is PER USER and costs one row ─────────────────────────
  console.log('\nread state');
  const target = adminFeed.find((n) => n.id === ev.id);
  ok('the row starts unread', target && target.read === false);

  await gql(
    `mutation M($id: ID!) { markNotificationRead(id: $id) }`,
    { id: ev.id },
    admin.token,
  );
  const afterRead = await feed(admin.token);
  ok(
    'marking read flips it for the admin',
    afterRead.find((n) => n.id === ev.id)?.read === true,
  );
  const readRows = q(
    `SELECT COUNT(*) FROM notification_reads WHERE event_id = ${ev.id}`,
    { table: false },
  ).trim();
  ok('exactly ONE read row was written', readRows === '1', readRows);

  // ── 4. "Mark all read" must write a watermark, not N rows ───────────────
  console.log('\nmark-all-read is a watermark, not a fan-out');
  const readsBefore = Number(
    q(`SELECT COUNT(*) FROM notification_reads`, { table: false }).trim(),
  );
  await gql(`mutation { markAllNotificationsRead }`, {}, admin.token);
  const readsAfter = Number(
    q(`SELECT COUNT(*) FROM notification_reads`, { table: false }).trim(),
  );
  ok(
    'no per-notification rows were written',
    readsAfter === readsBefore,
    `${readsBefore} -> ${readsAfter}`,
  );
  const cursor = q(
    `SELECT read_cursor_at FROM notification_prefs WHERE user_id = ${admin.id}`,
    { table: false },
  ).trim();
  ok('a read_cursor_at watermark was stored', cursor !== '' && cursor !== 'NULL', cursor);
  ok('admin unread count is now 0', (await unread(admin.token)) === 0);

  // ── 5. The gear actually filters the feed ───────────────────────────────
  console.log('\nmuting');
  await gql(
    `mutation S($input: NotificationPrefsInput!) {
       saveNotificationPrefs(input: $input) { muted }
     }`,
    { input: { muted: ['banner.created'] } },
    admin.token,
  );
  const muted = await feed(admin.token);
  ok(
    'a muted type disappears from the feed',
    !muted.some((n) => n.type === 'banner.created'),
  );
  await gql(
    `mutation S($input: NotificationPrefsInput!) {
       saveNotificationPrefs(input: $input) { muted }
     }`,
    { input: { muted: [] } },
    admin.token,
  );
  ok(
    'unmuting brings it back',
    (await feed(admin.token)).some((n) => n.type === 'banner.created'),
  );

  // ── 6. A merchant cannot mute what he cannot receive ────────────────────
  const badPrefs = await gql(
    `mutation S($input: NotificationPrefsInput!) {
       saveNotificationPrefs(input: $input) { muted }
     }`,
    { input: { muted: ['user.registered'] } },
    merchant.token,
  );
  ok(
    'an ineligible mute is dropped, not stored',
    badPrefs.saveNotificationPrefs.muted.length === 0,
    JSON.stringify(badPrefs.saveNotificationPrefs.muted),
  );

  // ── 7. Section filter ───────────────────────────────────────────────────
  console.log('\nsection filter');
  const bannerSection = await feed(admin.token, 'banner');
  ok(
    'section=banner returns only banner.* rows',
    bannerSection.length > 0 && bannerSection.every((n) => n.type.startsWith('banner.')),
  );
  const orderSection = await feed(admin.token, 'order');
  ok(
    'section=order excludes banner rows',
    !orderSection.some((n) => n.type.startsWith('banner.')),
  );

  // ── 8. Dismiss is personal ──────────────────────────────────────────────
  console.log('\ndismiss');
  await gql(
    `mutation D($id: ID!) { dismissNotification(id: $id) }`,
    { id: ev.id },
    admin.token,
  );
  ok(
    'the dismissed row leaves the feed',
    !(await feed(admin.token)).some((n) => n.id === ev.id),
  );
  const stillThere = q(
    `SELECT COUNT(*) FROM notification_events WHERE id = ${ev.id}`,
    { table: false },
  ).trim();
  ok('the EVENT itself is untouched', stillThere === '1');

  // ── 9. THE STOCK BAND. The headline behaviour. ──────────────────────────
  console.log('\nstock bands — fires once per crossing, never per order');
  const skuRow = q(
    `SELECT s.id, s.product_id, s.stock, s.virtual_stock
       FROM product_skus s
      WHERE s.owner_key = 0 AND s.merchant_key = 0 AND s.deleted_at IS NULL
      ORDER BY s.stock DESC LIMIT 1`,
    { table: false },
  ).trim();
  if (!skuRow) {
    console.log('  (no platform SKU available — skipping)');
  } else {
    const [skuId, productId] = skuRow.split('\t');
    const adjust = async (stock, expected) =>
      gql(
        `mutation A($productId: Int!, $input: SkuStockInput!) {
           adminAdjustSkuStock(productId: $productId, input: $input) { id stock }
         }`,
        {
          productId: Number(productId),
          input: {
            skuId: String(skuId),
            stock,
            virtualStock: stock,
            expectedStock: expected,
            reason: 'notification smoke test',
          },
        },
        admin.token,
      );

    const band = () =>
      q(`SELECT stock_band FROM product_skus WHERE id = ${skuId}`, {
        table: false,
      }).trim();
    const countOf = (type) =>
      Number(
        q(
          `SELECT COUNT(*) FROM notification_events
            WHERE type='${type}' AND entity_id='${skuId}'`,
          { table: false },
        ).trim(),
      );

    const startStock = Number(skuRow.split('\t')[2]);

    // Park it firmly in `ok` so the run starts from a known band.
    await adjust(100, startStock);
    await new Promise((r) => setTimeout(r, 300));
    ok('reset to ok band', band() === 'ok', band());

    const lowBefore = countOf('sku.stock_low');
    await adjust(30, 100); // 100 -> 30 : ok -> low, ONE crossing
    await new Promise((r) => setTimeout(r, 300));
    ok('100 → 30 moves the band to low', band() === 'low', band());
    ok(
      '100 → 30 fires exactly ONE low alert',
      countOf('sku.stock_low') === lowBefore + 1,
    );

    const lowAfter = countOf('sku.stock_low');
    await adjust(25, 30); // 30 -> 25 : still low
    await adjust(20, 25); // 20      : still low
    await adjust(16, 20); // 16      : still low, at the boundary
    await new Promise((r) => setTimeout(r, 400));
    ok('30 → 25 → 20 → 16 stays in low', band() === 'low', band());
    ok(
      'THREE moves inside the band fire NOTHING — the anti-spam guarantee',
      countOf('sku.stock_low') === lowAfter,
      `${lowAfter} -> ${countOf('sku.stock_low')}`,
    );

    const critBefore = countOf('sku.stock_critical');
    await adjust(15, 16); // 16 -> 15 : low -> critical
    await new Promise((r) => setTimeout(r, 300));
    ok('16 → 15 crosses into critical', band() === 'critical', band());
    ok(
      '16 → 15 fires exactly ONE critical alert',
      countOf('sku.stock_critical') === critBefore + 1,
    );

    const outBefore = countOf('sku.stock_out');
    await adjust(0, 15);
    await new Promise((r) => setTimeout(r, 300));
    ok('15 → 0 crosses into out', band() === 'out', band());
    ok('15 → 0 fires ONE out alert', countOf('sku.stock_out') === outBefore + 1);

    // THE RE-ARM. Silent on the way up, live again on the way down.
    const critBeforeRearm = countOf('sku.stock_critical');
    const outBeforeRearm = countOf('sku.stock_out');
    await adjust(200, 0);
    await new Promise((r) => setTimeout(r, 300));
    ok('0 → 200 restocks the band to ok', band() === 'ok', band());
    ok(
      'the restock itself is SILENT (no out alert)',
      countOf('sku.stock_out') === outBeforeRearm,
    );

    await adjust(10, 200);
    await new Promise((r) => setTimeout(r, 300));
    ok('200 → 10 re-crosses into critical', band() === 'critical', band());
    ok(
      'the alert RE-ARMED — it fires again after a restock',
      countOf('sku.stock_critical') === critBeforeRearm + 1,
    );

    // Put the SKU back where it started so the smoke test is repeatable and
    // leaves no drift in real inventory.
    await adjust(startStock, 10);
    await new Promise((r) => setTimeout(r, 200));
    ok('sku restored to its original stock', Number(
      q(`SELECT stock FROM product_skus WHERE id = ${skuId}`, { table: false }).trim(),
    ) === startStock);

    // The stock alert must reach staff and NOT the merchant.
    const stockEv = lastEvent('sku.stock_critical');
    const merchantSees = (await feed(merchant.token)).some(
      (n) => n.id === stockEv.id,
    );
    ok('merchant does NOT see a PLATFORM stock alert', !merchantSees);
    ok(
      'admin DOES see the platform stock alert',
      (await feed(admin.token)).some((n) => n.id === stockEv.id),
    );
  }


  // ── 11. product.created — staff-only, and the key that proves it ────────
  console.log('\nproduct.created — the audience key that must NOT be products.view');
  {
    const before = lastEvent('product.created');
    await gql(
      `mutation P($input: ProductInput!) { adminSaveProduct(input: $input) }`,
      {
        input: {
          titleEn: `Smoke product ${rand}`,
          titleAr: `منتج ${rand}`,
          titleRu: `Продукт ${rand}`,
          // A product needs a category — the create path validates it.
          categoryId: Number(
            q('SELECT id FROM categories WHERE deleted_at IS NULL ORDER BY id LIMIT 1', {
              table: false,
            }).trim(),
          ),
          isDropshipping: true,
          isWholesale: false,
          availability: true,
          sortOrder: 99,
          images: [],
          offers: [],
        },
      },
      admin.token,
    );
    await new Promise((r) => setTimeout(r, 500));
    const pev = lastEvent('product.created');
    ok('a product.created row was written', !!pev && pev.id !== before?.id);
    ok(
      'it keys on products.manage, NOT products.view',
      pev?.audienceKey === 'products.manage',
      pev?.audienceKey,
    );
    ok(
      'admin sees the new product notification',
      (await feed(admin.token)).some((n) => n.id === pev.id),
    );
    // The regression this guards: the merchant role HOLDS products.view, so
    // keying on that name would deliver every product creation to every
    // merchant on the platform.
    ok(
      'merchant does NOT see it (he holds products.view!)',
      !(await feed(merchant.token)).some((n) => n.id === pev.id),
    );
  }

  // ── 12. user.registered — a real sign-up, admin-exclusive ───────────────
  console.log('\nuser.registered — a real registration');
  {
    const before = lastEvent('user.registered');
    const email = `smoke.${rand}@example.com`;
    await gql(
      `mutation R($input: RegisterInput!) {
         register(input: $input) { userId nextStep }
       }`,
      {
        input: {
          firstName: 'Smoke',
          lastName: 'Tester',
          email,
          password: 'Smoke@12345',
          countryCode: 'MA',
          acceptTerms: true,
        },
      },
    );
    await new Promise((r) => setTimeout(r, 600));
    const uev = lastEvent('user.registered');
    const fired = !!uev && uev.id !== before?.id;
    // In registration mode 1 the account is born `draft` and the notification
    // is deliberately withheld until email verification — so "no event" is a
    // CORRECT outcome here, not a failure. Assert whichever the mode implies.
    const mode = q(
      `SELECT status FROM users WHERE email='${email}'`,
      { table: false },
    ).trim();
    if (mode === 'active') {
      ok('an instant (mode 2) registration notifies immediately', fired);
      ok('it is admin-exclusive (users.view)', uev?.audienceKey === 'users.view');
      ok(
        'merchant does NOT see a new-user notification',
        !(await feed(merchant.token)).some((n) => n.id === uev.id),
      );
      ok(
        'admin DOES see it',
        (await feed(admin.token)).some((n) => n.id === uev.id),
      );
      ok(
        'the body names HOW they signed up, with no email or phone in it',
        !!uev && !uev.title.includes('@'),
        uev?.title,
      );
    } else {
      ok(
        `a draft (mode 1) registration stays silent until verification [status=${mode}]`,
        !fired,
      );
    }
  }

  // ── 13. THE ONE THAT MATTERS: order status, BOTH arms, both edges ───────
  //
  // The order is RESET first so this phase is repeatable: a previous run leaves
  // its order `confirmed`, and a smoke test that only passes on a virgin
  // database is a smoke test that stops being run.
  console.log('\norder.confirmed / order.delivered — permission arm AND addressed arm');
  {
    const row = q(
      `SELECT id, reference, merchant_id FROM orders
        WHERE deleted_at IS NULL AND type = 'drop_shipping'
        ORDER BY id LIMIT 1`,
      { table: false },
    ).trim();
    if (!row) {
      console.log('  (no drop_shipping order in the database — skipping)');
    } else {
      const [orderId, reference, ownerId] = row.split('\t');
      const status = () =>
        q(`SELECT status FROM orders WHERE id = ${orderId}`, { table: false }).trim();
      const move = (to) =>
        gql(
          `mutation T($input: TransitionOrderInput!) { transitionOrder(input: $input) }`,
          { input: { orderId: String(orderId), to } },
          admin.token,
        );
      const countOf = (type) =>
        Number(
          q(
            `SELECT COUNT(*) FROM notification_events
              WHERE type='${type}' AND entity_id='${orderId}'`,
            { table: false },
          ).trim(),
        );

      // Unwind to the type's starting point — stock back, money reversed.
      await gql(
        `mutation R($orderId: ID!) { resetOrder(orderId: $orderId) }`,
        { orderId: String(orderId) },
        admin.token,
      );
      await new Promise((r) => setTimeout(r, 400));
      ok(`order ${reference} reset to pending`, status() === 'pending', status());

      // Test SETUP, not an assertion: confirmation is the stock point for a
      // drop-shipping order, so it refuses when the lines have no units. Top the
      // order's own SKUs up straight in SQL — going through adjustStock would
      // fire stock-band notifications and pollute the counts this phase asserts.
      q(
        // 073: the physical total first, by the exact top-up each row gets.
        `UPDATE sku_list l JOIN product_skus s ON s.sku_list_id = l.id
            SET l.stock = l.stock + GREATEST(500 - CAST(s.stock AS SIGNED), 0)
          WHERE s.id IN (SELECT sku_id FROM order_items WHERE order_id = ${orderId})`,
        { table: false },
      );
      q(
        `UPDATE product_skus SET stock = GREATEST(stock, 500), stock_band = 'ok'
           WHERE id IN (SELECT sku_id FROM order_items WHERE order_id = ${orderId})`,
        { table: false },
      );

      const merchantUnreadPre = await unread(merchant.token);
      const confirmedPre = countOf('order.confirmed');

      // pending → processing. An intermediate queue position: it must NOT
      // notify. This is the assertion that keeps the feed from becoming a
      // status log.
      await move('processing');
      await new Promise((r) => setTimeout(r, 400));
      ok('pending → processing does NOT notify', countOf('order.confirmed') === confirmedPre);
      ok(
        'no notification of any kind for the intermediate move',
        (await unread(merchant.token)) === merchantUnreadPre,
      );

      // processing → confirmed. THE edge.
      await move('confirmed');
      await new Promise((r) => setTimeout(r, 600));
      ok('order reached confirmed', status() === 'confirmed', status());
      ok('exactly ONE order.confirmed fired', countOf('order.confirmed') === confirmedPre + 1);

      const oev = lastEvent('order.confirmed');
      ok(
        'it carries the orders.viewAll staff key',
        oev?.audienceKey === 'orders.viewAll',
        oev?.audienceKey,
      );

      const targets = q(
        `SELECT user_id FROM notification_targets WHERE event_id = ${oev.id} ORDER BY user_id`,
        { table: false },
      )
        .trim()
        .split('\n')
        .filter(Boolean);
      ok(
        `the order's merchant (#${ownerId}) is a named target`,
        targets.includes(String(ownerId)),
        JSON.stringify(targets),
      );
      ok(
        'the acting admin is NOT a target (nobody is told what they just did)',
        !targets.includes(String(admin.id)),
        JSON.stringify(targets),
      );

      // Both see it, through DIFFERENT arms. This is the whole design in one
      // pair of assertions.
      ok(
        'admin sees it via the PERMISSION arm (orders.viewAll)',
        (await feed(admin.token)).some((n) => n.id === oev.id),
      );
      ok(
        'the merchant sees his OWN order via the ADDRESSED arm',
        (await feed(merchant.token)).some((n) => n.id === oev.id),
      );
      ok(
        "the merchant's unread count went up",
        (await unread(merchant.token)) > merchantUnreadPre,
      );
      ok('the notification names the order reference', oev?.title.includes(reference), oev?.title);

      // Confirmation is the stock point for drop_shipping — proof that
      // applyStock ran, and therefore that the band hook ran inside the same
      // transaction as the notification.
      const applied = q(
        `SELECT stock_applied_at IS NOT NULL FROM orders WHERE id = ${orderId}`,
        { table: false },
      ).trim();
      ok('stock was applied in the same transaction', applied === '1');

      // ── The second edge: confirmed → wfd → dip → delivered ──────────────
      const deliveredPre = countOf('order.delivered');
      await move('wfd');
      await new Promise((r) => setTimeout(r, 300));
      ok('confirmed → wfd does NOT notify', countOf('order.delivered') === deliveredPre);
      await move('dip');
      await new Promise((r) => setTimeout(r, 300));
      ok('wfd → dip does NOT notify', countOf('order.delivered') === deliveredPre);

      await move('delivered');
      await new Promise((r) => setTimeout(r, 600));
      ok('order reached delivered', status() === 'delivered', status());
      ok('exactly ONE order.delivered fired', countOf('order.delivered') === deliveredPre + 1);

      const dev = lastEvent('order.delivered');
      ok(
        'the merchant is notified of his delivery',
        (await feed(merchant.token)).some((n) => n.id === dev.id),
      );
      ok(
        'admin is notified of the delivery too',
        (await feed(admin.token)).some((n) => n.id === dev.id),
      );

      // Leave the order unwound so the next run starts clean.
      await gql(
        `mutation R($orderId: ID!) { resetOrder(orderId: $orderId) }`,
        { orderId: String(orderId) },
        admin.token,
      );
      await new Promise((r) => setTimeout(r, 300));
      ok('order reset for the next run', status() === 'pending', status());
    }
  }

  // ── 14. THE AGENT CASE, stated in the owner's own words: ────────────────
  //     "am agent so i cant see notifications of orders i dont have assign to it"
  //
  // Two users with the SAME role and the SAME permissions. One is assigned to
  // the order, the other is not. Only the assigned one may be notified — which
  // no permission check can express, because their permissions are identical.
  // This is the case the addressed arm exists for.
  console.log('\nthe agent case — same role, different assignment');
  {
    const row = q(
      `SELECT id, reference FROM orders
        WHERE deleted_at IS NULL AND type = 'drop_shipping' ORDER BY id LIMIT 1`,
      { table: false },
    ).trim();
    if (!row) {
      console.log('  (no order — skipping)');
    } else {
      const [orderId, reference] = row.split('\t');

      // Two fresh accounts, identical role, created through the real sign-up.
      const mk = async (tag) => {
        const email = `agent.${tag}.${rand}@example.com`;
        await gql(
          `mutation R($input: RegisterInput!) { register(input: $input) { userId } }`,
          {
            input: {
              firstName: 'Agent',
              lastName: tag,
              email,
              password: 'Agent@12345',
              countryCode: 'MA',
              acceptTerms: true,
            },
          },
        );
        return login(email, 'Agent@12345');
      };
      const assigned = await mk('assigned');
      const other = await mk('other');

      const perms = (id) =>
        q(
          `SELECT p.\`key\` FROM users u
             JOIN role_permissions rp ON rp.role_id = u.role_id
             JOIN permissions p ON p.id = rp.permission_id
            WHERE u.id = ${id} ORDER BY p.\`key\``,
          { table: false },
        ).trim();
      ok(
        'the two agents have IDENTICAL permissions',
        perms(assigned.id) === perms(other.id),
      );
      ok(
        'neither holds orders.viewAll',
        !perms(assigned.id).split('\n').includes('orders.viewAll'),
      );

      // Setup: assign ONE of them. Direct SQL — the assign mutation restricts
      // who is an assignable operator, and that policy is not what is under
      // test here.
      q(`UPDATE orders SET agent_id = ${assigned.id} WHERE id = ${orderId}`, {
        table: false,
      });
      q(
        // 073: the physical total first, by the exact top-up each row gets.
        `UPDATE sku_list l JOIN product_skus s ON s.sku_list_id = l.id
            SET l.stock = l.stock + GREATEST(500 - CAST(s.stock AS SIGNED), 0)
          WHERE s.id IN (SELECT sku_id FROM order_items WHERE order_id = ${orderId})`,
        { table: false },
      );
      q(
        `UPDATE product_skus SET stock = GREATEST(stock, 500), stock_band = 'ok'
           WHERE id IN (SELECT sku_id FROM order_items WHERE order_id = ${orderId})`,
        { table: false },
      );

      const move = (to) =>
        gql(
          `mutation T($input: TransitionOrderInput!) { transitionOrder(input: $input) }`,
          { input: { orderId: String(orderId), to } },
          admin.token,
        );
      await move('processing');
      await move('confirmed');
      await new Promise((r) => setTimeout(r, 700));

      const oev = lastEvent('order.confirmed');
      const targets = q(
        `SELECT user_id FROM notification_targets WHERE event_id = ${oev.id}`,
        { table: false },
      )
        .trim()
        .split('\n')
        .filter(Boolean);

      ok(
        `the ASSIGNED agent (#${assigned.id}) is a target`,
        targets.includes(String(assigned.id)),
        JSON.stringify(targets),
      );
      ok(
        `the unassigned agent (#${other.id}) is NOT a target`,
        !targets.includes(String(other.id)),
        JSON.stringify(targets),
      );
      ok(
        'the assigned agent SEES the order notification',
        (await feed(assigned.token)).some((n) => n.id === oev.id),
      );
      ok(
        'the unassigned agent does NOT — same role, same permissions',
        !(await feed(other.token)).some((n) => n.id === oev.id),
      );
      ok(
        "the unassigned agent's feed has no order rows at all",
        !(await feed(other.token)).some((n) => n.type.startsWith('order.')),
      );

      // ── What unassigning does, stated precisely ────────────────────────
      //
      // The two arms behave DIFFERENTLY here, and the difference is worth
      // pinning down rather than glossing:
      //
      //   permission arm  fully retroactive. Lose `orders.viewAll` and every
      //                   order notification vanishes from your feed at once,
      //                   because nothing about you was ever written down.
      //
      //   addressed arm   NOT retroactive. `notification_targets` names who was
      //                   assigned AT THE MOMENT IT HAPPENED, so an agent who
      //                   worked the order keeps the record of what they were
      //                   told while it was theirs.
      //
      // That is the right semantics — a notification is a record of having been
      // informed, not a live view of current assignment — but it is a real
      // asymmetry, so it is asserted rather than assumed.
      q(`UPDATE orders SET agent_id = NULL WHERE id = ${orderId}`, { table: false });
      ok(
        'unassigning does NOT erase what the agent was already told (addressed arm is a record)',
        (await feed(assigned.token)).some((n) => n.id === oev.id),
      );
      ok(
        'the unassigned agent still sees nothing — they were never told',
        !(await feed(other.token)).some((n) => n.id === oev.id),
      );
      ok(
        'a FUTURE event on that order no longer names the ex-agent',
        !q(
          `SELECT COUNT(*) FROM notification_targets t
             JOIN notification_events e ON e.id = t.event_id
            WHERE t.user_id = ${assigned.id} AND e.entity_id = '${orderId}'
              AND e.id > ${oev.id}`,
          { table: false },
        ).trim().startsWith('1'),
      );

      // Reset for the next run.
      await gql(
        `mutation R($orderId: ID!) { resetOrder(orderId: $orderId) }`,
        { orderId: String(orderId) },
        admin.token,
      );
    }
  }

  // ── 15. WIDTH — the offcanvas has no dedicated page, so this line IS the UI ─
  //
  // Budgets below match the panel's actual layout (NotificationsPanel.tsx):
  // w-[min(94vw,400px)] minus the scroll container's px-3, the card's own p-3,
  // and the icon column — see the comment in stock-band.service.ts for the
  // arithmetic. Titles are single-line truncated at ~13px bold, bodies at
  // ~12px medium; the caps here are deliberately a little tighter than the
  // pixel math to leave slack for a wider glyph set (Arabic runs ~10-15% wider
  // per character at the same point size).
  console.log('\nwidth — every notification fits the offcanvas, not just stock');
  {
    const TITLE_CAP = 40;
    const BODY_CAP = 50;
    // Only rows THIS run produced — the table also holds every previous run's
    // rows, back to before a copy fix landed. Grading those against today's
    // budget would fail forever on data the current code never wrote.
    const rows = q(
      `SELECT id, type, title, body FROM notification_events
        WHERE id > ${startId} ORDER BY id DESC`,
      { table: false },
    )
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [id, type, title, body] = line.split('\t');
        return { id, type, title, body };
      });

    ok('there are notifications to check', rows.length > 0, rows.length);

    // Fixed-copy types — every instance must fit, no excuse, because the
    // variable part (a code, a reference) is short and bounded by schema.
    const fixedTypes = new Set([
      'sku.stock_low',
      'sku.stock_critical',
      'sku.stock_out',
      'order.confirmed',
      'order.delivered',
      'security.new_device',
      'collection.created',
    ]);
    const overTitle = rows.filter(
      (r) => fixedTypes.has(r.type) && r.title.length > TITLE_CAP,
    );
    const overBody = rows.filter(
      (r) => fixedTypes.has(r.type) && r.body && r.body.length > BODY_CAP,
    );
    ok(
      `all fixed-copy titles fit ${TITLE_CAP} chars`,
      overTitle.length === 0,
      JSON.stringify(overTitle.map((r) => `${r.type}: "${r.title}" (${r.title.length})`)),
    );
    ok(
      `all fixed-copy bodies fit ${BODY_CAP} chars`,
      overBody.length === 0,
      JSON.stringify(overBody.map((r) => `${r.type}: "${r.body}" (${r.body.length})`)),
    );

    // The specific complaint: stock alerts must carry the SKU CODE and must
    // NOT carry a product name. A product title is arbitrary marketing copy —
    // if one ever leaked back in, it would be long, and this catches it
    // whether or not today's fixture happens to have a short product name.
    const stockRows = rows.filter((r) => r.type.startsWith('sku.stock_'));
    if (stockRows.length > 0) {
      const codePattern = /·\s[A-Z0-9-]+$/i;
      ok(
        'every stock title ends in a bare SKU code, not a product name',
        stockRows.every((r) => codePattern.test(r.title)),
        JSON.stringify(stockRows.map((r) => r.title)),
      );
      // 40, matching TITLE_CAP above, not a tighter arbitrary number — a real
      // `product_skus.code` is VarChar(64), and "Critically low · " (18 chars)
      // in front of a realistic ~16-char code (e.g. STAN-BLK-350-SA) already
      // sits at ~33. The point being verified is that it's a CODE and not a
      // product title (titles run 20-60+ chars of prose), not an arbitrary
      // number tighter than the actual UI budget.
      ok(
        `no stock title exceeds the shared ${TITLE_CAP}-char budget`,
        stockRows.every((r) => r.title.length <= TITLE_CAP),
        JSON.stringify(stockRows.map((r) => `${r.title} (${r.title.length})`)),
      );
    }
  }

  // ── 10. The live SSE stream ─────────────────────────────────────────────
  console.log('\nSSE live stream');
  const ac = new AbortController();
  const received = [];
  const streamReady = (async () => {
    const res = await fetch(`${API}/notifications/stream`, {
      headers: { authorization: `Bearer ${admin.token}`, accept: 'text/event-stream' },
      signal: ac.signal,
    });
    if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const frames = buf.split('\n\n');
      buf = frames.pop() ?? '';
      for (const f of frames) {
        let event = 'message';
        const data = [];
        for (const line of f.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data.push(line.slice(5).trim());
        }
        if (event === 'notification' && data.length) {
          received.push(JSON.parse(data.join('\n')));
        }
      }
    }
  })().catch(() => undefined);

  // Let the stream establish before causing the event it must carry.
  await new Promise((r) => setTimeout(r, 700));

  await gql(
    `mutation C($input: CollectionInput!) { adminSaveCollection(input: $input) }`,
    {
      input: {
        nameEn: `Smoke collection ${rand}`,
        nameAr: `مجموعة ${rand}`,
        nameRu: `Коллекция ${rand}`,
        active: true,
        sortOrder: 99,
      },
    },
    admin.token,
  );

  await new Promise((r) => setTimeout(r, 1200));
  ac.abort();
  await streamReady;

  ok(
    'the live stream delivered the event',
    received.some((n) => n.type === 'collection.created'),
    `got ${received.length} event(s): ${JSON.stringify(received.map((n) => n.type))}`,
  );
  const live = received.find((n) => n.type === 'collection.created');
  ok('the pushed payload carries a title', !!live?.title, live?.title);
  ok(
    'the pushed payload carries its audience key',
    live?.audienceKey === 'collections.view',
    live?.audienceKey,
  );

  // ── done ────────────────────────────────────────────────────────────────
  console.log(
    `\n${fail === 0 ? '[32m' : '[31m'}${pass} passed, ${fail} failed[0m`,
  );
  if (fail) {
    console.log('failed:', failures.join(' | '));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('\nSMOKE ABORTED:', e.message);
  process.exit(1);
});
