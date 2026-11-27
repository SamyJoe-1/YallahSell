import { AdminCrudService } from './admin.crud.service';

/**
 * `AdminCrudService.saveUser` — the role-reconciliation half.
 *
 * The contract the Users form relies on: `roleIds` is the COMPLETE desired set.
 * Sending `[]` must strip every `user_roles` row AND null `users.role_id`.
 * Regression guard for "removed the role, got success, table still shows it".
 */
describe('AdminCrudService.saveUser — role reconciliation', () => {
  function make(existingRoleIds: bigint[]) {
    const txUserUpdate = jest.fn((args: unknown) => Promise.resolve({ id: 42n }));
    const txRoleFindMany = jest.fn(() =>
      Promise.resolve(existingRoleIds.map((roleId) => ({ roleId }))),
    );
    const txRoleDeleteMany = jest.fn(() => Promise.resolve({ count: 0 }));
    const txRoleCreateMany = jest.fn(() => Promise.resolve({ count: 0 }));

    const tx = {
      user: { update: txUserUpdate, create: jest.fn() },
      role: { findMany: jest.fn().mockResolvedValue([]) },
      agency: { upsert: jest.fn(), updateMany: jest.fn() },
      userRole: {
        findMany: txRoleFindMany,
        deleteMany: txRoleDeleteMany,
        createMany: txRoleCreateMany,
      },
    };

    const prisma = {
      user: {
        findFirst: jest.fn(() => Promise.resolve(null)), // no email clash
        findUnique: jest.fn(() =>
          Promise.resolve({
            id: 42n,
            username: 'existing-handle',
            roles: existingRoleIds.map((roleId) => ({ roleId })),
          }),
        ),
      },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    };

    const cache = {
      version: jest.fn(() => Promise.resolve(1)),
      del: jest.fn(() => Promise.resolve()),
      bumpVersion: jest.fn(() => Promise.resolve()),
    };
    const authz = { invalidateUserPerms: jest.fn(() => Promise.resolve()) };
    const activity = { record: jest.fn() };

    const service = new AdminCrudService(
      {} as never, // db (CatalogPrismaService)
      prisma as never,
      cache as never,
      authz as never,
      activity as never,
      {} as never, // storefront
      { emit: jest.fn() } as never, // notifications
      {} as never, // tokens
      {} as never, // geo
      {} as never, // config
    );

    return { service, txUserUpdate, txRoleDeleteMany, txRoleCreateMany };
  }

  const base = {
    id: '42',
    firstName: 'Sam',
    lastName: 'Joe',
    email: 'sam@example.com',
    status: 'active',
    twoFactorEmail: true,
  };

  it('roleIds: [] strips every user_roles row and nulls role_id', async () => {
    const { service, txUserUpdate, txRoleDeleteMany, txRoleCreateMany } =
      make([7n]);

    await service.saveUser({ ...base, roleIds: [] } as never, 1n);

    expect(txUserUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ roleId: null }) }),
    );
    expect(txRoleDeleteMany).toHaveBeenCalledWith({
      where: { userId: 42n, roleId: { in: [7n] } },
    });
    expect(txRoleCreateMany).not.toHaveBeenCalled();
  });

  it('roleIds omitted leaves user_roles untouched (documents the gap)', async () => {
    const { service, txUserUpdate, txRoleDeleteMany } = make([7n]);

    await service.saveUser({ ...base } as never, 1n);

    // role_id still nulled from the top-level column write…
    expect(txUserUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ roleId: null }) }),
    );
    // …but the join table is NOT reconciled when the field is absent.
    expect(txRoleDeleteMany).not.toHaveBeenCalled();
  });
});
