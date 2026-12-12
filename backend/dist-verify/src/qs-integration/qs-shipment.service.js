"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var QsShipmentService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsShipmentService = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../common/errors/app.exception");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const qs_gateway_service_1 = require("./qs-gateway.service");
const qs_account_service_1 = require("./qs-account.service");
const qs_tracking_service_1 = require("./qs-tracking.service");
const qs_account_router_service_1 = require("./qs-account-router.service");
const orders_service_1 = require("../orders/orders.service");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_payload_1 = require("./qs-payload");
const qs_status_1 = require("./qs-status");
const qs_order_mover_1 = require("./qs-order-mover");
const qs_attempt_service_1 = require("./qs-attempt.service");
const num = (v) => v === null || v === undefined ? 0 : Number(String(v));
const chunk = (a, n) => {
    const out = [];
    for (let i = 0; i < a.length; i += n)
        out.push(a.slice(i, i + n));
    return out;
};
const PUSH_CONCURRENCY = 4;
const STALE_PUSHING_MIN = 2;
let QsShipmentService = QsShipmentService_1 = class QsShipmentService {
    db;
    gateway;
    settings;
    mover;
    attempts;
    accounts;
    tracking;
    router;
    orders;
    logger = new common_1.Logger(QsShipmentService_1.name);
    constructor(db, gateway, settings, mover, attempts, accounts, tracking, router, orders) {
        this.db = db;
        this.gateway = gateway;
        this.settings = settings;
        this.mover = mover;
        this.attempts = attempts;
        this.accounts = accounts;
        this.tracking = tracking;
        this.router = router;
        this.orders = orders;
    }
    async pushOrders(ids, opts) {
        const unique = [...new Set(ids.map((i) => i.toString()))].map((s) => BigInt(s));
        if (unique.length === 0)
            return [];
        const cfg = await this.settings.get();
        if (opts.moveOrders && !cfg.enabled) {
            throw app_exception_1.AppException.conflict('QS Integration is disabled — only test pushes (no status move) are allowed.');
        }
        const orders = await this.loadOrders(unique);
        const results = new Map();
        const res = (orderId, outcome, message, extra = {}) => {
            results.set(orderId.toString(), {
                orderId,
                outcome,
                awb: null,
                moved: false,
                message,
                ...extra,
            });
        };
        const accountOf = await this.accounts.usableByCountry();
        const candidates = [];
        for (const id of unique) {
            const o = orders.get(id.toString());
            if (!o)
                res(id, 'skipped', 'Order not found (or deleted).');
            else if (o.status !== 'wfd') {
                res(id, 'skipped', `Order is ${o.status}, not WFD.`);
            }
            else if (!accountOf.get(o.country_code.toUpperCase())?.length) {
                res(id, 'skipped', `No QS account for ${o.country_code} — not a QS country.`);
            }
            else
                candidates.push(o);
        }
        if (candidates.length === 0)
            return this.ordered(unique, results);
        const items = await this.loadItems(candidates.map((o) => o.id));
        const held = await this.loadHeldAwbs(candidates);
        const fresh = candidates.filter((o) => !held.has(o.id.toString()));
        const toPush = candidates.filter((o) => held.has(o.id.toString()));
        if (fresh.length > 0) {
            const local = await this.checkLocalStock(fresh, items);
            const afterLocal = [];
            for (const o of fresh) {
                const v = local.get(o.id.toString());
                if (v.ok)
                    afterLocal.push(o);
                else {
                    await this.markBlocked(o, 'out_of_stock', v.message);
                    res(o.id, 'out_of_stock', v.message);
                    await this.logRefusal(o, opts, v.message);
                }
            }
            if (afterLocal.length > 0) {
                const picker = this.router.stockPicker([
                    ...new Set(afterLocal.flatMap((o) => (items.get(o.id.toString()) ?? []).map((i) => i.code))),
                ]);
                for (const o of [...afterLocal].sort((a, b) => a.id < b.id ? -1 : 1)) {
                    const need = new Map();
                    for (const l of items.get(o.id.toString()) ?? []) {
                        need.set(l.code, (need.get(l.code) ?? 0) + Number(l.qty));
                    }
                    const p = await picker.pick(accountOf.get(o.country_code.toUpperCase()) ?? [], need);
                    if (p.ok) {
                        o.accountId = p.accountId;
                        toPush.push(o);
                    }
                    else if (p.kind === 'unavailable') {
                        res(o.id, 'failed', p.message);
                        await this.logRefusal(o, opts, p.message);
                    }
                    else {
                        await this.markBlocked(o, 'out_of_stock', p.message);
                        res(o.id, 'out_of_stock', p.message);
                        await this.logRefusal(o, opts, p.message);
                    }
                }
            }
        }
        const authFailed = new Set();
        let cursor = 0;
        const worker = async () => {
            while (cursor < toPush.length) {
                const o = toPush[cursor++];
                if (authFailed.has(o.accountId))
                    continue;
                const r = await this.pushOne(o, items.get(o.id.toString()) ?? [], opts, cfg.maxPushAttempts);
                if (r.authFailed)
                    authFailed.add(o.accountId);
                results.set(o.id.toString(), r.result);
            }
        };
        await Promise.all(Array.from({ length: Math.min(PUSH_CONCURRENCY, toPush.length) }, worker));
        for (const o of toPush) {
            if (!results.has(o.id.toString())) {
                res(o.id, 'failed', 'Not attempted — QS rejected the credentials.');
            }
        }
        return this.ordered(unique, results);
    }
    ordered(ids, m) {
        return ids.map((i) => m.get(i.toString())).filter(Boolean);
    }
    async pushOne(o, lines, opts, maxAttempts) {
        const mk = (outcome, message, extra = {}) => ({
            orderId: o.id,
            outcome,
            awb: null,
            moved: false,
            message,
            ...extra,
        });
        const epoch0 = Number(o.epoch);
        if (await this.adoptEarlierParcel(o, epoch0)) {
            const [row0] = await this.db.$queryRaw `
        SELECT id, order_id, epoch, account_id, qs_reference, awb, state, attempts, order_moved_at
          FROM qs_shipments WHERE order_id = ${o.id} AND epoch = ${epoch0}`;
            return {
                result: await this.finishExisting(o, row0, opts, true, mk),
                authFailed: false,
            };
        }
        const input = {
            id: o.id,
            idPrefix: o.id_prefix,
            idSuffix: o.id_suffix,
            epoch: Number(o.epoch),
            clientName: o.client_name,
            clientPhone: o.client_phone,
            clientPhoneE164: o.client_phone_e164,
            clientEmail: o.client_email,
            city: o.city,
            area: o.area,
            address: o.client_address,
            nationalAddress: o.client_national_address,
            lat: o.client_lat === null ? null : num(o.client_lat),
            lng: o.client_lng === null ? null : num(o.client_lng),
            codAmount: num(o.cod),
            items: lines.map((l) => ({
                sku: l.code,
                qty: Number(l.qty),
                price: num(l.unit_price),
                imageUrl: null,
            })),
        };
        const built = (0, qs_payload_1.buildQsPayload)(input);
        if (!built.ok) {
            const msg = built.problems.join('; ');
            await this.markBlocked(o, 'failed', `Invalid for QS: ${msg}`);
            await this.logRefusal(o, opts, `Invalid for QS: ${msg}`);
            return { result: mk('invalid', msg), authFailed: false };
        }
        const payload = built.payload;
        const epoch = Number(o.epoch);
        const picked = o.accountId ?? null;
        await this.db.$executeRaw `
      INSERT INTO qs_shipments (order_id, epoch, account_id, qs_reference, state, attempts)
      VALUES (${o.id}, ${epoch}, ${picked}, ${(0, qs_payload_1.qsReference)(o.id, epoch)}, 'pushing', 0)
      ON DUPLICATE KEY UPDATE
        account_id = IF(awb IS NULL AND NOT (state = 'pushing' AND attempts > 0),
                        COALESCE(VALUES(account_id), account_id), account_id)`;
        const [row] = await this.db.$queryRaw `
      SELECT id, order_id, epoch, account_id, qs_reference, awb, state, attempts, order_moved_at
        FROM qs_shipments WHERE order_id = ${o.id} AND epoch = ${epoch}`;
        if (row.awb) {
            return {
                result: await this.finishExisting(o, row, opts, false, mk),
                authFailed: false,
            };
        }
        if (row.attempts >= maxAttempts && row.state === 'failed') {
            await this.logRefusal(o, opts, `Gave up after ${row.attempts} attempts — retry it manually.`);
            return {
                result: mk('failed', `Gave up after ${row.attempts} attempts — retry it manually.`),
                authFailed: false,
            };
        }
        const claimed = await this.db.$executeRaw `
      UPDATE qs_shipments
         SET state = 'pushing', attempts = attempts + 1, last_error = NULL
       WHERE id = ${row.id}
         AND ( state IN ('failed','out_of_stock')
               OR (state = 'pushing'
                   AND (attempts = 0
                        OR updated_at < NOW() - INTERVAL ${STALE_PUSHING_MIN} MINUTE)) )`;
        if (claimed === 0) {
            return {
                result: mk('failed', 'Another worker is pushing this order right now — try again in a moment.'),
                authFailed: false,
            };
        }
        const accountId = Number(row.account_id ?? picked);
        const r = await this.gateway.createOrder(accountId, payload, o.id);
        let awb = null;
        let recovered = false;
        if (r.ok) {
            awb = r.data.awb;
        }
        else if (r.code === '22' && typeof r.extra.awb === 'string') {
            awb = r.extra.awb;
            recovered = true;
        }
        else {
            const retryable = r.kind === 'network' || r.kind === 'protocol';
            await this.db.$executeRaw `
        UPDATE qs_shipments
           SET state = 'failed', last_error = ${r.message.slice(0, 500)},
               last_error_code = ${r.code ?? r.kind},
               request_json = ${JSON.stringify(payload)}
         WHERE id = ${row.id}`;
            await this.logRefusal(o, opts, `QS: ${r.message}`);
            return {
                result: mk('failed', `${r.message}${retryable ? ' (will retry)' : ''}`),
                authFailed: r.kind === 'auth',
            };
        }
        await this.db.$executeRaw `
      UPDATE qs_shipments
         SET awb = ${awb}, state = 'pushed', pushed_at = NOW(), last_error = NULL,
             last_error_code = NULL, request_json = ${JSON.stringify(payload)}
       WHERE id = ${row.id}`;
        await this.orders.invalidateAwbWrite(o.id);
        await this.purgeStaleRows(o.id, epoch);
        const moved = opts.moveOrders
            ? await this.moveToDip(row, o.status, opts.actorId, opts.source)
            : false;
        return {
            result: mk('pushed', recovered
                ? `Recovered existing QS parcel ${awb}.`
                : `Created at QS as ${awb}.`, { awb, moved }),
            authFailed: false,
        };
    }
    async finishExisting(o, row, opts, adopted, mk) {
        const moved = opts.moveOrders
            ? await this.moveToDip(row, o.status, opts.actorId, opts.source)
            : false;
        if (adopted && opts.moveOrders) {
            try {
                const h = await this.tracking.pullHistory(row.id);
                if (h) {
                    await this.applyStatus(row.id, {
                        code: h.currentCode,
                        substatus: h.currentSubstatus,
                        updatedOn: h.updatedAt,
                    }, await this.settings.get());
                }
            }
            catch (e) {
                this.logger.warn(`Reused parcel ${row.awb}: status check failed — the cron will retry: ${e.message}`);
            }
        }
        return mk('already', adopted
            ? `Already at QS as ${row.awb} (reused after Reset).`
            : `Already at QS as ${row.awb}.`, { awb: row.awb, moved });
    }
    async markBlocked(o, state, message) {
        const epoch = Number(o.epoch);
        await this.db.$executeRaw `
      INSERT INTO qs_shipments (order_id, epoch, qs_reference, state, last_error)
      VALUES (${o.id}, ${epoch}, ${(0, qs_payload_1.qsReference)(o.id, epoch)}, ${state}, ${message.slice(0, 500)})
      ON DUPLICATE KEY UPDATE
        state = IF(state IN ('pushing','failed','out_of_stock'), VALUES(state), state),
        last_error = IF(state IN ('failed','out_of_stock'), VALUES(last_error), last_error)`;
    }
    async moveToDip(row, currentStatus, actorId, source = 'auto') {
        if (row.order_moved_at)
            return true;
        if (currentStatus === 'dip') {
            await this.db.$executeRaw `
        UPDATE qs_shipments SET order_moved_at = NOW(), move_error = NULL WHERE id = ${row.id}`;
            return true;
        }
        const [s] = await this.db.$queryRaw `
      SELECT order_id FROM qs_shipments WHERE id = ${row.id}`;
        try {
            await this.mover.move(s.order_id, 'dip', actorId, source);
            await this.db.$executeRaw `
        UPDATE qs_shipments SET order_moved_at = NOW(), move_error = NULL WHERE id = ${row.id}`;
            return true;
        }
        catch (e) {
            const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
            await this.db.$executeRaw `
        UPDATE qs_shipments SET move_error = ${`WFD→DIP: ${msg}`} WHERE id = ${row.id}`;
            return false;
        }
    }
    async syncOpen(limit = 500) {
        const cfg = await this.settings.get();
        const out = {
            checked: 0,
            delivered: 0,
            returned: 0,
            cancelled: 0,
            unknownAwb: 0,
            unrecognisedCodes: [],
            error: null,
        };
        const open = await this.db.$queryRaw `
      SELECT id, order_id, epoch, account_id, qs_reference, awb, state, attempts, order_moved_at
        FROM qs_shipments
       WHERE state = 'pushed' AND awb IS NOT NULL AND account_id IS NOT NULL
       ORDER BY COALESCE(last_polled_at, '1970-01-01'), id
       LIMIT ${limit}`;
        const unrecognised = new Set();
        const byAccount = new Map();
        for (const s of open) {
            const a = Number(s.account_id);
            const g = byAccount.get(a) ?? [];
            g.push(s);
            byAccount.set(a, g);
        }
        for (const [accountId, rows] of byAccount) {
            for (const part of chunk(rows, 100)) {
                const r = await this.gateway.bulkTracking(accountId, part.map((s) => s.awb));
                if (!r.ok) {
                    out.error = r.message;
                    break;
                }
                const byAwb = new Map(r.data.map((t) => [t.awb, t]));
                for (const s of part) {
                    out.checked++;
                    const t = byAwb.get(s.awb);
                    if (!t) {
                        out.unknownAwb++;
                        await this.db.$executeRaw `
            UPDATE qs_shipments SET last_polled_at = NOW(),
                   last_error = 'QS does not return this AWB in bulk tracking'
             WHERE id = ${s.id}`;
                        continue;
                    }
                    const a = await this.applyStatus(s.id, t, cfg);
                    if (!a.recognised)
                        unrecognised.add(`${t.code}/${t.substatus}`);
                    if (a.outcome === 'closed') {
                        void this.tracking.syncShipment(s.id);
                        if (a.hold)
                            out.cancelled++;
                        else if (a.status === 'delivered')
                            out.delivered++;
                        else if (a.status === 'returned')
                            out.returned++;
                    }
                }
            }
        }
        out.unrecognisedCodes = [...unrecognised];
        if (out.unrecognisedCodes.length > 0) {
            this.logger.warn(`QS statuses not in the vocabulary (treated as no change, order stays in DIP): ${out.unrecognisedCodes.join(', ')}`);
        }
        return out;
    }
    async applyStatus(shipmentId, t, cfg) {
        await this.orders.invalidateQsByShipment(shipmentId);
        const m = (0, qs_status_1.mapQsStatus)(t.code, cfg.statusMap);
        if (!(0, qs_status_1.isFinal)(m)) {
            await this.db.$executeRaw `
        UPDATE qs_shipments
           SET qs_status_code = ${t.code}, qs_substatus = ${t.substatus},
               qs_updated_on = ${t.updatedOn}, last_polled_at = NOW(), last_error = NULL
         WHERE id = ${shipmentId}`;
            return {
                outcome: 'open',
                status: 'dip',
                hold: false,
                recognised: m.recognised,
            };
        }
        const shipState = m.hold ? 'cancelled' : m.status;
        const won = await this.db.$executeRaw `
      UPDATE qs_shipments
         SET state = ${shipState}, qs_status_code = ${t.code},
             qs_substatus = ${t.substatus}, qs_updated_on = ${t.updatedOn},
             last_polled_at = NOW(), terminal_at = NOW(), last_error = NULL,
             move_error = ${m.hold
            ? 'QS cancelled this parcel — the order is still open here and needs a decision.'
            : null}
       WHERE id = ${shipmentId} AND state = 'pushed'`;
        if (won === 0) {
            return {
                outcome: 'noop',
                status: m.status,
                hold: m.hold,
                recognised: m.recognised,
            };
        }
        const actor = cfg.systemActorId;
        if (!m.hold && m.status !== 'dip' && cfg.enabled && actor) {
            await this.applyFinalMove(shipmentId, m.status, actor);
        }
        return {
            outcome: 'closed',
            status: m.status,
            hold: m.hold,
            recognised: m.recognised,
        };
    }
    async applyFinalMove(shipmentId, to, actorId) {
        const [s] = await this.db.$queryRaw `
      SELECT s.order_id, s.order_moved_at, o.status
        FROM qs_shipments s LEFT JOIN orders o ON o.id = s.order_id
       WHERE s.id = ${shipmentId}`;
        try {
            if (s.status === to) {
            }
            else {
                if (s.status === 'wfd')
                    await this.mover.move(s.order_id, 'dip', actorId);
                else if (s.status !== 'dip') {
                    throw new Error(`order is ${s.status ?? 'missing'}, cannot follow QS to ${to}`);
                }
                await this.mover.move(s.order_id, to, actorId);
            }
            await this.db.$executeRaw `
        UPDATE qs_shipments
           SET final_moved_at = NOW(), order_moved_at = COALESCE(order_moved_at, NOW()),
               move_error = NULL
         WHERE id = ${shipmentId}`;
            return true;
        }
        catch (e) {
            const msg = (e instanceof Error ? e.message : String(e)).slice(0, 480);
            await this.db.$executeRaw `
        UPDATE qs_shipments SET move_error = ${`→${to}: ${msg}`} WHERE id = ${shipmentId}`;
            return false;
        }
    }
    async reconcile() {
        const cfg = await this.settings.get();
        const actor = cfg.systemActorId;
        const out = { repushed: 0, moved: 0, finalised: 0 };
        if (!cfg.enabled || !actor)
            return out;
        const stale = await this.db.$queryRaw `
      SELECT order_id FROM qs_shipments
       WHERE state = 'pushing' AND updated_at < NOW() - INTERVAL ${STALE_PUSHING_MIN} MINUTE
       LIMIT 200`;
        if (stale.length > 0) {
            const r = await this.pushOrders(stale.map((s) => s.order_id), {
                actorId: actor,
                moveOrders: true,
            });
            out.repushed = r.filter((x) => x.outcome === 'pushed' || x.outcome === 'already').length;
        }
        const unmoved = await this.db.$queryRaw `
      SELECT s.id, s.order_moved_at, o.status
        FROM qs_shipments s JOIN orders o ON o.id = s.order_id
       WHERE s.state = 'pushed' AND s.awb IS NOT NULL AND s.order_moved_at IS NULL
         AND o.status IN ('wfd','dip') AND o.deleted_at IS NULL
       LIMIT 200`;
        for (const u of unmoved) {
            if (await this.moveToDip(u, u.status ?? '', actor))
                out.moved++;
        }
        const pending = await this.db.$queryRaw `
      SELECT id, state FROM qs_shipments
       WHERE state IN ('delivered','returned') AND final_moved_at IS NULL LIMIT 200`;
        for (const p of pending) {
            if (await this.applyFinalMove(p.id, p.state, actor)) {
                out.finalised++;
            }
        }
        return out;
    }
    async catchUpWfd(limit = 200) {
        const cfg = await this.settings.get();
        if (!cfg.enabled || !cfg.systemActorId)
            return [];
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT o.id
        FROM orders o
        JOIN countries c ON c.id = o.country_id
        JOIN qs_accounts a ON a.country_code = c.code AND a.enabled = 1
        LEFT JOIN qs_shipments s ON s.order_id = o.id AND s.epoch = o.epoch
       WHERE o.status = 'wfd' AND o.deleted_at IS NULL
         AND (s.id IS NULL
              OR s.state = 'out_of_stock'
              OR (s.state = 'failed' AND s.attempts < ${cfg.maxPushAttempts}))
       ORDER BY o.id
       LIMIT ${limit}`);
        if (rows.length === 0)
            return [];
        return this.pushOrders(rows.map((r) => r.id), {
            actorId: cfg.systemActorId,
            moveOrders: true,
        });
    }
    async forgiveAttempts(orderIds) {
        if (orderIds.length === 0)
            return;
        await this.db.$executeRaw(generated_1.Prisma.sql `
      UPDATE qs_shipments s
        JOIN orders o ON o.id = s.order_id AND o.epoch = s.epoch
         SET s.attempts = 0, s.state = 'failed', s.last_error = NULL
       WHERE s.order_id IN (${generated_1.Prisma.join(orderIds)})
         AND s.awb IS NULL AND s.state IN ('failed','out_of_stock')`);
    }
    async retry(shipmentIds) {
        if (shipmentIds.length === 0)
            return 0;
        return this.db.$executeRaw(generated_1.Prisma.sql `
      UPDATE qs_shipments s
        JOIN orders o ON o.id = s.order_id AND o.epoch = s.epoch
         SET s.attempts = 0, s.state = 'failed', s.last_error = NULL
       WHERE s.id IN (${generated_1.Prisma.join(shipmentIds)})
         AND s.awb IS NULL AND s.state IN ('failed','out_of_stock')`);
    }
    async loadHeldAwbs(orders) {
        if (orders.length === 0)
            return new Set();
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
        SELECT DISTINCT order_id FROM qs_shipments
         WHERE order_id IN (${generated_1.Prisma.join(orders.map((o) => o.id))})
           AND awb IS NOT NULL`);
        return new Set(rows.map((r) => r.order_id.toString()));
    }
    async adoptEarlierParcel(o, epoch) {
        const [prior] = await this.db.$queryRaw `SELECT awb, account_id FROM qs_shipments
       WHERE order_id = ${o.id} AND epoch <> ${epoch} AND awb IS NOT NULL
       ORDER BY epoch DESC, id DESC LIMIT 1`;
        if (!prior)
            return false;
        const [cur] = await this.db.$queryRaw `
      SELECT awb FROM qs_shipments WHERE order_id = ${o.id} AND epoch = ${epoch}`;
        if (cur?.awb)
            return false;
        await this.db.$executeRaw `
      INSERT INTO qs_shipments
        (order_id, epoch, account_id, qs_reference, awb, state, pushed_at)
      VALUES (${o.id}, ${epoch}, ${prior.account_id}, ${(0, qs_payload_1.qsReference)(o.id, epoch)},
              ${prior.awb}, 'pushed', NOW())
      ON DUPLICATE KEY UPDATE
        awb = VALUES(awb), account_id = VALUES(account_id), state = 'pushed',
        qs_status_code = NULL, qs_substatus = NULL, qs_updated_on = NULL,
        last_error = NULL, move_error = NULL, terminal_at = NULL,
        final_moved_at = NULL, order_moved_at = NULL,
        pushed_at = COALESCE(pushed_at, NOW())`;
        await this.orders.invalidateAwbWrite(o.id);
        await this.purgeStaleRows(o.id, epoch);
        return true;
    }
    async purgeStaleRows(orderId, epoch) {
        await this.db.$executeRaw `
      DELETE FROM qs_shipments
       WHERE order_id = ${orderId} AND epoch <> ${epoch}
         AND awb IS NULL AND state IN ('failed','out_of_stock')`;
    }
    async checkLocalStock(orders, items) {
        const out = new Map();
        for (const o of orders)
            out.set(o.id.toString(), { ok: true });
        const managed = orders.filter((o) => Number(o.stock_managed) === 1 && !o.stock_applied_at);
        if (managed.length === 0)
            return out;
        const skuIds = [
            ...new Set(managed.flatMap((o) => (items.get(o.id.toString()) ?? []).map((i) => i.sku_id.toString()))),
        ].map((s) => BigInt(s));
        if (skuIds.length === 0)
            return out;
        const shelf = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT s.id, l.code, s.stock FROM product_skus s
                   JOIN sku_list l ON l.id = s.sku_list_id
                  WHERE s.id IN (${generated_1.Prisma.join(skuIds)})`);
        const balance = new Map(shelf.map((s) => [s.id.toString(), Number(s.stock)]));
        const codes = new Map(shelf.map((s) => [s.id.toString(), s.code]));
        for (const o of [...managed].sort((a, b) => (a.id < b.id ? -1 : 1))) {
            const need = new Map();
            for (const l of items.get(o.id.toString()) ?? []) {
                const k = l.sku_id.toString();
                need.set(k, (need.get(k) ?? 0) + Number(l.qty));
            }
            const short = [];
            for (const [k, n] of need) {
                const have = balance.get(k) ?? 0;
                if (have < n) {
                    short.push(`${codes.get(k) ?? `#${k}`} (need ${n}, have ${have})`);
                }
            }
            if (short.length > 0) {
                out.set(o.id.toString(), {
                    ok: false,
                    message: `Not enough stock — ${short.join(', ')}`,
                });
            }
            else {
                for (const [k, n] of need)
                    balance.set(k, (balance.get(k) ?? 0) - n);
            }
        }
        return out;
    }
    async logRefusal(o, opts, message) {
        if (!opts.moveOrders)
            return;
        await this.attempts.record(o.id, opts.actorId, opts.source ?? 'auto', false, message);
    }
    async loadOrders(ids) {
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT o.id, o.epoch, o.status, o.client_name, o.client_phone,
             o.client_phone_e164, o.client_email,
             COALESCE(ci.name_en, o.client_city) AS city, ar.name_en AS area,
             o.client_address, o.client_national_address, o.client_lat, o.client_lng,
             COALESCE(o.final_total, o.grand_total) AS cod, co.code AS country_code,
             o.stock_managed, o.stock_applied_at, pf.id_prefix, pf.id_suffix
        FROM orders o
        JOIN countries co ON co.id = o.country_id
        LEFT JOIN cities ci ON ci.id = o.client_city_id
        LEFT JOIN areas ar ON ar.id = o.client_area_id
        LEFT JOIN profile_fees pf ON pf.id = COALESCE(o.fee_profile_id, o.drop_profile_id)
       WHERE o.id IN (${generated_1.Prisma.join(ids)}) AND o.deleted_at IS NULL`);
        return new Map(rows.map((r) => [r.id.toString(), r]));
    }
    async loadItems(orderIds) {
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT i.order_id, i.sku_id, l.code, i.qty, i.unit_price
        FROM order_items i JOIN product_skus s ON s.id = i.sku_id
        JOIN sku_list l ON l.id = s.sku_list_id
       WHERE i.order_id IN (${generated_1.Prisma.join(orderIds)})
       ORDER BY i.order_id, i.id`);
        const m = new Map();
        for (const r of rows) {
            const k = r.order_id.toString();
            (m.get(k) ?? m.set(k, []).get(k)).push(r);
        }
        return m;
    }
};
exports.QsShipmentService = QsShipmentService;
exports.QsShipmentService = QsShipmentService = QsShipmentService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, common_1.Inject)(qs_order_mover_1.QS_ORDER_MOVER)),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        qs_gateway_service_1.QsGateway,
        qs_settings_service_1.QsSettingsService, Object, qs_attempt_service_1.QsAttemptService,
        qs_account_service_1.QsAccountService,
        qs_tracking_service_1.QsTrackingService,
        qs_account_router_service_1.QsAccountRouter,
        orders_service_1.OrdersService])
], QsShipmentService);
//# sourceMappingURL=qs-shipment.service.js.map