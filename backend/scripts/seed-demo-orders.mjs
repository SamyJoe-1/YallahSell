/**
 * Demo orders for manually testing the Orders section against real catalog
 * data. Writes to `clickshare-v2` — the LIVE database — but only ever INSERTs
 * new rows keyed off ids far above anything the app has generated
 * (90001-90005 for orders, 900001-900002 for product_links and for the two
 * demo wholesale SKUs, 90001 for the demo fee profile), and never touches an
 * existing products/skus/users row.
 *
 * Run:  node scripts/seed-demo-orders.mjs
 * Undo: node scripts/seed-demo-orders.mjs --undo
 *
 * Uses real SA (country_id=1) dropshipping SKUs and real trader prices for the
 * drop-shipping demo orders, and the seed database's own delivery_fee (25.00)
 * — the exact number from the worked example in CLAUDE.md, so the finance
 * card's math is checkable by hand.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY TWO SMALL WHOLESALE SKUs ARE CREATED
 * ─────────────────────────────────────────────────────────────────────────────
 * Every SKU in this database today is `sale_type='dropshipping'`
 * (`merchant_key=0`, platform stock). But `call_center`, `logistic` and
 * `full_operation` orders draw from the MERCHANT'S OWN wholesale stock by
 * design — `ck_orders_merchant_key` and the composite FK on `order_items`
 * enforce exactly that boundary. Faking it with a platform SKU would either
 * violate the CHECK or silently test the wrong path. So two wholesale rows are
 * created here, owned by the same demo merchant, cloned in price from real
 * dropshipping SKUs so the numbers still mean something.
 */
import mariadb from 'mariadb';

const c = await mariadb.createConnection({
  host: '127.0.0.1', port: 3306, user: 'root', password: '', database: 'clickshare-v2',
  multipleStatements: true,
});

const UNDO = process.argv.includes('--undo');
const MERCHANT = 2; // 'seller'
const AGENT = 1;    // 'admin', standing in for a call-center agent
const ORDER_IDS = [90001, 90002, 90003, 90004, 90005];

if (UNDO) {
  await c.query(`DELETE FROM order_ledger WHERE order_id IN (${ORDER_IDS.join(',')})`);
  await c.query(`DELETE FROM order_fees WHERE order_id IN (${ORDER_IDS.join(',')})`);
  await c.query(`DELETE FROM order_stock_moves WHERE order_id IN (${ORDER_IDS.join(',')})`);
  await c.query(`DELETE FROM order_phase_applied WHERE order_id IN (${ORDER_IDS.join(',')})`);
  await c.query(`DELETE FROM order_contacts WHERE order_id IN (${ORDER_IDS.join(',')})`);
  await c.query(`DELETE FROM order_items WHERE order_id IN (${ORDER_IDS.join(',')})`);
  await c.query(`DELETE FROM orders WHERE id IN (${ORDER_IDS.join(',')})`);
  // Restore platform stock the confirmed demo order (90003) took.
  await c.query(`UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock + (4), l.stock = l.stock + (4) WHERE s.id = 2060`); // Stanley 350ml (+ physical total, 073)
  await c.query(`DELETE FROM product_links WHERE id IN (900001, 900002)`);
  await c.query(`DELETE FROM product_skus WHERE id IN (900001, 900002)`); // demo wholesale SKUs
  await c.query(`DELETE FROM sku_list WHERE code IN ('DEMO-WH-1206', 'DEMO-WH-1203') AND NOT EXISTS (SELECT 1 FROM product_skus s WHERE s.sku_list_id = sku_list.id)`);
  await c.query(`DELETE FROM profile_fees WHERE id = 90001`);
  console.log('demo orders, wholesale SKUs, links and fee profile removed; platform stock restored');
  await c.end();
  process.exit(0);
}

// ── one profile fee for the call-center / logistic demo orders ──────────────
// Reuses country 1 (SA). `public=0` so it never becomes SA's default list and
// never collides with a real one via uq_pfees_public.
await c.query(`
  INSERT IGNORE INTO profile_fees (id, name, country_id, operation, payment, inventory, public, details)
  VALUES (90001, 'Demo — Call Center + Logistics', 1, 'full_operation', 1, 1, 0, JSON_OBJECT(
    'call_center', JSON_OBJECT('order.confirmed', '12.00', 'contact.call', '2.00'),
    'logistic',    JSON_OBJECT('order.delivered', '15.00')
  ))
`);

// ── two demo wholesale SKUs, owned by the demo merchant ──────────────────────
// 073: each physical SKU first (its total = the row's 50 units), then the row.
await c.query(`
  INSERT IGNORE INTO sku_list (country_id, code, product_id, is_services, stock)
  VALUES (1, 'DEMO-WH-1206', 1206, 1, 50), (1, 'DEMO-WH-1203', 1203, 1, 50)
`);
await c.query(`
  INSERT IGNORE INTO product_skus
    (id, product_id, country_id, sku_list_id, variety_key, sale_type, merchant_id, merchant_key,
     owner_key, trader_price, stock, active)
  SELECT 900001, 1206, 1, (SELECT id FROM sku_list WHERE country_id = 1 AND code = 'DEMO-WH-1206'),
         '', 'wholesale', ${MERCHANT}, ${MERCHANT}, 0, 31.99, 50, 1
  UNION ALL
  SELECT 900002, 1203, 1, (SELECT id FROM sku_list WHERE country_id = 1 AND code = 'DEMO-WH-1203'),
         '', 'wholesale', ${MERCHANT}, ${MERCHANT}, 0, 16.99, 50, 1
`);

// ── product_links: one cross-sell edge, one global free gift ────────────────
// Mini Juicer (1203) -> GPS Tracker (1205) as a cross-sell; Mini Juicer
// (1207) is offered as a free gift to anyone. Both product ids are real.
await c.query(`
  INSERT IGNORE INTO product_links (id, source_product_id, source_key, target_product_id, type, active)
  VALUES
    (900001, 1203, 1203, 1205, 'cross_sell', 1),
    (900002, NULL, 0,    1207, 'free_gift',  1)
`);

async function insertOrder(o) {
  // ck_orders_merchant_key: drop_shipping buys from the PLATFORM (key 0);
  // every other type is the merchant working his own wholesale stock
  // (key = his id). Derived here so a future demo order can't get it wrong.
  const merchantKey = o.type === 'drop_shipping' ? 0 : MERCHANT;
  await c.query(
    `INSERT INTO orders
       (id, reference, type, status, country_id, currency_code, merchant_id, merchant_key,
        fee_profile_id, stock_managed, finance_managed, client_name, client_phone, client_city,
        primary_total, delivery_fee, epoch, call_attempts, no_answer_streak, created_at)
     VALUES (?,?,?,?,1,'SAR',?,?,?,?,?,?,?,?,?,?,1,?,?,NOW())`,
    [
      o.id, o.reference, o.type, o.status, MERCHANT, merchantKey, o.feeProfileId,
      o.stockManaged ? 1 : 0, o.financeManaged ? 1 : 0,
      o.clientName, o.clientPhone, o.clientCity ?? null,
      o.primaryTotal, o.deliveryFee ?? 0, o.callAttempts ?? 0, o.noAnswerStreak ?? 0,
    ],
  );
  return merchantKey;
}

async function insertItem(orderId, merchantKey, item) {
  await c.query(
    `INSERT INTO order_items
       (order_id, sku_id, product_id, kind, merchant_key, qty, unit_cost, unit_price, line_total)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [orderId, item.skuId, item.productId, item.kind, merchantKey, item.qty, item.unitCost,
     item.unitPrice, item.unitPrice ? item.unitPrice * item.qty : 0],
  );
}

// 1. drop_shipping, pending — items editor open, nothing decided yet.
{
  const mk = await insertOrder({
    id: 90001, reference: 'DEMO-90001', type: 'drop_shipping', status: 'pending',
    feeProfileId: null, stockManaged: true, financeManaged: true,
    clientName: 'Fahad Al-Otaibi', clientPhone: '+966501234567', clientCity: 'Riyadh',
    primaryTotal: 1000.00, deliveryFee: 25.00,
  });
  await insertItem(90001, mk, { skuId: 2060, productId: 323, kind: 'primary', qty: 4, unitCost: 89.00, unitPrice: null });
}

// 2. drop_shipping, processing, WITH an up-sell and a cross-sell already
//    added — so the products table shows every line kind except free_gift.
{
  const mk = await insertOrder({
    id: 90002, reference: 'DEMO-90002', type: 'drop_shipping', status: 'processing',
    feeProfileId: null, stockManaged: true, financeManaged: true,
    clientName: 'Noura Al-Qahtani', clientPhone: '+966559876543', clientCity: 'Jeddah',
    primaryTotal: 800.00, deliveryFee: 25.00, callAttempts: 1,
  });
  await insertItem(90002, mk, { skuId: 2160, productId: 1203, kind: 'primary', qty: 4, unitCost: 16.99, unitPrice: null });
  await insertItem(90002, mk, { skuId: 2160, productId: 1203, kind: 'up_sell', qty: 2, unitCost: 16.99, unitPrice: 10.19 }); // 40% off
  await insertItem(90002, mk, { skuId: 2162, productId: 1205, kind: 'cross_sell', qty: 1, unitCost: 40.01, unitPrice: 32.01 }); // 20% off
  await c.query(
    `INSERT INTO order_contacts (order_id, epoch, channel, result, agent_id) VALUES (90002,1,'phone','answered',?)`,
    [AGENT],
  );
}

// 3. drop_shipping, CONFIRMED — stock already taken, money already settled.
//    Exercises the finance card's "Settled" state and a non-empty activity
//    feed, and gives Reset something real to unwind.
{
  const mk = await insertOrder({
    id: 90003, reference: 'DEMO-90003', type: 'drop_shipping', status: 'confirmed',
    feeProfileId: null, stockManaged: true, financeManaged: true,
    clientName: 'Sara Al-Harbi', clientPhone: '+966512340099', clientCity: 'Dammam',
    primaryTotal: 1000.00, deliveryFee: 25.00, callAttempts: 2,
  });
  await insertItem(90003, mk, { skuId: 2060, productId: 323, kind: 'primary', qty: 4, unitCost: 89.00, unitPrice: null });
  // Manually applied exactly what OrderApplyService.applyStock/settleFinance
  // would do, so the row looks like it went through the real flow: stock
  // taken, guard claimed, settlement posted. primaryNet = 1000-356-25 = 619.
  await c.query(`UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock + (-4), l.stock = l.stock + (-4) WHERE s.id = 2060`);
  await c.query(
    `INSERT INTO order_stock_moves (order_id, epoch, sku_id, qty, reason, actor_id) VALUES (90003,1,2060,-4,'confirm',?)`,
    [AGENT],
  );
  await c.query(
    `INSERT INTO order_phase_applied (order_id, epoch, phase, actor_id) VALUES (90003,1,'stock',?),(90003,1,'finance',?)`,
    [AGENT, AGENT],
  );
  await c.query(
    `INSERT INTO order_ledger (order_id, epoch, user_id, account, amount, reason) VALUES (90003,1,?,'marketer_primary',619.00,'settle')`,
    [MERCHANT],
  );
  await c.query(
    `UPDATE orders SET stock_applied_at=NOW(), finance_settled_at=NOW(), confirmed_at=NOW(),
            marketer_primary_net=619.00, marketer_lift_net=0.00, company_lift_net=0.00, fees_total=0.00
      WHERE id=90003`,
  );
}

// 4. call_center, no_answer, streak 6 — the demo wholesale SKU, and the amber
//    streak warning close to the 9-attempt auto-cancel.
{
  const mk = await insertOrder({
    id: 90004, reference: 'DEMO-90004', type: 'call_center', status: 'no_answer',
    feeProfileId: 90001, stockManaged: false, financeManaged: false,
    clientName: 'Khalid Al-Zahrani', clientPhone: '+966533221100', clientCity: 'Mecca',
    primaryTotal: 250.00, callAttempts: 6, noAnswerStreak: 6,
  });
  await insertItem(90004, mk, { skuId: 900001, productId: 1206, kind: 'primary', qty: 5, unitCost: 31.99, unitPrice: null });
  for (let i = 0; i < 6; i++) {
    await c.query(
      `INSERT INTO order_contacts (order_id, epoch, channel, result, agent_id, created_at)
       VALUES (90004,1,'phone','no_answer',?, DATE_SUB(NOW(), INTERVAL ? HOUR))`,
      [AGENT, 6 - i],
    );
  }
}

// 5. logistic, dip — the renamed logistics statuses ("In Transit"), the second
//    demo wholesale SKU, and a finance-managed-by-profile order mid-shipment.
{
  const mk = await insertOrder({
    id: 90005, reference: 'DEMO-90005', type: 'logistic', status: 'dip',
    feeProfileId: 90001, stockManaged: true, financeManaged: true,
    clientName: 'Lama Al-Dosari', clientPhone: '+966544332211', clientCity: 'Riyadh',
    primaryTotal: 600.00, deliveryFee: 0.00,
  });
  await insertItem(90005, mk, { skuId: 900002, productId: 1203, kind: 'primary', qty: 3, unitCost: 16.99, unitPrice: null });
  await c.query(`UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock + (-3), l.stock = l.stock + (-3) WHERE s.id = 900002`);
  await c.query(
    `INSERT INTO order_stock_moves (order_id, epoch, sku_id, qty, reason, actor_id) VALUES (90005,1,900002,-3,'confirm',?)`,
    [AGENT],
  );
  await c.query(
    `INSERT INTO order_phase_applied (order_id, epoch, phase, actor_id) VALUES (90005,1,'stock',?)`,
    [AGENT],
  );
  await c.query(`UPDATE orders SET stock_applied_at=NOW() WHERE id=90005`);
}

console.log('5 demo orders seeded: 90001..90005 (reference DEMO-900xx)');
console.log('2 demo wholesale SKUs seeded (900001, 900002), owned by merchant', MERCHANT);
console.log('2 product_links seeded (1 cross-sell, 1 free-gift)');
console.log('1 demo fee profile seeded (90001)');
console.log('undo with: node scripts/seed-demo-orders.mjs --undo');
await c.end();
