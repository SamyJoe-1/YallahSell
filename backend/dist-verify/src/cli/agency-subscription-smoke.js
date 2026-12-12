"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const prisma_service_1 = require("../prisma/prisma.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const subscriptions_service_1 = require("../subscriptions/subscriptions.service");
const subscription_status_1 = require("../subscriptions/subscription-status");
let pass = 0;
let fail = 0;
const check = (label, ok, extra = '') => {
    if (ok) {
        pass++;
        console.log(`  ✓ ${label}`);
    }
    else {
        fail++;
        console.log(`  ✗ ${label} ${extra}`);
    }
};
const throws = async (fn, rx) => {
    try {
        await fn();
        return false;
    }
    catch (e) {
        return rx.test(e.message);
    }
};
const addDays = (ymd, n) => (0, subscription_status_1.toYmd)(new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86_400_000));
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error'] });
    const auth = app.get(prisma_service_1.PrismaService);
    const cat = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const subs = app.get(subscriptions_service_1.SubscriptionsService);
    const ACTOR = 95n;
    const role = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });
    const country = await cat.country.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true, exchangeRate: true } });
    const today = subs.today();
    let agencyId = null;
    let subId = null;
    try {
        const u = await auth.user.create({
            data: { firstName: 'Zz', lastName: 'Sub', username: `zzsub${Date.now()}`, email: `zzsub${Date.now()}@example.invalid`, password: 'x', status: 'active', roleId: role.id, roles: { create: { roleId: role.id } } },
            select: { id: true },
        });
        agencyId = u.id;
        await auth.agency.create({ data: { userId: agencyId, active: true, createdBy: agencyId } });
        const startsAt = addDays(today, -27);
        const expires = (0, subscription_status_1.addMonths)(startsAt, 1);
        subId = BigInt(await subs.save({ agencyId: String(agencyId), label: 'Zz plan', period: 'monthly', amountSrc: '120.00', countryId: country.id, startsAt }, ACTOR));
        const mine0 = await subs.mine(agencyId);
        check('mySubscription returns the active one', mine0?.id === String(subId));
        check('server froze USD at the country rate', mine0?.amountBase === (120 / Number(country.exchangeRate)).toFixed(2) || Math.abs(Number(mine0?.amountBase) - 120 / Number(country.exchangeRate)) < 0.02, mine0?.amountBase);
        check('first charge is due and canPay (expiry inside 7 days)', mine0?.openCharge?.status === 'due' && mine0.canPay === true, JSON.stringify(mine0?.openCharge));
        check('expiry = start + 1 month', mine0?.expiresAt === expires, mine0?.expiresAt);
        check('a second ACTIVE subscription for the agency is refused', await throws(() => subs.save({ agencyId: String(agencyId), label: 'dup', period: 'monthly', amountSrc: '1', countryId: country.id, startsAt: today }, ACTOR), /already has an active/i));
        const s1 = await subs.submit(agencyId, { note: 'paid by bank', proofPath: null });
        const s2 = await subs.submit(agencyId, { note: 'again' });
        check('submit moves due -> submitted', s1.status === 'submitted');
        check('a retried submit is idempotent (same charge, still the first note)', s2.id === s1.id && s2.payNote === 'paid by bank');
        const mine1 = await subs.mine(agencyId);
        check('canPay is false while a claim waits', mine1?.canPay === false);
        check('reject without a note is refused', await throws(() => subs.decide({ chargeId: s1.id, approve: false }, ACTOR), /why/i));
        const rej = await subs.decide({ chargeId: s1.id, approve: false, note: 'wrong amount' }, ACTOR);
        check('reject -> rejected with its note', rej.status === 'rejected' && rej.decisionNote === 'wrong amount');
        check('a decided claim cannot be decided again (409)', await throws(() => subs.decide({ chargeId: s1.id, approve: true }, ACTOR), /already decided/i));
        const hist = await subs.history(subId, 1, 50, agencyId);
        check('history has the rejected claim AND a fresh due', hist.rows.some((c) => c.status === 'rejected') && hist.rows.some((c) => c.status === 'due'));
        check('history of another agency subscription is not found', await throws(() => subs.history(subId, 1, 10, agencyId + 1n), /does not exist/i));
        const s3 = await subs.submit(agencyId, { note: 'second try' });
        const results = await Promise.allSettled([
            subs.decide({ chargeId: s3.id, approve: true, note: 'ok' }, ACTOR),
            subs.decide({ chargeId: s3.id, approve: true, note: 'ok' }, 96n),
        ]);
        check('two concurrent approvals: exactly one wins', results.filter((r) => r.status === 'fulfilled').length === 1, JSON.stringify(results.map((r) => r.status)));
        const afterApprove = await subs.mine(agencyId);
        check('approval extended expiry by ONE month from max(expiry, today)', afterApprove?.expiresAt === (0, subscription_status_1.addMonths)(expires, 1), afterApprove?.expiresAt);
        check('no open charge right after approval (far from expiry)', afterApprove?.openCharge === null);
        check('agencies cannot pay when nothing is open', await throws(() => subs.submit(agencyId, {}), /nothing to pay/i));
        await cat.agencySubscription.update({ where: { id: subId }, data: { expiresAt: new Date(`${addDays(today, 5)}T00:00:00Z`), notifiedStage: 0 } });
        const r1 = await subs.runDaily();
        const r2 = await subs.runDaily();
        check('daily job opens the next due charge once', r1.charges >= 1 && r2.charges === 0, JSON.stringify([r1, r2]));
        check('daily job announces the 7-day stage once', r1.notified >= 1 && r2.notified === 0, JSON.stringify([r1, r2]));
        const mine2 = await subs.mine(agencyId);
        check('the new charge is due and payable', mine2?.openCharge?.status === 'due' && mine2.canPay === true);
        check('close succeeds', await subs.close(subId, 'ended', ACTOR));
        const gone = await subs.mine(agencyId);
        check('a closed subscription is no longer "mine"', gone === null);
        const open = await cat.agencySubscriptionCharge.count({ where: { subscriptionId: subId, status: { in: ['due', 'submitted'] } } });
        check('close voided every open charge', open === 0, String(open));
        check('a closed subscription cannot be edited', await throws(() => subs.save({ id: String(subId), agencyId: String(agencyId), label: 'x', period: 'monthly', amountSrc: '1', countryId: country.id, startsAt: today }, ACTOR), /active subscription/i));
    }
    finally {
        if (subId !== null) {
            await cat.agencySubscriptionCharge.deleteMany({ where: { subscriptionId: subId } });
            await cat.agencySubscription.deleteMany({ where: { id: subId } });
        }
        if (agencyId !== null) {
            await auth.agency.deleteMany({ where: { userId: agencyId } });
            await auth.userRole.deleteMany({ where: { userId: agencyId } });
            await auth.user.deleteMany({ where: { id: agencyId } });
        }
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=agency-subscription-smoke.js.map