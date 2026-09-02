import { AdminCrudService } from './admin.crud.service';
import { AppException } from '../common/errors/app.exception';

/**
 * Focused unit tests for `AdminCrudService.setUserActive` — the account
 * kill-switch (`users.active`).
 *
 * What matters and is covered here:
 *   • the two server-authoritative guards (self, and role rank),
 *   • idempotence (setting the current state writes nothing, logs nothing),
 *   • the disable side effects fire as a set: column flip + revoke every
 *     session + write-through the guard's cache flag + audit.
 *
 * The Redis/Prisma plumbing (`cache.del`, `bumpVersion`, `version`) is mocked
 * to no-ops — it is the same invalidation block `saveUser` already ships and is
 * exercised by the plan's manual verification.
 */
describe('AdminCrudService.setUserActive', () => {
  type TargetRow = {
    id: bigint;
    email: string;
    username: string;
    active: boolean;
    roles: Array<{ role: { key: string; scope: string } }>;
  };

  function make(opts: {
    target: TargetRow;
    actorRoles?: Array<{ role: { key: string; scope: string } }>;
  }) {
    const userUpdate = jest.fn(() => Promise.resolve(opts.target));
    const prisma = {
      user: {
        findFirst: jest.fn(() => Promise.resolve(opts.target)),
        update: userUpdate,
      },
      userRole: {
        findMany: jest.fn(() => Promise.resolve(opts.actorRoles ?? [])),
      },
    };
    const cache = {
      version: jest.fn(() => Promise.resolve(1)),
      del: jest.fn(() => Promise.resolve()),
      bumpVersion: jest.fn(() => Promise.resolve()),
    };
    const authz = { invalidateUserPerms: jest.fn(() => Promise.resolve()) };
    const activity = { record: jest.fn() };
    const notifications = { emit: jest.fn(() => Promise.resolve()) };
    const tokens = {
      revokeAllForUser: jest.fn(() => Promise.resolve()),
      setAccountActiveFlag: jest.fn(() => Promise.resolve()),
    };

    const service = new AdminCrudService(
      {} as never, // db (CatalogPrismaService) — unreachable here
      prisma as never,
      cache as never,
      authz as never,
      activity as never,
      {} as never, // storefront — unreachable here
      notifications as never,
      tokens as never,
      { invalidateDialCodes: jest.fn(() => Promise.resolve()) } as never, // geo — unused on this path
      { get: jest.fn(() => ['http://localhost:3000']) } as never, // config — only mintAccessLink reads it
    );
    return {
      service,
      prisma,
      cache,
      authz,
      activity,
      notifications,
      tokens,
      userUpdate,
    };
  }

  const merchantTarget: TargetRow = {
    id: 42n,
    email: 'merchant@example.com',
    username: 'merchant',
    active: true,
    roles: [{ role: { key: 'merchant', scope: 'user' } }],
  };

  it('refuses to change your own account', async () => {
    const { service, userUpdate } = make({
      target: { ...merchantTarget, id: 7n },
    });
    await expect(service.setUserActive('7', false, 7n)).rejects.toBeInstanceOf(
      AppException,
    );
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('refuses when the actor does not outrank a super-admin target', async () => {
    const { service, userUpdate } = make({
      target: {
        ...merchantTarget,
        roles: [{ role: { key: 'super-admin', scope: 'admin' } }],
      },
      actorRoles: [{ role: { key: 'support', scope: 'admin' } }],
    });
    await expect(service.setUserActive('42', false, 9n)).rejects.toBeInstanceOf(
      AppException,
    );
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('refuses when a non-admin-scoped actor targets an admin-scoped user', async () => {
    const { service, userUpdate } = make({
      target: {
        ...merchantTarget,
        roles: [{ role: { key: 'support', scope: 'admin' } }],
      },
      actorRoles: [{ role: { key: 'merchant', scope: 'user' } }],
    });
    await expect(service.setUserActive('42', false, 9n)).rejects.toBeInstanceOf(
      AppException,
    );
    expect(userUpdate).not.toHaveBeenCalled();
  });

  it('is a no-op when the account is already in the requested state', async () => {
    const { service, userUpdate, activity, tokens } = make({
      target: { ...merchantTarget, active: true },
      actorRoles: [{ role: { key: 'super-admin', scope: 'admin' } }],
    });
    await expect(service.setUserActive('42', true, 9n)).resolves.toBe(true);
    expect(userUpdate).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('disabling flips the column, revokes every session, writes the guard flag and audits', async () => {
    const { service, userUpdate, tokens, activity, notifications } = make({
      target: { ...merchantTarget, active: true },
      actorRoles: [{ role: { key: 'super-admin', scope: 'admin' } }],
    });

    await expect(service.setUserActive('42', false, 9n)).resolves.toBe(true);

    expect(userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { active: false } }),
    );
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith(42n);
    expect(tokens.setAccountActiveFlag).toHaveBeenCalledWith(42n, false);
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'user.disabled', entityId: '42' }),
    );
    expect(notifications.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'user.disabled' }),
    );
  });

  it('re-enabling does NOT restore sessions', async () => {
    const { service, tokens, activity } = make({
      target: { ...merchantTarget, active: false },
      actorRoles: [{ role: { key: 'super-admin', scope: 'admin' } }],
    });

    await expect(service.setUserActive('42', true, 9n)).resolves.toBe(true);

    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
    expect(tokens.setAccountActiveFlag).toHaveBeenCalledWith(42n, true);
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'user.enabled' }),
    );
  });
});
