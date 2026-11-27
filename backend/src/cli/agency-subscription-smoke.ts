/* eslint-disable no-console */
/**
 * Agency subscriptions, end to end through the real service (spec P6).
 *
 *   npm run agency:subscription-smoke
 *
 * create -> one-active guard -> canPay window -> submit (idempotent) -> reject
 * (note required, fresh due) -> double-decide (409, and a real parallel race) ->
 * approve (extends from max(expiry, today)) -> daily job twice (idempotent) ->
 * close (open charge voided). Self-cleaning; touches no wallet.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { addMonths, toYmd } from '../subscriptions/subscription-status';

let pass = 0;
let fail = 0;
const check = (label: string, ok: boolean, extra = ''): void => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label} ${extra}`);
  }
};
const throws = async (fn: () => Promise<unknown>, rx: RegExp): Promise<boolean> => {
  try {
    await fn();
    return false;
  } catch (e) {
    return rx.test((e as Error).message);
  }
};
const addDays = (ymd: string, n: number): string => toYmd(new Date(new Date(`${ymd}T00:00:00Z`).getTime() + n * 86_400_000));

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const auth = app.get(PrismaService);
  const cat = app.get(CatalogPrismaService);
  const subs = app.get(SubscriptionsService);
  const ACTOR = 95n;
  const role = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });
  const country = await cat.country.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true, exchangeRate: true } });
  const today = subs.today();
  let agencyId: bigint | null = null;
  let subId: bigint | null = null;

  try {
    const u = await auth.user.create({
      data: { firstName: 'Zz', lastName: 'Sub', username: `zzsub${Date.now()}`, email: `zzsub${Date.now()}@example.invalid`, password: 'x', status: 'active', roleId: role.id, roles: { create: { roleId: role.id } } },
      select: { id: true },
    });
    agencyId = u.id;
    await auth.agency.create({ data: { userId: agencyId, active: true, createdBy: agencyId } });

    // Starts 27 days ago -> a monthly period expires in ~3 days (inside the pay window).
    const startsAt = addDays(today, -27);
    const expires = addMonths(startsAt, 1);
    subId = BigInt(
      await subs.save({ agencyId: String(agencyId), label: 'Zz plan', period: 'monthly', amountSrc: '120.00', countryId: country.id, startsAt } as never, ACTOR),
    );
    const mine0 = await subs.mine(agencyId);
    check('mySubscription returns the active one', mine0?.id === String(subId));
    check('server froze USD at the country rate', mine0?.amountBase === (120 / Number(country.exchangeRate)).toFixed(2) || Math.abs(Number(mine0?.amountBase) - 120 / Number(country.exchangeRate)) < 0.02, mine0?.amountBase);
    check('first charge is due and canPay (expiry inside 7 days)', mine0?.openCharge?.status === 'due' && mine0.canPay === true, JSON.stringify(mine0?.openCharge));
    check('expiry = start + 1 month', mine0?.expiresAt === expires, mine0?.expiresAt);

    check('a second ACTIVE subscription for the agency is refused', await throws(() => subs.save({ agencyId: String(agencyId), label: 'dup', period: 'monthly', amountSrc: '1', countryId: country.id, startsAt: today } as never, ACTOR), /already has an active/i));

    // submit (idempotent)
    const s1 = await subs.submit(agencyId, { note: 'paid by bank', proofPath: null });
    const s2 = await subs.submit(agencyId, { note: 'again' });
    check('submit moves due -> submitted', s1.status === 'submitted');
    check('a retried submit is idempotent (same charge, still the first note)', s2.id === s1.id && s2.payNote === 'paid by bank');
    const mine1 = await subs.mine(agencyId);
    check('canPay is false while a claim waits', mine1?.canPay === false);

    // reject needs a note, creates a fresh due
    check('reject without a note is refused', await throws(() => subs.decide({ chargeId: s1.id, approve: false } as never, ACTOR), /why/i));
    const rej = await subs.decide({ chargeId: s1.id, approve: false, note: 'wrong amount' } as never, ACTOR);
    check('reject -> rejected with its note', rej.status === 'rejected' && rej.decisionNote === 'wrong amount');
    check('a decided claim cannot be decided again (409)', await throws(() => subs.decide({ chargeId: s1.id, approve: true } as never, ACTOR), /already decided/i));
    const hist = await subs.history(subId, 1, 50, agencyId);
    check('history has the rejected claim AND a fresh due', hist.rows.some((c) => c.status === 'rejected') && hist.rows.some((c) => c.status === 'due'));
    check('history of another agency subscription is not found', await throws(() => subs.history(subId!, 1, 10, agencyId! + 1n), /does not exist/i));

    // race: two staff approve the same claim at once
    const s3 = await subs.submit(agencyId, { note: 'second try' });
    const results = await Promise.allSettled([
      subs.decide({ chargeId: s3.id, approve: true, note: 'ok' } as never, ACTOR),
      subs.decide({ chargeId: s3.id, approve: true, note: 'ok' } as never, 96n),
    ]);
    check('two concurrent approvals: exactly one wins', results.filter((r) => r.status === 'fulfilled').length === 1, JSON.stringify(results.map((r) => r.status)));
    const afterApprove = await subs.mine(agencyId);
    check('approval extended expiry by ONE month from max(expiry, today)', afterApprove?.expiresAt === addMonths(expires, 1), afterApprove?.expiresAt);
    check('no open charge right after approval (far from expiry)', afterApprove?.openCharge === null);
    check('agencies cannot pay when nothing is open', await throws(() => subs.submit(agencyId!, {}), /nothing to pay/i));

    // daily job: idempotent
    await cat.agencySubscription.update({ where: { id: subId }, data: { expiresAt: new Date(`${addDays(today, 5)}T00:00:00Z`), notifiedStage: 0 } });
    const r1 = await subs.runDaily();
    const r2 = await subs.runDaily();
    check('daily job opens the next due charge once', r1.charges >= 1 && r2.charges === 0, JSON.stringify([r1, r2]));
    check('daily job announces the 7-day stage once', r1.notified >= 1 && r2.notified === 0, JSON.stringify([r1, r2]));
    const mine2 = await subs.mine(agencyId);
    check('the new charge is due and payable', mine2?.openCharge?.status === 'due' && mine2.canPay === true);

    // close voids the open charge
    check('close succeeds', await subs.close(subId, 'ended', ACTOR));
    const gone = await subs.mine(agencyId);
    check('a closed subscription is no longer "mine"', gone === null);
    const open = await cat.agencySubscriptionCharge.count({ where: { subscriptionId: subId, status: { in: ['due', 'submitted'] } } });
    check('close voided every open charge', open === 0, String(open));
    check('a closed subscription cannot be edited', await throws(() => subs.save({ id: String(subId), agencyId: String(agencyId), label: 'x', period: 'monthly', amountSrc: '1', countryId: country.id, startsAt: today } as never, ACTOR), /active subscription/i));
  } finally {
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
