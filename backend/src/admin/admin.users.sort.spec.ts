import { AdminUsersService } from './admin.users.service';
import type { AdminUsersArgs } from './admin.args';

/** The sorts and filters Prisma cannot express: order activity (other database). */
describe('AdminUsersService — activity sort and filter', () => {
  const stat = (
    merchantId: string,
    orders48h: number,
    delivered: number,
    shipDenom: number,
  ) => ({
    merchantId,
    orders48h,
    delivered,
    shipDenom,
  });
  const wheres: unknown[] = [];
  const row = (id: bigint) => ({
    id,
    username: `u${id}`,
    accountManagerId: null,
    roleId: null,
    roles: [],
    _count: { permissions: 0 },
    profile: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    emailVerifiedAt: null,
    phoneVerifiedAt: null,
  });
  const prisma = {
    user: {
      findMany: (q: {
        where: { id?: { in?: bigint[] } };
        select: { username?: boolean };
      }) => {
        wheres.push(q.where);
        const ids = q.where.id?.in ?? [1n, 2n, 3n];
        return Promise.resolve(
          q.select.username ? [...ids].reverse().map(row) : ids.map(row),
        );
      },
      count: () => Promise.resolve(3),
      groupBy: () =>
        Promise.resolve([{ accountManagerId: 2n, _count: { _all: 4 } }]),
    },
  };
  const stats = {
    stamp: () => Promise.resolve('1:1'),
    all: () => Promise.resolve([stat('1', 0, 9, 10), stat('2', 5, 1, 10)]),
  };
  const service = new AdminUsersService(
    prisma as never,
    { hasAll: () => Promise.resolve(true) } as never,
    {
      count: (_e: string, _w: unknown, load: () => Promise<number>) => load(),
    } as never,
    {
      read: (
        _e: string,
        _v: unknown,
        _c: unknown,
        load: () => Promise<unknown>,
      ) => load(),
    } as never,
    { getOrLoad: () => Promise.resolve([]) } as never,
    stats as never,
  );
  const ids = async (args: object) =>
    (
      await service.list(
        { page: 1, perPage: 25, datePreset: 'all', ...args } as AdminUsersArgs,
        9n,
      )
    ).rows.map((r) => r.id);

  it('sorts by orders in the last 48h', async () => {
    expect(await ids({ sort: 'orders48h', dir: 'desc' })).toEqual([
      '2',
      '3',
      '1',
    ]);
  });

  it('sorts by delivery rate, nothing-shipped last in both directions', async () => {
    expect(await ids({ sort: 'stats30d', dir: 'desc' })).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(await ids({ sort: 'stats30d', dir: 'asc' })).toEqual([
      '2',
      '1',
      '3',
    ]);
  });

  it('idle = enabled, active and without an order in 48h', async () => {
    wheres.length = 0;
    await ids({ status: 'idle' });
    expect(wheres[0]).toMatchObject({
      AND: [{ status: 'active', active: true, id: { notIn: [2n] } }],
    });
  });

  it('counts merchants per manager, zero included, and sorts by it', async () => {
    expect(await service.managedCounts(['1', '2'])).toEqual([
      { managerId: '1', merchants: 0 },
      { managerId: '2', merchants: 4 },
    ]);
    expect((await ids({ sort: 'merchants', dir: 'desc' }))[0]).toBe('2');
  });

  it('filtering by a merchant nobody manages matches nobody', async () => {
    wheres.length = 0;
    await ids({ managesIds: ['3'] });
    // The first lookup is the merchants' own managers; the second, the list.
    expect(wheres[1]).toMatchObject({ AND: [{ id: { in: [] } }] });
  });
});
