import { IntegrationsService } from './integrations.service';

/**
 * The Orders column = orders ACTUALLY created in the last 48h: finished intake jobs that point at an
 * order. Failed / retrying / pending jobs (and lifetime receipts) must never count.
 */
function make(groupBy: jest.Mock) {
  const svc = Object.create(IntegrationsService.prototype) as {
    withFailedCounts(p: { rows: Array<{ id: string }>; pageInfo: unknown }): Promise<{ rows: Array<Record<string, number | string>> }>;
  };
  Object.assign(svc, { db: { integrationIntakeJob: { groupBy } } });
  return svc;
}
const page = { rows: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], pageInfo: {} };

describe('Orders column (last 48h, created only)', () => {
  it('counts only done jobs that produced an order, separately from failures', async () => {
    const groupBy = jest.fn(async (a: { where: { status: unknown } }) => {
      const st = a.where.status as string | { in: string[] };
      return typeof st === 'string'
        ? [{ integrationId: 'A', _count: { _all: 7 } }] // done + orderId
        : [{ integrationId: 'A', _count: { _all: 3 } }, { integrationId: 'B', _count: { _all: 9 } }]; // failed
    });
    const out = await make(groupBy).withFailedCounts(page);
    const by = Object.fromEntries(out.rows.map((r) => [r.id, r]));
    expect(by.A.ordersCreated48h).toBe(7);
    expect(by.A.failedCount).toBe(3);
    expect(by.B.ordersCreated48h).toBe(0); // 9 failures, 0 orders → shows 0, not 9
    expect(by.B.failedCount).toBe(9);
    expect(by.C.ordersCreated48h).toBe(0);
  });

  it('the orders query is restricted to finished jobs with an order, inside 48h', async () => {
    const calls: Array<{ where: Record<string, unknown> }> = [];
    const groupBy = jest.fn(async (a: { where: Record<string, unknown> }) => {
      calls.push(a);
      return [];
    });
    const before = Date.now();
    await make(groupBy).withFailedCounts(page);
    const ordersQ = calls.find((c) => c.where.status === 'done');
    expect(ordersQ).toBeDefined();
    expect(ordersQ!.where.orderId).toEqual({ not: null });
    const since = (ordersQ!.where.createdAt as { gte: Date }).gte.getTime();
    expect(before - since).toBeGreaterThanOrEqual(48 * 3_600_000 - 1000);
    expect(before - since).toBeLessThan(48 * 3_600_000 + 5000);
  });

  it('a broken counter never takes the list down (rows still returned, zeros)', async () => {
    const out = await make(jest.fn().mockRejectedValue(new Error('db down'))).withFailedCounts(page);
    expect(out.rows).toHaveLength(3);
    expect(out.rows.every((r) => r.ordersCreated48h === 0 && r.failedCount === 0)).toBe(true);
  });

  it('an empty page does no query', async () => {
    const groupBy = jest.fn();
    await make(groupBy).withFailedCounts({ rows: [], pageInfo: {} });
    expect(groupBy).not.toHaveBeenCalled();
  });
});
