import { OrderMutationsService } from './order-mutations.service';
import { agentLocked } from './order-status';

/** From Confirmed on, an agent can still be set once but never changed or cleared. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const at = new Date();
const row = (id: bigint, status: string, agent: bigint | null, confirmed: Date | null = null, wfd: Date | null = null) =>
  ({ id, status, agent_id: agent, confirmed_at: confirmed, wfd_at: wfd }) as any;

describe('agentLocked', () => {
  it.each(['confirmed', 'wfd', 'dip', 'delivered', 'returned'])('%s locks a set agent, not an empty one', (s) => {
    expect(agentLocked(row(1n, s, 7n))).toBe(true);
    expect(agentLocked(row(1n, s, null))).toBe(false);
  });

  it.each(['pending', 'processing', 'no_answer', 'delayed', 'duplicated', 'cancelled'])('%s stays open', (s) => {
    expect(agentLocked(row(1n, s, 7n))).toBe(false);
  });

  it('a cancelled order is locked only if it got past the call center', () => {
    expect(agentLocked(row(1n, 'cancelled', 7n, at))).toBe(true);
    expect(agentLocked(row(1n, 'cancelled', 7n, null, at))).toBe(true);
    expect(agentLocked(row(1n, 'cancelled', null, at))).toBe(false);
  });
});

describe('assign', () => {
  function world(rows: any[]) {
    const sql: string[] = [];
    const updateMany = jest.fn(async (a: any) => ({ count: a.where.id.in.length }));
    const tx = {
      $queryRaw: async (q: TemplateStringsArray) => (sql.push(q.join('?')), rows),
      order: { updateMany },
    };
    const record = jest.fn();
    const invalidateMany = jest.fn(async () => undefined);
    const svc = Object.assign(Object.create(OrderMutationsService.prototype), {
      db: { $transaction: (cb: any) => cb(tx) },
      orders: { isAssignableAgent: async () => true },
      actorLabels: { labelFor: async () => 'x' },
      activity: { record },
      cache: { bumpVersion: async () => 1, get: async () => null, set: async () => undefined, del: async () => undefined },
      invalidateMany,
    });
    return { svc, sql, updateMany, record, invalidateMany };
  }

  it.each([9n, null])('agent %s: writes, logs and counts only the open orders', async (agent) => {
    const w = world([row(1n, 'pending', 7n), row(2n, 'confirmed', 7n), row(3n, 'delivered', null)]);
    await expect(w.svc.assign(1n, [1n, 2n, 3n], agent)).resolves.toBe(2);
    expect(w.sql[0]).toContain('FOR UPDATE');
    expect(w.updateMany.mock.calls[0][0].where).toEqual({ id: { in: [1n, 3n] } });
    expect(w.record.mock.calls.map(([a]: any) => a.entityId)).toEqual([1n, 3n]);
    expect(w.invalidateMany).toHaveBeenCalledWith([1n, 3n], false);
  });

  it('writes nothing when every order is locked', async () => {
    const w = world([row(2n, 'wfd', 7n)]);
    await expect(w.svc.assign(1n, [2n], null)).resolves.toBe(0);
    expect(w.updateMany).not.toHaveBeenCalled();
    expect(w.record).not.toHaveBeenCalled();
  });
});
