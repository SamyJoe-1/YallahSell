/** Insights + Agents-performance + AdminAgents checks against the local DB. */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { InsightsService } from '../src/insights/insights.service';
import { AgentsPerformanceService } from '../src/agents-performance/agents-performance.service';
import { AdminAgentsService } from '../src/admin/admin.agents.service';
/* eslint-disable @typescript-eslint/no-explicit-any */
let failures = 0;
const check = (l: string, ok: boolean, d: unknown = '') => {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${l}${ok ? '' : ' — ' + JSON.stringify(d)}`);
};
const rej = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
};
(async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const cat = app.get(CatalogPrismaService) as any;
  const main = app.get(PrismaService) as any;
  const ins = app.get(InsightsService);
  const perf = app.get(AgentsPerformanceService);
  const agents = app.get(AdminAgentsService);
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const f: any = { from, to, dateField: 'CREATION' };
  const win = `created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)`;

  console.log('\nInsights');
  const unmasked = await ins.insights(f, true);
  const masked = await ins.insights(f, false);
  const unmasked2 = await ins.insights(f, true);
  const total = Number((await cat.$queryRawUnsafe(`SELECT COUNT(*) c FROM orders WHERE deleted_at IS NULL AND ${win}`, from, to))[0].c);
  const byStatus: Record<string, number> = {};
  for (const r of await cat.$queryRawUnsafe(`SELECT status s, COUNT(*) c FROM orders WHERE deleted_at IS NULL AND ${win} GROUP BY status`, from, to)) byStatus[r.s] = Number(r.c);
  const g = (k: string) => unmasked.statusGroups.find((x) => x.key === k);
  const sumGroups = unmasked.statusGroups.reduce((a, x) => a + x.count, 0);
  console.log(`  (orders in window=${total}; groups: ${unmasked.statusGroups.map((x) => x.key + ':' + x.count).join(' ')})`);
  check('status groups sum == total orders in window', sumGroups === total, { sumGroups, total });
  const hold = g('on_hold');
  const holdExpected = ['pending', 'processing', 'confirmed', 'no_answer'].reduce((a, s) => a + (byStatus[s] ?? 0), 0);
  check('On Hold == pending+processing+confirmed+no_answer (SQL)', hold?.count === holdExpected, { got: hold?.count, holdExpected });
  check('On Hold children sum == group', (hold?.children ?? []).reduce((a, c) => a + c.count, 0) === hold?.count, hold);
  const tr = g('in_transit');
  check('In transit == wfd+dip (SQL)', tr?.count === (byStatus.wfd ?? 0) + (byStatus.dip ?? 0), tr);
  check('delayed == SQL', (g('delayed')?.count ?? 0) === (byStatus.delayed ?? 0));
  check('shares add to ~1', Math.abs(unmasked.statusGroups.reduce((a, x) => a + x.share, 0) - 1) < 0.01 || total === 0);
  const named = unmasked.merchants.filter((m) => m.name && m.name !== '*******').length;
  check('unmasked view shows real merchant names', unmasked.merchants.length === 0 || named > 0, unmasked.merchants[0]?.name);
  check('masked view hides EVERY merchant name', masked.merchants.every((m) => m.name === '*******'), masked.merchants.map((m) => m.name).slice(0, 3));
  check('cache did not leak: unmasked again after masked still real', JSON.stringify(unmasked2.merchants.map((m) => m.name)) === JSON.stringify(unmasked.merchants.map((m) => m.name)));
  if (unmasked.merchants.length < 100) {
    const s = unmasked.merchants.reduce((a, m) => a + m.leads, 0);
    check('sum of merchant leads == total orders', s === total, { s, total });
  }
  const over = unmasked.merchants.find((m) => m.hold + m.delayed + m.cancelled + m.delivered + m.returned > m.leads);
  check('merchant status buckets never exceed leads', !over, over);
  const badRate = unmasked.merchants.find((m) => [m.confirmRate, m.cancelRate, m.deliveryRate].some((r) => r < 0 || r > 100.0001));
  check('merchant rates within 0..100', !badRate, badRate);

  console.log('\nAgents performance');
  const p: any = await perf.agentsPerformance(f);
  const ag: any[] = p.byAgent ?? [];
  console.log(`  (payload keys: ${Object.keys(p).join(',')}; agents=${ag.length})`);
  check('agent rows carry sales/expectedRevenue strings', ag.every((a) => typeof a.sales === 'string' && typeof a.expectedRevenue === 'string'));
  const b1 = ag.find((a) => a.hold + a.delayed + a.cancelled + a.returned > a.orders);
  check('agent row: hold+delayed+cancelled+returned <= orders', !b1, b1);
  const b2 = ag.find((a) => Number(a.expectedRevenue) + 0.005 < Number(a.sales));
  check('agent row: expectedRevenue >= sales', !b2, b2);
  const b3 = ag.find((a) => a.confirmRate > 100.0001 || a.deliveryRate > 100.0001);
  check('agent row: rates <= 100', !b3, b3);

  console.log('\nAdminAgents service');
  const me = (await main.user.findFirst({ where: { deletedAt: null, active: true, roles: { some: { role: { key: 'supervisor' } }, none: { role: { key: { not: 'supervisor' } } } } }, select: { id: true } }))!.id as bigint;
  console.log('  (acting as supervisor #' + me + ')');
  const page = await agents.list({ page: 1, perPage: 50, datePreset: 'all', sort: 'createdAt', dir: 'desc' } as any, me);
  console.log(`  (team rows=${page.rows.length})`);
  check('list contains only team accounts', page.rows.every((r: any) => ['supervisor', 'agent', 'super-agent'].includes(r.accountRoleKey)), page.rows.map((r: any) => r.accountRoleKey));
  const outsider = await main.user.findFirst({ where: { deletedAt: null, roles: { some: { role: { key: { in: ['admin', 'merchant'] } } } } }, select: { id: true } });
  if (outsider) {
    const id = String(outsider.id);
    check('read out-of-scope id -> not found', !!(await rej(agents.one(outsider.id, me))));
    check('update out-of-scope refused', !!(await rej(agents.update({ id, firstName: 'x', lastName: 'y', email: 'zz@zz.zz' } as any, me))));
    check('password reset out-of-scope refused', !!(await rej(agents.setPassword(id, 'Abcdef1234!', me))));
    check('deactivate out-of-scope refused', !!(await rej(agents.setActive(id, false, me))));
  }
  check('malformed id -> not found (no 500)', /exist/.test((await rej(agents.setActive('1 OR 1=1', false, me))) ?? ''));
  const email = `e2e-agent-${Date.now()}@example.test`;
  let newId = '';
  const extra: string[] = [];
  try {
    newId = await agents.create({ firstName: 'E2E', lastName: 'Agent', email, password: 'Abcdef1234!Zz', role: 'agent', countryCode: 'EG' } as any, me);
    const u = await main.user.findUnique({ where: { id: BigInt(newId) }, select: { status: true, roles: { select: { role: { select: { key: true } } } }, emailVerifiedAt: true } });
    check('created with exactly the requested team role, active, verified', u.status === 'active' && u.roles.length === 1 && u.roles[0].role.key === 'agent' && !!u.emailVerifiedAt, u);
    check('duplicate email refused', !!(await rej(agents.create({ firstName: 'E', lastName: 'A', email, password: 'Abcdef1234!Zz' } as any, me))));
    check('self-disable refused', !!(await rej(agents.setActive(newId, false, BigInt(newId)))));
    check('self password reset refused', !!(await rej(agents.setPassword(newId, 'Abcdef1234!Qq', BigInt(newId)))));
    check('disable works', (await agents.setActive(newId, false, me)) === true && (await main.user.findUnique({ where: { id: BigInt(newId) } })).active === false);
    const fresh = await agents.one(BigInt(newId), me);
    check('page reflects disable immediately (cache invalidated)', fresh.active === false, fresh.active);
    await agents.setActive(newId, true, me);
    check('re-enable reflected', (await agents.one(BigInt(newId), me)).active === true);
    // PEER TEST: a same-rank supervisor target
    const supId = await agents.create({ firstName: 'E2E', lastName: 'Peer', email: `e2e-peer-${Date.now()}@example.test`, password: 'Abcdef1234!Zz', role: 'supervisor', countryCode: 'EG' } as any, me);
    extra.push(supId);
    const sup = { id: BigInt(supId) };
    const myRoles = (await main.user.findUnique({ where: { id: me }, select: { roles: { select: { role: { select: { key: true } } } } } })).roles.map((r: any) => r.role.key);
    console.log('  (actor 95 roles: ' + myRoles.join(',') + ')');
    if (sup) {
      const dis = await rej(agents.setActive(String(sup.id), false, me));
      if (!dis) await agents.setActive(String(sup.id), true, me);
      console.log('  (peer supervisor #' + sup.id + ') disable -> ' + (dis ?? 'ALLOWED'));
      const sp = await agents.setPassword(String(sup.id), 'Abcdef1234!PEER', me).then(() => 'ALLOWED', (e: Error) => e.message);
      console.log('  peer supervisor password reset -> ' + sp);
      check('rank guard applies to password reset like it does to disable', dis === null ? true : sp !== 'ALLOWED', { dis, sp });
    }
  } catch (e) {
    failures++;
    console.log('  FAIL  crashed', (e as Error).stack);
  } finally {
    for (const x of extra) {
      await main.$executeRawUnsafe('DELETE FROM user_roles WHERE user_id = ?', BigInt(x)).catch(() => 0);
      await main.$executeRawUnsafe('DELETE FROM users WHERE id = ?', BigInt(x)).catch(() => 0);
    }
    if (newId) {
      await main.$executeRawUnsafe('DELETE FROM user_roles WHERE user_id = ?', BigInt(newId)).catch(() => 0);
      await main.$executeRawUnsafe('DELETE FROM users WHERE id = ?', BigInt(newId)).catch((e: Error) => console.log('  cleanup user:', e.message.slice(0, 100)));
    }
  }
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
  await app.close();
  process.exit(failures ? 1 : 0);
})();
