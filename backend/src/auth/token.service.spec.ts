import { TokenService } from './token.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';

/**
 * The account kill-switch as seen from the token layer:
 *
 *  • `isAccountActive` — the cache-first boolean the auth guards read on every
 *    request. False for a disabled OR soft-deleted user.
 *  • `rotate` — a held refresh token must not mint a fresh access token once
 *    the account is disabled, independently of the session-revoke that the
 *    toggle also runs.
 */
describe('TokenService — account kill-switch', () => {
  function make(overrides?: {
    userRow?: { active: boolean; deletedAt: Date | null } | null;
    session?: unknown;
  }) {
    const prisma = {
      user: {
        findUnique: jest.fn(() =>
          Promise.resolve(
            overrides?.userRow === undefined
              ? { active: true, deletedAt: null }
              : overrides.userRow,
          ),
        ),
      },
      userSession: {
        findFirst: jest.fn(() => Promise.resolve(overrides?.session ?? null)),
      },
    };
    const cache = {
      // Pass-through: exercise the loader, skip Redis.
      getOrLoad: jest.fn((_key: string, _ttl: number, loader: () => unknown) =>
        loader(),
      ),
      set: jest.fn(() => Promise.resolve()),
    };
    const config = {
      get: jest.fn(() => '30d'),
      getOrThrow: jest.fn(() => 's'),
    };
    const jwt = { signAsync: jest.fn(() => Promise.resolve('tok')) };

    const service = new TokenService(
      jwt as never,
      config as never,
      prisma as never,
      cache as never,
    );
    return { service, prisma, cache };
  }

  it('isAccountActive → true for a live, non-deleted user', async () => {
    const { service } = make({ userRow: { active: true, deletedAt: null } });
    await expect(service.isAccountActive(1n)).resolves.toBe(true);
  });

  it('isAccountActive → false for a disabled user', async () => {
    const { service } = make({ userRow: { active: false, deletedAt: null } });
    await expect(service.isAccountActive(1n)).resolves.toBe(false);
  });

  it('isAccountActive → false for a soft-deleted user', async () => {
    const { service } = make({
      userRow: { active: true, deletedAt: new Date() },
    });
    await expect(service.isAccountActive(1n)).resolves.toBe(false);
  });

  it('isAccountActive → false when the user row is gone', async () => {
    const { service } = make({ userRow: null });
    await expect(service.isAccountActive(1n)).resolves.toBe(false);
  });

  it('setAccountActiveFlag write-throughs the cache key', async () => {
    const { service, cache } = make();
    await service.setAccountActiveFlag(5n, false);
    expect(cache.set).toHaveBeenCalledWith('auth:actv:u5', false, 900);
  });

  it('rotate() rejects a refresh token whose account is disabled', async () => {
    const { service } = make({
      session: {
        id: 's1',
        userId: 1n,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { active: false, deletedAt: null, roleId: null },
      },
    });
    await expect(
      service.rotate('rawtoken', { ip: '::1', userAgent: 'x' }),
    ).rejects.toMatchObject({ code: ErrorCode.ACCOUNT_DISABLED });
  });

  it('rotate() rejects a refresh token whose account is soft-deleted', async () => {
    const { service } = make({
      session: {
        id: 's1',
        userId: 1n,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        user: { active: true, deletedAt: new Date(), roleId: null },
      },
    });
    await expect(service.rotate('rawtoken', {})).rejects.toBeInstanceOf(
      AppException,
    );
  });
});
