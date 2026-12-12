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
var SubscriptionsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubscriptionsService = exports.SUBS_NS = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const notifications_service_1 = require("../notifications/notifications.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_util_1 = require("../admin/admin.util");
const subscription_status_1 = require("./subscription-status");
exports.SUBS_NS = 'subs';
let SubscriptionsService = class SubscriptionsService {
    static { SubscriptionsService_1 = this; }
    db;
    auth;
    cache;
    activity;
    notifications;
    static ADMIN_TTL = 21_600;
    static MINE_TTL = 86_400;
    constructor(db, auth, cache, activity, notifications) {
        this.db = db;
        this.auth = auth;
        this.cache = cache;
        this.activity = activity;
        this.notifications = notifications;
    }
    today() {
        return (0, subscription_status_1.toYmd)(new Date());
    }
    static charge(c) {
        return {
            id: c.id.toString(),
            subscriptionId: c.subscriptionId.toString(),
            periodFrom: (0, subscription_status_1.toYmd)(c.periodFrom),
            periodTo: (0, subscription_status_1.toYmd)(c.periodTo),
            amountSrc: c.amountSrc.toFixed(2),
            currencyCode: c.currencyCode,
            amountBase: c.amountBase.toFixed(2),
            status: c.status,
            payNote: c.payNote,
            proofPath: c.proofPath,
            submittedAt: c.submittedAt?.toISOString() ?? null,
            decisionNote: c.decisionNote,
            decidedAt: c.decidedAt?.toISOString() ?? null,
        };
    }
    static base(s, agencyLabel) {
        const open = s.charges.find((c) => c.status === 'due' || c.status === 'submitted') ?? null;
        return {
            id: s.id.toString(),
            agencyId: s.agencyId.toString(),
            agencyLabel,
            label: s.label,
            period: s.period,
            amountSrc: s.amountSrc.toFixed(2),
            currencyCode: s.currencyCode,
            countryId: s.countryId,
            amountBase: s.amountBase.toFixed(2),
            startsAt: (0, subscription_status_1.toYmd)(s.startsAt),
            expiresAt: (0, subscription_status_1.toYmd)(s.expiresAt),
            status: s.status,
            closeNote: s.closeNote,
            openCharge: open ? SubscriptionsService_1.charge(open) : null,
        };
    }
    derive(b, today) {
        const left = (0, subscription_status_1.daysLeft)(b.expiresAt, today);
        const active = b.status === 'active';
        return {
            ...b,
            daysLeft: left,
            expired: active && left < 0,
            canPay: active && (0, subscription_status_1.canPay)(b.openCharge?.status ?? null, left),
        };
    }
    async labels(ids) {
        if (ids.length === 0)
            return new Map();
        const rows = await this.auth.user.findMany({
            where: { id: { in: ids } },
            select: { id: true, firstName: true, lastName: true, username: true },
        });
        return new Map(rows.map((u) => [
            u.id.toString(),
            `#${u.id} ${`${u.firstName} ${u.lastName}`.trim() || u.username}`,
        ]));
    }
    async list(args) {
        const ver = await this.cache.version(exports.SUBS_NS);
        const sig = [args.page, args.perPage, args.agencyId ?? '', args.status ?? '', args.awaitingDecision ? 'a' : ''].join('|');
        const today = this.today();
        const doc = await this.cache.getOrLoad(`subs:v${ver}:admin:${sig}:${args.expiring ? 'x' : ''}${args.expiring ? today : ''}`, args.expiring ? 600 : SubscriptionsService_1.ADMIN_TTL, async () => {
            const where = {
                ...(args.agencyId ? { agencyId: BigInt(args.agencyId) } : {}),
                ...(args.status ? { status: args.status } : {}),
                ...(args.awaitingDecision ? { charges: { some: { status: 'submitted' } } } : {}),
                ...(args.expiring
                    ? { status: 'active', expiresAt: { lte: (0, subscription_status_1.parseYmd)(addDays(today, 7)) } }
                    : {}),
            };
            const total = await this.db.agencySubscription.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rows = await this.db.agencySubscription.findMany({
                where,
                include: { charges: { where: { status: { in: ['due', 'submitted'] } } } },
                orderBy: [{ status: 'asc' }, { expiresAt: 'asc' }, { id: 'desc' }],
                skip,
                take,
            });
            const labels = await this.labels(rows.map((r) => r.agencyId));
            return {
                pageInfo: info,
                rows: rows.map((r) => SubscriptionsService_1.base(r, labels.get(r.agencyId.toString()) ?? null)),
            };
        });
        return { pageInfo: doc.pageInfo, rows: doc.rows.map((b) => this.derive(b, today)) };
    }
    async history(subscriptionId, page, perPage, agencyOnly) {
        const sub = await this.db.agencySubscription.findUnique({ where: { id: subscriptionId }, select: { agencyId: true } });
        if (!sub || (agencyOnly !== null && sub.agencyId !== agencyOnly)) {
            throw app_exception_1.AppException.notFound('That subscription does not exist.');
        }
        const take = Math.min(Math.max(perPage, 1), 100);
        const where = { subscriptionId };
        const [total, rows] = await Promise.all([
            this.db.agencySubscriptionCharge.count({ where }),
            this.db.agencySubscriptionCharge.findMany({
                where,
                orderBy: { id: 'desc' },
                skip: (Math.max(page, 1) - 1) * take,
                take,
            }),
        ]);
        return { total, rows: rows.map((c) => SubscriptionsService_1.charge(c)) };
    }
    async mine(agencyId) {
        const ver = await this.cache.version(exports.SUBS_NS);
        const today = this.today();
        const b = await this.cache.getOrLoad(`subs:v${ver}:mine:${agencyId}`, SubscriptionsService_1.MINE_TTL, async () => {
            const s = await this.db.agencySubscription.findFirst({
                where: { agencyId, status: 'active' },
                include: { charges: { where: { status: { in: ['due', 'submitted'] } } } },
            });
            return s ? SubscriptionsService_1.base(s, null) : null;
        });
        return b ? this.derive(b, today) : null;
    }
    async save(input, actorId) {
        const agencyId = BigInt(input.agencyId);
        const ag = await this.auth.agency.findUnique({ where: { userId: agencyId }, select: { userId: true } });
        if (!ag)
            throw app_exception_1.AppException.validation('Pick an agency that exists.');
        const amount = new generated_1.Prisma.Decimal(input.amountSrc);
        if (amount.lte(0))
            throw app_exception_1.AppException.validation('The amount must be greater than zero.');
        const country = await this.db.country.findFirst({
            where: { id: input.countryId, deletedAt: null },
            select: { id: true, currencyCode: true, exchangeRate: true },
        });
        if (!country)
            throw app_exception_1.AppException.validation('Pick a country that still exists.');
        const rate = country.exchangeRate;
        const base = (0, subscription_status_1.toBase)(amount, rate);
        const period = input.period;
        let startsAt;
        try {
            startsAt = (0, subscription_status_1.toYmd)((0, subscription_status_1.parseYmd)(input.startsAt));
        }
        catch {
            throw app_exception_1.AppException.validation('Start date is not valid.');
        }
        let expiresAt;
        if (input.expiresAt) {
            try {
                expiresAt = (0, subscription_status_1.toYmd)((0, subscription_status_1.parseYmd)(input.expiresAt));
            }
            catch {
                throw app_exception_1.AppException.validation('Expiry date is not valid.');
            }
        }
        else if (period === 'manual') {
            throw app_exception_1.AppException.validation('A manual subscription needs an expiry date.');
        }
        else {
            expiresAt = (0, subscription_status_1.addPeriod)(startsAt, period);
        }
        if ((0, subscription_status_1.daysLeft)(expiresAt, startsAt) <= 0) {
            throw app_exception_1.AppException.validation('The expiry date must be after the start date.');
        }
        const id = input.id ? BigInt(input.id) : null;
        let savedId;
        try {
            savedId = await this.db.$transaction(async (tx) => {
                if (id) {
                    await this.lockSub(tx, id);
                    const cur = await tx.agencySubscription.findUnique({ where: { id } });
                    if (!cur || cur.status !== 'active') {
                        throw app_exception_1.AppException.validation('Only an active subscription can be edited.');
                    }
                    if (cur.agencyId !== agencyId) {
                        throw app_exception_1.AppException.validation('The agency of a subscription cannot be changed.');
                    }
                    await tx.agencySubscription.update({
                        where: { id },
                        data: {
                            label: input.label.trim(),
                            period,
                            amountSrc: amount,
                            currencyCode: country.currencyCode,
                            countryId: country.id,
                            exchangeRate: rate,
                            amountBase: base,
                            startsAt: (0, subscription_status_1.parseYmd)(startsAt),
                            expiresAt: (0, subscription_status_1.parseYmd)(expiresAt),
                            notifiedStage: 0,
                        },
                    });
                    await tx.agencySubscriptionCharge.updateMany({
                        where: { subscriptionId: id, status: 'due' },
                        data: {
                            amountSrc: amount,
                            currencyCode: country.currencyCode,
                            exchangeRate: rate,
                            amountBase: base,
                            periodTo: (0, subscription_status_1.parseYmd)(expiresAt),
                        },
                    });
                    return id;
                }
                const created = await tx.agencySubscription.create({
                    data: {
                        agencyId,
                        label: input.label.trim(),
                        period,
                        amountSrc: amount,
                        currencyCode: country.currencyCode,
                        countryId: country.id,
                        exchangeRate: rate,
                        amountBase: base,
                        startsAt: (0, subscription_status_1.parseYmd)(startsAt),
                        expiresAt: (0, subscription_status_1.parseYmd)(expiresAt),
                        createdBy: actorId,
                    },
                    select: { id: true },
                });
                await tx.agencySubscriptionCharge.create({
                    data: {
                        subscriptionId: created.id,
                        agencyId,
                        periodFrom: (0, subscription_status_1.parseYmd)(startsAt),
                        periodTo: (0, subscription_status_1.parseYmd)(expiresAt),
                        amountSrc: amount,
                        currencyCode: country.currencyCode,
                        exchangeRate: rate,
                        amountBase: base,
                        status: 'due',
                    },
                });
                return created.id;
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                throw app_exception_1.AppException.conflict('This agency already has an active subscription. Close it first.');
            }
            throw e;
        }
        await this.afterWrite();
        this.activity.record({
            action: id ? 'agency.subscription_updated' : 'agency.subscription_created',
            entityType: 'user',
            entityId: agencyId,
            summary: `${id ? 'Updated' : 'Created'} subscription "${input.label.trim()}" for agency #${agencyId} (${amount.toFixed(2)} ${country.currencyCode}, expires ${expiresAt})`,
            actorId,
        });
        return savedId.toString();
    }
    async close(id, note, actorId) {
        await this.db.$transaction(async (tx) => {
            await this.lockSub(tx, id);
            const s = await tx.agencySubscription.findUnique({ where: { id } });
            if (!s)
                throw app_exception_1.AppException.notFound('That subscription does not exist.');
            if (s.status === 'closed')
                return;
            await tx.agencySubscription.update({
                where: { id },
                data: { status: 'closed', closedAt: new Date(), closedBy: actorId, closeNote: note?.trim() || null },
            });
            await tx.agencySubscriptionCharge.updateMany({
                where: { subscriptionId: id, status: { in: ['due', 'submitted'] } },
                data: { status: 'void' },
            });
        });
        await this.afterWrite();
        this.activity.record({
            action: 'agency.subscription_closed',
            entityType: 'agency-subscription',
            entityId: id,
            summary: `Closed agency subscription #${id}`,
            actorId,
        });
        return true;
    }
    async decide(input, actorId) {
        const chargeId = BigInt(input.chargeId);
        const note = input.note?.trim() || null;
        if (!input.approve && !note)
            throw app_exception_1.AppException.validation('Say why the payment was rejected.');
        const today = this.today();
        const out = await this.db.$transaction(async (tx) => {
            const c0 = await tx.agencySubscriptionCharge.findUnique({ where: { id: chargeId }, select: { subscriptionId: true } });
            if (!c0)
                throw app_exception_1.AppException.notFound('That payment no longer exists.');
            await this.lockSub(tx, c0.subscriptionId);
            const sub = await tx.agencySubscription.findUniqueOrThrow({ where: { id: c0.subscriptionId } });
            const to = input.approve ? 'paid' : 'rejected';
            if (!(0, subscription_status_1.canMove)('submitted', to))
                throw app_exception_1.AppException.conflict('Illegal transition.');
            const moved = await tx.agencySubscriptionCharge.updateMany({
                where: { id: chargeId, status: 'submitted' },
                data: { status: to, decisionNote: note, decidedBy: actorId, decidedAt: new Date() },
            });
            if (moved.count === 0) {
                throw app_exception_1.AppException.conflict('This payment was already decided.', { rule: 'already_decided' });
            }
            const charge = await tx.agencySubscriptionCharge.findUniqueOrThrow({ where: { id: chargeId } });
            if (input.approve) {
                const old = (0, subscription_status_1.toYmd)(sub.expiresAt);
                let newExpiry;
                if (sub.period === 'manual') {
                    if (!input.newExpiresAt)
                        throw app_exception_1.AppException.validation('Set the new expiry date for a manual subscription.');
                    newExpiry = (0, subscription_status_1.toYmd)((0, subscription_status_1.parseYmd)(input.newExpiresAt));
                    if ((0, subscription_status_1.daysLeft)(newExpiry, old) <= 0)
                        throw app_exception_1.AppException.validation('The new expiry must be after the current one.');
                }
                else {
                    newExpiry = (0, subscription_status_1.nextExpiry)(old, today, sub.period);
                }
                await tx.agencySubscription.update({
                    where: { id: sub.id },
                    data: { expiresAt: (0, subscription_status_1.parseYmd)(newExpiry), notifiedStage: 0 },
                });
            }
            else {
                await tx.agencySubscriptionCharge.create({
                    data: {
                        subscriptionId: sub.id,
                        agencyId: sub.agencyId,
                        periodFrom: charge.periodFrom,
                        periodTo: charge.periodTo,
                        amountSrc: charge.amountSrc,
                        currencyCode: charge.currencyCode,
                        exchangeRate: charge.exchangeRate,
                        amountBase: charge.amountBase,
                        status: 'due',
                    },
                });
            }
            return { charge, agencyId: sub.agencyId, label: sub.label };
        });
        await this.afterWrite();
        void this.notifications.emit({
            type: input.approve ? 'invoice.subscription_approved' : 'invoice.subscription_rejected',
            entityType: 'agency-subscription',
            entityId: out.charge.subscriptionId.toString(),
            title: input.approve ? 'Subscription payment approved' : 'Subscription payment rejected',
            body: input.approve
                ? `Your payment for "${out.label}" was approved.`
                : `Your payment for "${out.label}" was rejected: ${note}`,
            data: { subscriptionId: out.charge.subscriptionId.toString() },
            targets: [out.agencyId],
            actorId,
        });
        this.activity.record({
            action: input.approve ? 'agency.subscription_approved' : 'agency.subscription_rejected',
            entityType: 'agency-subscription',
            entityId: out.charge.subscriptionId,
            summary: `${input.approve ? 'Approved' : 'Rejected'} subscription payment #${chargeId}${note ? `: ${note}` : ''}`,
            actorId,
        });
        return SubscriptionsService_1.charge(out.charge);
    }
    async recordPayment(subscriptionId, note, newExpiresAt, actorId) {
        const today = this.today();
        await this.db.$transaction(async (tx) => {
            await this.lockSub(tx, subscriptionId);
            const sub = await tx.agencySubscription.findUnique({ where: { id: subscriptionId } });
            if (!sub || sub.status !== 'active')
                throw app_exception_1.AppException.validation('Only an active subscription can be paid.');
            const open = await tx.agencySubscriptionCharge.findFirst({ where: { subscriptionId, status: { in: ['due', 'submitted'] } } });
            if (!open)
                throw app_exception_1.AppException.validation('There is no open payment on this subscription.');
            const moved = await tx.agencySubscriptionCharge.updateMany({
                where: { id: open.id, status: { in: ['due', 'submitted'] } },
                data: { status: 'paid', decisionNote: note?.trim() || 'Recorded by staff', decidedBy: actorId, decidedAt: new Date() },
            });
            if (moved.count === 0)
                throw app_exception_1.AppException.conflict('This payment was already decided.');
            const old = (0, subscription_status_1.toYmd)(sub.expiresAt);
            let newExpiry;
            if (sub.period === 'manual') {
                if (!newExpiresAt)
                    throw app_exception_1.AppException.validation('Set the new expiry date for a manual subscription.');
                newExpiry = (0, subscription_status_1.toYmd)((0, subscription_status_1.parseYmd)(newExpiresAt));
                if ((0, subscription_status_1.daysLeft)(newExpiry, old) <= 0)
                    throw app_exception_1.AppException.validation('The new expiry must be after the current one.');
            }
            else {
                newExpiry = (0, subscription_status_1.nextExpiry)(old, today, sub.period);
            }
            await tx.agencySubscription.update({ where: { id: sub.id }, data: { expiresAt: (0, subscription_status_1.parseYmd)(newExpiry), notifiedStage: 0 } });
        });
        await this.afterWrite();
        this.activity.record({
            action: 'agency.subscription_approved',
            entityType: 'agency-subscription',
            entityId: subscriptionId,
            summary: `Recorded a payment for subscription #${subscriptionId}`,
            actorId,
        });
        return true;
    }
    async submit(agencyId, input) {
        const today = this.today();
        const res = await this.db.$transaction(async (tx) => {
            const sub = await tx.agencySubscription.findFirst({ where: { agencyId, status: 'active' }, select: { id: true } });
            if (!sub)
                throw app_exception_1.AppException.notFound('You have no active subscription.');
            await this.lockSub(tx, sub.id);
            const s = await tx.agencySubscription.findUniqueOrThrow({ where: { id: sub.id } });
            const open = await tx.agencySubscriptionCharge.findFirst({ where: { subscriptionId: s.id, status: { in: ['due', 'submitted'] } } });
            if (!open)
                throw app_exception_1.AppException.validation('There is nothing to pay right now.');
            if (open.status === 'submitted')
                return { charge: open, fresh: false, label: s.label };
            if (!(0, subscription_status_1.canPay)('due', (0, subscription_status_1.daysLeft)((0, subscription_status_1.toYmd)(s.expiresAt), today))) {
                throw app_exception_1.AppException.validation('Payment opens 7 days before the subscription expires.', { rule: 'too_early' });
            }
            if (!(0, subscription_status_1.canMove)('due', 'submitted'))
                throw app_exception_1.AppException.conflict('Illegal transition.');
            const moved = await tx.agencySubscriptionCharge.updateMany({
                where: { id: open.id, status: 'due' },
                data: {
                    status: 'submitted',
                    payNote: input.note?.trim() || null,
                    proofPath: input.proofPath ?? null,
                    submittedAt: new Date(),
                },
            });
            const charge = await tx.agencySubscriptionCharge.findUniqueOrThrow({ where: { id: open.id } });
            return { charge, fresh: moved.count === 1, label: s.label };
        });
        if (res.fresh) {
            await this.afterWrite();
            void this.notifications.emit({
                type: 'invoice.subscription_submitted',
                entityType: 'agency-subscription',
                entityId: res.charge.subscriptionId.toString(),
                title: 'Agency subscription payment',
                body: `Agency #${agencyId} says it paid "${res.label}" (${res.charge.amountSrc.toFixed(2)} ${res.charge.currencyCode}).`,
                data: { subscriptionId: res.charge.subscriptionId.toString(), agencyId: agencyId.toString() },
                actorId: agencyId,
            });
        }
        return SubscriptionsService_1.charge(res.charge);
    }
    async runDaily() {
        const today = this.today();
        const horizon = (0, subscription_status_1.parseYmd)(addDays(today, 7));
        const subs = await this.db.agencySubscription.findMany({
            where: { status: 'active', expiresAt: { lte: horizon } },
            include: { charges: { where: { status: { in: ['due', 'submitted'] } }, select: { id: true } } },
            take: 2000,
        });
        let charges = 0;
        let notified = 0;
        for (const s of subs) {
            if (s.charges.length === 0) {
                const from = (0, subscription_status_1.toYmd)(s.expiresAt);
                let to = from;
                if (s.period !== 'manual')
                    to = (0, subscription_status_1.addPeriod)(from, s.period);
                try {
                    await this.db.agencySubscriptionCharge.create({
                        data: {
                            subscriptionId: s.id,
                            agencyId: s.agencyId,
                            periodFrom: (0, subscription_status_1.parseYmd)(from),
                            periodTo: (0, subscription_status_1.parseYmd)(to),
                            amountSrc: s.amountSrc,
                            currencyCode: s.currencyCode,
                            exchangeRate: s.exchangeRate,
                            amountBase: s.amountBase,
                            status: 'due',
                        },
                    });
                    charges++;
                }
                catch (e) {
                    if (!(e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002'))
                        throw e;
                }
            }
            const stage = (0, subscription_status_1.stageFor)((0, subscription_status_1.daysLeft)((0, subscription_status_1.toYmd)(s.expiresAt), today));
            if (stage > s.notifiedStage) {
                const won = await this.db.agencySubscription.updateMany({
                    where: { id: s.id, notifiedStage: { lt: stage } },
                    data: { notifiedStage: stage },
                });
                if (won.count === 1) {
                    const left = (0, subscription_status_1.daysLeft)((0, subscription_status_1.toYmd)(s.expiresAt), today);
                    await this.notifications.emit({
                        type: left < 0 ? 'invoice.subscription_expired' : 'invoice.subscription_due',
                        entityType: 'agency-subscription',
                        entityId: s.id.toString(),
                        title: left < 0 ? 'Subscription expired' : 'Subscription due soon',
                        body: left < 0
                            ? `Your subscription "${s.label}" expired ${-left} day(s) ago.`
                            : left === 0
                                ? `Your subscription "${s.label}" expires today.`
                                : `Your subscription "${s.label}" expires in ${left} day(s).`,
                        data: { subscriptionId: s.id.toString() },
                        targets: [s.agencyId],
                    });
                    notified++;
                }
            }
        }
        if (charges || notified)
            await this.afterWrite();
        return { charges, notified };
    }
    async lockSub(tx, id) {
        await tx.$queryRaw `SELECT id FROM agency_subscriptions WHERE id = ${id} FOR UPDATE`;
    }
    async afterWrite() {
        await this.cache.bumpVersion(exports.SUBS_NS);
    }
};
exports.SubscriptionsService = SubscriptionsService;
exports.SubscriptionsService = SubscriptionsService = SubscriptionsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        notifications_service_1.NotificationsService])
], SubscriptionsService);
function addDays(ymd, n) {
    return (0, subscription_status_1.toYmd)(new Date((0, subscription_status_1.parseYmd)(ymd).getTime() + n * 86_400_000));
}
//# sourceMappingURL=subscriptions.service.js.map