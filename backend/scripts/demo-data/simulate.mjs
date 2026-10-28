/**
 * Order-book simulation. Pure in-memory: takes the "world" (countries, merchants,
 * agents, catalog) and returns row arrays for orders and everything that hangs
 * off them. Nothing here talks to a database.
 *
 * Each order is simulated as a TRAJECTORY with timestamps (contact → decision →
 * stock → dispatch → delivery/return) and the stored status is simply "how far
 * along that trajectory is it at `asOf`". That is what makes the book look real:
 * old orders are resolved, recent ones are still moving, and every timestamp,
 * ledger row and stock move agrees with the status.
 *
 * Money mirrors src/orders/order-money.ts (primaryNet − fees, lift split) and the
 * 080 "Set as paid" rule (delivered + finance-managed orders settle only when an
 * accountant runs a bulk Set as paid; returned orders settle the RTO fee at once).
 */
import { DAY, HOUR, round2, addMs } from './lib.mjs';
import {
  GULF_MALE, GULF_FEMALE, GULF_LAST, EG_MALE, EG_FEMALE, EG_LAST,
  STREETS, DELIVERY_NOTES, CANCEL_REASON_WEIGHTS,
} from './pools.mjs';

const CLOSED = new Set(['delivered', 'returned', 'cancelled', 'duplicated']);
const WEEKDAY = [1.05, 1.1, 1.08, 1.05, 1.0, 0.8, 0.9]; // Sun..Sat

const CALL_NOTES_OK = [
  'Customer confirmed address and quantity', 'Confirmed, wants delivery as soon as possible', 'Verified phone and area, confirmed',
  'Customer confirmed, asked for evening delivery', 'Confirmed on the second call',
];
const CALL_NOTES_CANCEL = [
  'Customer changed their mind', 'Customer says he did not place the order', 'Found it cheaper elsewhere', 'Asked to cancel, no longer needed',
  'Wrong number', 'Customer asked to cancel, price too high',
];
const CALL_NOTES_DELAY = ['Customer travelling, asked to call after the weekend', 'Asked to postpone until next week', 'Will confirm after payday'];

export function simulate(world) {
  const { rng, asOf, days, total, countries, merchants, agents, products, profiles } = world;
  const asOfMs = asOf.getTime();
  const start = new Date(Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate()) - (days - 1) * DAY);

  const expo = (mean) => -Math.log(1 - rng.next()) * mean;
  const H = (h) => h * HOUR;

  // ── volume plan ───────────────────────────────────────────────────────────
  const promoDays = new Set([rng.int(Math.floor(days * 0.3), Math.floor(days * 0.5)), rng.int(Math.floor(days * 0.65), days - 4)]);
  const dayW = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(start.getTime() + d * DAY);
    const growth = 0.55 + 0.9 * (d / Math.max(1, days - 1));
    const dom = date.getUTCDate();
    const spike = (dom >= 25 && dom <= 27 ? 1.35 : 1) * (promoDays.has(d) ? 1.8 : 1);
    dayW.push(growth * WEEKDAY[date.getUTCDay()] * spike * (0.85 + rng.next() * 0.3));
  }
  const sumW = dayW.reduce((a, b) => a + b, 0);
  const dayCounts = dayW.map((w) => Math.max(5, Math.round((w / sumW) * total)));

  // ── helpers ───────────────────────────────────────────────────────────────
  const byId = (arr) => new Map(arr.map((x) => [x.id, x]));
  const countryById = byId(countries);
  const merchantById = byId(merchants);
  const agentById = byId(agents);
  const hourW = [0.3, 0.2, 0.1, 0.1, 0.1, 0.2, 0.5, 1, 2, 3, 4, 4.5, 4, 3.5, 3, 3, 3, 3.5, 4.5, 5.5, 6, 5, 3, 1.2]; // local hour of day
  const pickHour = () => rng.wpick(hourW.map((w, h) => [h, w]));

  const rateAt = (c, ts) => (c.rateAt ? c.rateAt(ts) : c.rate);
  const bizShift = (ts, off) => {
    const d = new Date(ts);
    const lh = (d.getUTCHours() + off + 24) % 24;
    if (lh >= 8) return ts;
    return ts + H(8 - lh) + H(rng.next() * 1.5); // night → start of the local working day
  };

  const pickCity = (c) => {
    const list = c.geo;
    const city = rng.wpick(list.map((x) => [x, x.w]));
    const area = city.areas.length && rng.chance(0.65) ? rng.pick(city.areas) : null;
    return { city, area };
  };
  const mkName = (c) => {
    const eg = c.code === 'EG';
    const male = rng.chance(0.55);
    const first = rng.pick(eg ? (male ? EG_MALE : EG_FEMALE) : (male ? GULF_MALE : GULF_FEMALE));
    const last = rng.pick(eg ? EG_LAST : GULF_LAST);
    return rng.chance(0.55) ? `${first[1]} ${last[1]}` : `${first[0]} ${last[0]}`;
  };
  const usedPhones = new Set();
  const mkPhone = (c) => {
    for (;;) {
      const pre = rng.pick(c.mobile);
      let nat = pre;
      while (nat.length < c.nat) nat += String(rng.int(0, 9));
      if (!usedPhones.has(c.phone + nat)) {
        usedPhones.add(c.phone + nat);
        return nat;
      }
    }
  };
  const newCustomer = (c, id) => {
    const { city, area } = pickCity(c);
    const nat = mkPhone(c);
    const name = mkName(c);
    return {
      id, countryId: c.id, name, nat, code: c.phone, e164: c.phone + nat,
      alt: rng.chance(0.12) ? c.phone + mkPhone(c) : null,
      email: rng.chance(0.1) ? `${(name.match(/[A-Za-z]+/g) ?? ['client']).join('.').toLowerCase()}${rng.int(1, 99)}@example.com` : null,
      cityId: city.id, cityName: city.name_en, areaId: area?.id ?? null,
      address: `Building ${rng.int(1, 240)}, ${rng.pick(STREETS)}${area ? ', ' + area.name_en : ''}`,
      note: rng.chance(0.18) ? rng.pick(DELIVERY_NOTES) : null,
      orders: 0, lastOrderAt: null, busy: false, lastClosedAt: 0, createdAt: null,
    };
  };

  // customers, per country
  const customers = [];
  const custPool = new Map(countries.map((c) => [c.id, []]));
  const recentByCountry = new Map(countries.map((c) => [c.id, []]));

  // ── output ────────────────────────────────────────────────────────────────
  const out = { orders: [], items: [], contacts: [], stockMoves: [], phases: [], ledger: [], activity: [], customers, start, dayCounts };
  let nextOrderId = 1;

  // merchant weights by join date
  const merchantWeightAt = (m, ts) => (ts < m.createdAt.getTime() ? 0 : m.weight);
  const agentPick = () => rng.wpick(agents.map((a) => [a, a.weight]));
  const otherAgent = (a) => {
    const rest = agents.filter((x) => x.id !== a.id);
    return rest.length ? rng.pick(rest) : a;
  };

  // product weights
  const productWeight = (p, m, ts, countryId) => {
    if (!p.byCountry.has(countryId) || p.status !== 'accepted_admin') return 0;
    if (p.createdAt.getTime() > ts) return 0;
    const ageD = (ts - p.createdAt.getTime()) / DAY;
    let w = p.popularity * (ageD < 14 ? 1.8 : 1);
    if (m.cats.includes(p.catId)) w *= 3;
    return w;
  };

  const batchPaidAt = (deliveredMs) => {
    // an accountant runs bulk Set-as-paid every 3 days at 11:00 UTC, a few days after delivery
    const ready = deliveredMs + H(48 + rng.next() * 72);
    const slot = 3 * DAY;
    const idx = Math.ceil((ready - start.getTime()) / slot);
    return start.getTime() + idx * slot + H(11);
  };

  for (let d = 0; d < days; d++) {
    for (let i = 0; i < dayCounts[d]; i++) {
      // ── who, where, what ──
      const dayStart = start.getTime() + d * DAY;
      const mProbe = dayStart + H(12);
      const m = rng.wpick(merchants.map((x) => [x, merchantWeightAt(x, mProbe)]));
      // type: only merchants with their own (wholesale) stock run call-centre / logistic orders
      let type = 'drop_shipping';
      if (m.wholesale) type = rng.wpick([['drop_shipping', 55], ['call_center', 28], ['logistic', 17]]);
      const ownStock = type !== 'drop_shipping';
      const country = ownStock ? countryById.get(m.wholesale.countryId) : countryById.get(rng.wpick(m.countries.map((id, k) => [id, k === 0 ? 80 : 20])));

      // createdAt in the country's local rhythm
      const localH = pickHour();
      let createdMs = dayStart + H(localH - country.off) + H(rng.next());
      if (createdMs < start.getTime()) createdMs += DAY;
      if (createdMs >= asOfMs || createdMs < m.createdAt.getTime()) continue;
      const createdAt = new Date(createdMs);

      // product + sku lines
      let primarySku;
      let product = null;
      if (ownStock) {
        primarySku = rng.pick(m.wholesale.skus);
      } else {
        const cands = products.map((p) => [p, productWeight(p, m, createdMs, country.id)]);
        if (cands.every(([, w]) => w === 0)) continue;
        product = rng.wpick(cands);
        primarySku = rng.pick(product.byCountry.get(country.id));
      }
      const qty = rng.wpick([[1, 60], [2, 26], [3, 9], [4, 3], [5, 2]]);
      const mg = country.margin;
      const lines = [{ kind: 'primary', sku: primarySku, qty, unitCost: primarySku.cost, unitPrice: null }];
      if (type === 'drop_shipping') {
        if (rng.chance(0.22)) {
          lines.push({ kind: 'up_sell', sku: primarySku, qty: rng.chance(0.8) ? 1 : 2, unitCost: primarySku.cost, unitPrice: round2(primarySku.cost + mg[0] + mg[1] + mg[2]) });
        }
        if (rng.chance(0.09)) {
          const cands2 = products.filter((p) => p.id !== product.id && p.byCountry.has(country.id) && p.status === 'accepted_admin' && p.createdAt.getTime() <= createdMs);
          if (cands2.length) {
            const p2 = rng.pick(cands2);
            const s2 = rng.pick(p2.byCountry.get(country.id));
            lines.push({ kind: 'cross_sell', sku: s2, qty: 1, unitCost: s2.cost, unitPrice: round2(s2.cost + mg[0] + mg[1]) });
          }
        }
      }

      // money
      const cf = country.fees;
      const primaryCost = round2(primarySku.cost * qty);
      let liftTotal = 0, liftCost = 0;
      for (const l of lines) if (l.kind !== 'primary') { liftTotal += l.unitPrice * l.qty; liftCost += l.unitCost * l.qty; }
      liftTotal = round2(liftTotal); liftCost = round2(liftCost);
      const step = country.rate < 1 ? 0.5 : country.rate > 40 ? 50 : 5;
      const profitUsd = 11 + rng.next() * 7;
      let primaryTotal;
      if (type === 'drop_shipping') {
        const raw = primaryCost + cf.del + cf.cc + profitUsd * country.rate;
        primaryTotal = round2(Math.max(primaryCost + step, Math.round(raw / step) * step));
      } else {
        primaryTotal = round2(Math.max(primaryCost * 1.4, Math.round((primaryCost * (1.5 + rng.next() * 0.6)) / step) * step));
      }
      const grand = round2(primaryTotal + liftTotal);

      // ── trajectory ──
      const agentA = type === 'logistic' ? null : agentPick();
      const sk = agentA ? agentA.skill : 1;
      const returnRate = Math.min(0.45, 0.14 * m.quality * (product ? product.risk : 1));
      const contacts = []; // {t, channel, result, agent, note}
      const T = { };       // event times (ms)
      let status = 'pending';
      let delayedTo = null, cancelReasonId = null, noAnswerStreak = 0;
      let assignedAt = null, agentId = agentA ? agentA.id : null;
      const isDs = type === 'drop_shipping';
      // most leads are called within ~1h; a busy-day tail waits half a day or more (a real backlog)
      const contact1 = bizShift(createdMs + H(0.1) + H(expo(1.1)) + (rng.chance(0.14) ? H(expo(9)) : 0), country.off);
      const addCall = (t, result, agent, note, channel = 'phone') => { if (t <= asOfMs) contacts.push({ t, channel, result, agent, note: note ?? null }); };
      const reason = () => rng.wpick(CANCEL_REASON_WEIGHTS);

      let stage = null; // which stock path follows ('wfd' timeline) — null = none

      if (type === 'logistic') {
        // no call-centre involvement: warehouse flow straight from the merchant
        if (rng.chance(0.08)) {
          T.cancelledAt = createdMs + H(1 + rng.next() * 24);
          cancelReasonId = reason();
        } else {
          stage = { isReturn: rng.chance(returnRate * 0.7), wfdAt: createdMs + H(0.5 + rng.next() * 10) };
        }
      } else {
        const outcome = rng.wpick([
          ['dup', 3], ['cancel_early', 13 * m.quality / sk], ['noans', 8 / sk], ['delayed', 4],
          ['cancel_after', isDs ? 2.5 * m.quality : 0.1], ['ok', 69 * sk],
        ]);
        const answerGap = () => H(0.15 + expo(1.2));
        if (outcome === 'dup') {
          T.dupAt = bizShift(createdMs + H(0.05 + rng.next() * 3), country.off);
          if (rng.chance(0.5)) addCall(T.dupAt - H(0.05), 'answered', agentA, 'Duplicate of an existing open order');
        } else if (outcome === 'cancel_early') {
          const nNo = rng.wpick([[0, 55], [1, 30], [2, 15]]);
          let t = contact1;
          for (let k = 0; k < nNo; k++) { addCall(t, 'no_answer', agentA); t += H(1.5 + rng.next() * 5); }
          T.cancelledAt = t + answerGap();
          addCall(T.cancelledAt - H(0.05), 'answered', agentA, rng.pick(CALL_NOTES_CANCEL));
          cancelReasonId = reason();
        } else if (outcome === 'noans') {
          const k = rng.chance(0.25) ? 9 : rng.int(1, 6);
          let t = contact1;
          let done = 0;
          for (let a = 0; a < k; a++) {
            if (t <= asOfMs) { addCall(t, 'no_answer', rng.chance(0.08) ? otherAgent(agentA) : agentA); done++; }
            if (a < k - 1) t += H(2 + rng.next() * 6);
          }
          if (k === 9 && t + H(0.5) <= asOfMs) { T.cancelledAt = t + H(0.5); cancelReasonId = 56; }
          else noAnswerStreak = done;
        } else if (outcome === 'delayed') {
          const answeredAt = contact1 + answerGap();
          addCall(answeredAt, 'answered', agentA, rng.pick(CALL_NOTES_DELAY));
          T.delayedAt = answeredAt + H(0.05);
          const dTo = new Date(createdMs + H(48 + rng.next() * 190));
          T.delayedTo = Date.UTC(dTo.getUTCFullYear(), dTo.getUTCMonth(), dTo.getUTCDate());
          T.resumeAt = T.delayedTo + H(8 + rng.next() * 6);
          if (T.resumeAt <= asOfMs) {
            addCall(T.resumeAt, 'answered', agentA, 'Customer ready now, confirmed');
            if (rng.chance(0.2)) { T.cancelledAt = T.resumeAt + H(0.1); cancelReasonId = reason(); }
            else T.confirmAt = T.resumeAt + H(0.1);
          } else delayedTo = new Date(T.delayedTo);
        } else if (outcome === 'cancel_after') {
          T.confirmAt = contact1 + H(0.3 + expo(2.5));
          addCall(T.confirmAt - H(0.05), 'answered', agentA, rng.pick(CALL_NOTES_OK));
          T.cancelledAt = T.confirmAt + H(1 + rng.next() * 20);
          addCall(T.cancelledAt - H(0.05), 'answered', agentA, rng.pick(CALL_NOTES_CANCEL));
          cancelReasonId = reason();
        } else {
          const nNo = rng.wpick([[0, 62], [1, 26], [2, 9], [3, 3]]);
          let t = contact1;
          for (let k = 0; k < nNo; k++) { addCall(t, 'no_answer', agentA); t += H(1.5 + rng.next() * 5); }
          T.confirmAt = t + answerGap();
          addCall(T.confirmAt - H(0.05), 'answered', rng.chance(0.06) ? otherAgent(agentA) : agentA, rng.chance(0.4) ? rng.pick(CALL_NOTES_OK) : null);
          if (rng.chance(0.25)) addCall(T.confirmAt + H(0.1), 'sent', agentA, 'Order confirmation sent', 'whatsapp');
          if (isDs) stage = { isReturn: rng.chance(returnRate), wfdAt: T.confirmAt + H(1 + rng.next() * 15) };
        }
        // the second leg of a delayed order that resumed → confirmed path
        if (outcome === 'delayed' && T.confirmAt && isDs) stage = { isReturn: rng.chance(returnRate), wfdAt: T.confirmAt + H(1 + rng.next() * 15) };
      }

      if (stage) {
        stage.dipAt = stage.wfdAt + H(6 + rng.next() * 30);
        stage.endAt = stage.isReturn ? stage.dipAt + H(72 + rng.next() * 120) : stage.dipAt + H(24 + rng.next() * 72);
      }

      // ── status at asOf ──
      const reached = (t) => t !== undefined && t !== null && t <= asOfMs;
      if (reached(T.dupAt)) status = 'duplicated';
      else if (reached(T.cancelledAt)) status = 'cancelled';
      else if (stage && reached(stage.endAt)) status = stage.isReturn ? 'returned' : 'delivered';
      else if (stage && reached(stage.dipAt)) status = 'dip';
      else if (stage && reached(stage.wfdAt)) status = 'wfd';
      else if (reached(T.confirmAt)) status = 'confirmed';
      else if (reached(T.delayedAt)) status = 'delayed';
      else if (T.delayedAt === undefined && noAnswerStreak > 0) status = 'no_answer';
      else if (type !== 'logistic' && reached(contact1)) status = 'processing';
      else status = 'pending';
      if (status !== 'delayed') delayedTo = null;
      if (status === 'delayed' && !delayedTo) delayedTo = new Date(T.delayedTo);
      if (status === 'processing' && contacts.length === 0 && !reached(contact1)) status = 'pending';
      // a call_center order never goes past `confirmed`
      if (type === 'call_center' && ['wfd', 'dip', 'delivered', 'returned'].includes(status)) status = 'confirmed';
      // logistic orders only have these states
      if (type === 'logistic' && !['pending', 'wfd', 'dip', 'delivered', 'returned', 'cancelled'].includes(status)) status = 'pending';

      const isDelivered = status === 'delivered';
      const isReturned = status === 'returned';
      const stockTaken = stage && ['wfd', 'dip', 'delivered', 'returned'].includes(status);
      const confirmedAt = type !== 'logistic' && T.confirmAt && reached(T.confirmAt) ? new Date(T.confirmAt) : null;
      const stockAppliedAt = stockTaken ? new Date(stage.wfdAt) : null;
      const deliveredAt = isDelivered ? new Date(stage.endAt) : null;
      const returnedAt = isReturned ? new Date(stage.endAt) : null;
      const cancelledAt = status === 'cancelled' ? new Date(T.cancelledAt) : null;
      const dupClosedAt = status === 'duplicated' ? new Date(T.dupAt) : null;
      const closedAt = deliveredAt ?? returnedAt ?? cancelledAt ?? dupClosedAt;
      if (status !== 'cancelled') cancelReasonId = null;

      // agent claim
      if (agentA && status !== 'pending') assignedAt = new Date(Math.min(contact1, asOfMs));
      else agentId = agentA && status !== 'pending' ? agentA.id : null;
      if (status === 'pending') agentId = null;

      // ── finance (drop-shipping only: finance_managed = 1) ──
      const financeManaged = isDs;
      let deliveryFee = 0, rtoFee = 0, callcenterFee = 0;
      let mPrimNet = null, mLiftNet = null, cLiftNet = null, projected = null;
      let paid = 0, financeSettledAt = null;
      const rate = rateAt(country, createdMs);
      const liftProfit = round2(liftTotal - liftCost);
      const mLift = round2(liftProfit * 0.5);
      const settleNet = (del, cc, rto) => round2(primaryTotal - primaryCost - del - cc - rto);
      let paidAtMs = null;
      if (isDs && isDelivered) {
        paidAtMs = batchPaidAt(stage.endAt);
        if (paidAtMs <= asOfMs) {
          paid = 1;
          financeSettledAt = new Date(paidAtMs);
          deliveryFee = cf.del; callcenterFee = cf.cc;
          mPrimNet = settleNet(cf.del, cf.cc, 0);
          mLiftNet = Math.max(0, mLift);
          cLiftNet = round2(liftProfit - mLift);
        } else {
          projected = round2((settleNet(cf.del, cf.cc, 0) + Math.max(0, mLift)) / rate);
        }
      } else if (isDs && isReturned) {
        rtoFee = cf.rto;
        financeSettledAt = new Date(stage.endAt); // returned: no profit, the merchant just pays the RTO fee (ledger below)
      } else if (isDs && ['confirmed', 'wfd', 'dip'].includes(status)) {
        projected = round2((settleNet(cf.del, cf.cc, 0) + Math.max(0, mLift)) / rate);
      }

      // ── customer ──
      const id = nextOrderId++;
      let cust = null;
      if (status === 'duplicated') {
        const recent = recentByCountry.get(country.id);
        const lo = Math.max(0, recent.length - 80);
        const cand = recent.slice(lo).filter((r) => createdMs - r.at < 2 * DAY);
        if (cand.length) cust = rng.pick(cand).cust;
      }
      if (!cust && rng.chance(0.13)) {
        const pool = custPool.get(country.id);
        for (let tries = 0; tries < 14 && pool.length; tries++) {
          const c = rng.pick(pool);
          if (!c.busy && c.lastClosedAt < createdMs) { cust = c; break; }
        }
      }
      if (!cust) {
        cust = newCustomer(country, customers.length + 1);
        cust.createdAt = createdAt;
        customers.push(cust);
        custPool.get(country.id).push(cust);
      }
      cust.orders += 1;
      cust.lastOrderAt = createdAt;
      if (status !== 'duplicated') {
        cust.busy = !CLOSED.has(status);
        cust.lastClosedAt = closedAt ? closedAt.getTime() : Infinity;
      }
      recentByCountry.get(country.id).push({ cust, at: createdMs });

      // fee profile for own-stock orders
      const feeProfileId = type === 'call_center' ? profiles.callCenter : type === 'logistic' ? profiles.logistic : null;
      const updatedMs = Math.max(
        createdMs, ...[confirmedAt, stockAppliedAt, deliveredAt, returnedAt, cancelledAt, dupClosedAt, financeSettledAt, assignedAt].filter(Boolean).map((x) => x.getTime()),
        ...contacts.map((c) => c.t),
      );

      const order = {
        id, type, status,
        dispatchStage: status === 'wfd' ? rng.wpick([['label_created', 3], ['preparing', 4], ['ready', 3]]) : null,
        country, currency: country.cur, rate,
        merchantId: m.id, merchantKey: ownStock ? m.id : 0,
        agentId, assignedAt, feeProfileId,
        stockManaged: type === 'call_center' ? 0 : 1, financeManaged: financeManaged ? 1 : 0,
        cust, qty,
        primaryTotal, liftTotal, grandTotal: grand, primaryCost, liftCost,
        deliveryFee, rtoFee, callcenterFee,
        mPrimNet, mLiftNet, cLiftNet, projected,
        callAttempts: contacts.filter((c) => c.channel === 'phone').length, noAnswerStreak: 0,
        cancelReasonId, delayedTo,
        stockAppliedAt, financeSettledAt, payment: paid ? 'paid' : 'unpaid',
        confirmedAt, deliveredAt, cancelledAt, returnedAt, closedAt,
        createdAt, updatedAt: new Date(updatedMs),
      };
      // trailing no_answer streak (calls are in time order)
      contacts.sort((a, b) => a.t - b.t);
      let streak = 0;
      for (let k = contacts.length - 1; k >= 0; k--) {
        if (contacts[k].channel !== 'phone') continue;
        if (contacts[k].result === 'no_answer') streak++; else break;
      }
      order.noAnswerStreak = Math.min(255, streak);
      out.orders.push(order);

      // items (+ stock)
      for (const l of lines) {
        out.items.push({
          orderId: id, skuId: l.sku.id, productId: l.sku.productId, kind: l.kind, merchantKey: order.merchantKey,
          qty: l.qty, unitCost: l.unitCost, unitPrice: l.unitPrice,
          lineTotal: l.unitPrice ? round2(l.unitPrice * l.qty) : 0, at: createdAt,
        });
      }
      if (stockTaken) {
        const perSku = new Map();
        for (const l of lines) perSku.set(l.sku, (perSku.get(l.sku) ?? 0) + l.qty);
        for (const [sku, q] of perSku) {
          sku.consumed += q;
          out.stockMoves.push({ orderId: id, skuId: sku.id, qty: -q, reason: 'confirm', actor: agentId, at: stockAppliedAt });
          if (isReturned) {
            sku.returned += q;
            out.stockMoves.push({ orderId: id, skuId: sku.id, qty: q, reason: 'return', actor: agentId, at: returnedAt });
          }
        }
        out.phases.push({ orderId: id, phase: 'stock', actor: agentId, at: stockAppliedAt });
      }
      if (isDs && financeSettledAt) out.phases.push({ orderId: id, phase: 'finance', actor: agentId, at: financeSettledAt });

      // ledger
      if (isDs && paid) {
        const rows = [['marketer_primary', m.id, mPrimNet]];
        if (mLiftNet !== 0) rows.push(['marketer_lift', m.id, mLiftNet]);
        if (cLiftNet !== 0) rows.push(['company_lift', null, cLiftNet]);
        for (const [account, uid, amount] of rows) {
          out.ledger.push({ orderId: id, userId: uid, account, amount, base: round2(amount / rate), at: financeSettledAt });
        }
      } else if (isDs && isReturned) {
        out.ledger.push({ orderId: id, userId: m.id, account: 'fees', amount: -cf.rto, base: round2(-cf.rto / rate), at: financeSettledAt });
        out.ledger.push({ orderId: id, userId: null, account: 'fees', amount: cf.rto, base: round2(cf.rto / rate), at: financeSettledAt });
      }

      // contacts
      for (const c of contacts) out.contacts.push({ orderId: id, ...c });

      // activity trail
      out.activity.push({ at: createdAt, actorId: m.id, actorLabel: m.label, action: 'order.created', orderId: id, summary: `Order #${id} created` });
      if (CLOSED.has(status) || status === 'confirmed' || status === 'wfd' || status === 'dip' || status === 'delayed') {
        const when = (closedAt ?? stockAppliedAt ?? confirmedAt ?? new Date(T.delayedAt ?? createdMs)) ;
        const actor = status === 'delivered' || status === 'returned' || status === 'dip' || status === 'wfd'
          ? { id: null, label: 'System' } : agentA ? { id: agentA.id, label: agentA.label } : { id: null, label: 'System' };
        out.activity.push({ at: when, actorId: actor.id, actorLabel: actor.label, action: 'order.status_changed', orderId: id, summary: `Order #${id} moved to ${status}` });
      }
    }
  }
  return out;
}
