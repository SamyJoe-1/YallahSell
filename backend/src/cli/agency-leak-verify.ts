/* eslint-disable no-console */
/**
 * Agency scope must never leak another merchant's data (spec risk S1/S2).
 *
 *   npm run agency:leak-verify
 *
 * Builds a throw-away agency over two REAL merchants that already have orders,
 * warms the staff caches FIRST (the dangerous direction: an agency reading a
 * staff-keyed entry), then asserts through the real services that the agency
 * sees only its set, a foreign merchant filter yields nothing, a foreign id is
 * "not found", and a detach takes effect immediately. Self-cleaning.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { cacheToken } from '../scope/merchant-scope';
import { OrdersService, type Viewer } from '../orders/orders.service';
import { ReportsService } from '../reports/reports.service';
import { WalletService } from '../wallet/wallet.service';
import { InvoicesService } from '../invoices/invoices.service';

const TAG = 'zzagencyleak';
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

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const auth = app.get(PrismaService);
  const cat = app.get(CatalogPrismaService);
  const scopeSvc = app.get(MerchantScopeService);
  const orders = app.get(OrdersService);
  const reports = app.get(ReportsService);
  const wallet = app.get(WalletService);
  const invoices = app.get(InvoicesService);

  const top = await cat.$queryRawUnsafe<{ m: bigint; c: bigint }[]>(
    'SELECT merchant_id AS m, COUNT(*) AS c FROM orders WHERE deleted_at IS NULL GROUP BY merchant_id ORDER BY c DESC LIMIT 3',
  );
  if (top.length < 3) {
    console.log('Need ≥3 merchants with orders in the local DB — skipping.');
    await app.close();
    return;
  }
  const [a1, a2, outsider] = top.map((t) => BigInt(t.m));
  const agencyRole = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });

  let agencyId: bigint | null = null;
  const prevAgency = new Map<string, bigint | null>();
  try {
    for (const id of [a1, a2]) {
      const u = await auth.user.findUniqueOrThrow({ where: { id }, select: { agencyId: true } });
      prevAgency.set(String(id), u.agencyId);
    }
    const u = await auth.user.create({
      data: {
        firstName: 'Zz', lastName: 'Agency', username: `${TAG}${Date.now()}`,
        email: `${TAG}${Date.now()}@example.invalid`, password: 'x', status: 'active',
        roleId: agencyRole.id, roles: { create: { roleId: agencyRole.id } },
      },
      select: { id: true },
    });
    agencyId = u.id;
    await auth.agency.create({ data: { userId: agencyId, active: true, createdBy: agencyId } });
    await auth.user.updateMany({ where: { id: { in: [a1, a2] } }, data: { agencyId } });
    await scopeSvc.bump();

    const sc = await scopeSvc.resolve(agencyId, {
      all: 'orders.viewAll', agency: 'orders.viewAgency', self: 'orders.view',
    });
    check('scope resolves to agency', sc.kind === 'agency');
    if (sc.kind !== 'agency') throw new Error('scope not agency');
    const set = new Set(sc.ids.map(String));
    check('scope = members + itself', set.size === 3 && set.has(String(agencyId)) && set.has(String(a1)) && set.has(String(a2)));

    const staff: Viewer = { id: 1n, canViewAll: true };
    const ag: Viewer = { id: agencyId, canViewAll: false, agency: { ids: sc.ids, token: cacheToken(sc) } };

    // Warm the STAFF caches first.
    const staffAll = await orders.list(staff, { perPage: 100 });
    await orders.countriesWithOrders(staff);
    await reports.report({ from: '2000-01-01', to: '2100-01-01', dateField: 'CREATION' } as never);

    const agAll = await orders.list(ag, { perPage: 100 });
    const rows = agAll.rows as Array<{ merchantId: string | bigint }>;
    check('agency order list ⊆ its set', rows.every((r) => set.has(String(r.merchantId))));
    const expected = top.slice(0, 2).reduce((n, t) => n + Number(t.c), 0);
    check(`agency order total = members' orders (${expected})`, agAll.pageInfo.total === expected, `got ${agAll.pageInfo.total}`);
    check('agency total < staff total', agAll.pageInfo.total < staffAll.pageInfo.total);

    const foreign = await orders.list(ag, { merchantId: String(outsider), perPage: 50 });
    check('foreign merchant filter → empty', foreign.pageInfo.total === 0);

    const mixed = await orders.list(ag, { merchantIds: [String(a1), String(outsider)], perPage: 100 });
    check('mixed filter keeps only the member', (mixed.rows as Array<{ merchantId: string | bigint }>).every((r) => String(r.merchantId) === String(a1)));

    const one = await cat.order.findFirstOrThrow({ where: { merchantId: outsider, deletedAt: null }, select: { id: true } });
    let notFound = false;
    try {
      await orders.detail(ag, one.id);
    } catch (e) {
      notFound = /not found/i.test((e as Error).message);
    }
    check('foreign order id → not found', notFound);

    const repAll = await reports.report({ from: '2000-01-01', to: '2100-01-01', dateField: 'CREATION', agencyScope: { ids: sc.ids, token: cacheToken(sc) } } as never);
    const repStaff = await reports.report({ from: '2000-01-01', to: '2100-01-01', dateField: 'CREATION' } as never);
    check('report differs from staff report (own cache key)', JSON.stringify(repAll) !== JSON.stringify(repStaff));

    // ── P3: wallet / invoices / bank accounts ─────────────────────────────
    const agTok = { ids: sc.ids, token: cacheToken(sc) };
    await wallet.adminList({ page: 1, perPage: 100 } as never, 1n, null); // warm staff
    const wl = await wallet.adminList({ page: 1, perPage: 100 } as never, agencyId, agTok);
    check('wallet feed ⊆ agency set', (wl.rows as Array<{ userId: string | bigint }>).every((r) => set.has(String(r.userId))));
    const wlForeign = await wallet.adminList({ page: 1, perPage: 50, userId: String(outsider) } as never, agencyId, agTok);
    check('wallet feed with foreign userId → empty', wlForeign.pageInfo.total === 0);

    const inv = await invoices.merchantInvoices({ page: 1, perPage: 100, dir: 'desc' } as never, 1n, agTok);
    check('wallets list ⊆ agency set', (inv.rows as Array<{ userId: string | bigint }>).every((r) => set.has(String(r.userId))));
    const invForeign = await invoices.merchantInvoices({ page: 1, perPage: 50, dir: 'desc', search: String(outsider) } as never, 1n, agTok);
    check('wallets search for foreign id → empty', invForeign.pageInfo.total === 0);

    const banks = await invoices.bankAccounts({ page: 1, perPage: 100 } as never, { id: agencyId, canManageAll: false, agencyIds: sc.ids });
    check('bank accounts ⊆ agency set', (banks.rows as Array<{ userId: string | bigint }>).every((r) => set.has(String(r.userId))));
    const banksForeign = await invoices.bankAccounts({ page: 1, perPage: 50, userId: String(outsider) } as never, { id: agencyId, canManageAll: false, agencyIds: sc.ids });
    check('bank accounts for foreign userId → empty', banksForeign.pageInfo.total === 0);

    const foreignTxn = await cat.walletTxn.findFirst({ where: { userId: outsider }, select: { id: true } });
    if (foreignTxn) {
      let nf = false;
      try {
        await wallet.detail({ id: agencyId, canViewAll: false, agencyIds: sc.ids }, foreignTxn.id.toString());
      } catch (e) {
        nf = /no longer exists|not found/i.test((e as Error).message);
      }
      check('foreign wallet txn detail → not found', nf);
    }
    let walletNf = false;
    try {
      await wallet.overview({ id: agencyId, canViewAll: false, agencyIds: sc.ids }, String(outsider));
    } catch (e) {
      walletNf = /no longer exists|not found/i.test((e as Error).message);
    }
    check('foreign wallet overview → not found', walletNf);

    // Detach a2 → gone immediately (version bump).
    await auth.user.update({ where: { id: a2 }, data: { agencyId: null } });
    await scopeSvc.bump();
    const sc2 = await scopeSvc.resolve(agencyId, { all: 'orders.viewAll', agency: 'orders.viewAgency', self: 'orders.view' });
    const ag2: Viewer = { id: agencyId, canViewAll: false, agency: { ids: sc2.kind === 'agency' ? sc2.ids : [], token: cacheToken(sc2) } };
    const after = await orders.list(ag2, { perPage: 100 });
    check('after detach, a2 orders are gone', (after.rows as Array<{ merchantId: string | bigint }>).every((r) => String(r.merchantId) !== String(a2)));
  } finally {
    await auth.user.updateMany({ where: { id: { in: [a1, a2] } }, data: { agencyId: null } });
    for (const [id, v] of prevAgency) await auth.user.update({ where: { id: BigInt(id) }, data: { agencyId: v } });
    if (agencyId !== null) {
      await auth.agency.deleteMany({ where: { userId: agencyId } });
      await auth.userRole.deleteMany({ where: { userId: agencyId } });
      await auth.user.deleteMany({ where: { id: agencyId } });
    }
    await scopeSvc.bump();
    await app.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
