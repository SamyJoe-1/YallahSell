import { TokenService } from './token.service';
import { ErrorCode } from '../common/errors/error-codes';

/**
 * Refresh-rotation races — the "Authentication required" random logouts.
 * In-memory session table + Redis so the real `rotate` logic runs end to end.
 */
describe('TokenService.rotate concurrency', () => {
  interface Row {
    id: string;
    userId: bigint;
    refreshTokenHash: string;
    revokedAt: Date | null;
    expiresAt: Date;
    userAgent: string | null;
    ip: string | null;
  }

  function make() {
    const rows: Row[] = [];
    const redis = new Map<string, unknown>();
    const user = { active: true, deletedAt: null, roleId: null };
    let n = 0;
    const create = ({ data }: { data: Partial<Row> }) => {
      const row: Row = {
        id: data.id ?? `gen${++n}`,
        userId: data.userId!,
        refreshTokenHash: data.refreshTokenHash!,
        revokedAt: null,
        expiresAt: data.expiresAt!,
        userAgent: data.userAgent ?? null,
        ip: data.ip ?? null,
      };
      rows.push(row);
      return Promise.resolve(row);
    };
    const userSession = {
      findFirst: ({ where }: { where: { refreshTokenHash: string } }) =>
        Promise.resolve(
          (() => {
            const r = rows.find(
              (x) => x.refreshTokenHash === where.refreshTokenHash,
            );
            return r ? { ...r, user } : null;
          })(),
        ),
      findUnique: ({ where }: { where: { id: string } }) =>
        Promise.resolve(rows.find((x) => x.id === where.id) ?? null),
      updateMany: ({
        where,
      }: {
        where: { id?: string; userId?: bigint; revokedAt: null };
      }) => {
        let count = 0;
        for (const r of rows) {
          if (r.revokedAt) continue;
          if (where.id !== undefined && r.id !== where.id) continue;
          if (where.userId !== undefined && r.userId !== where.userId) continue;
          r.revokedAt = new Date();
          count++;
        }
        return Promise.resolve({ count });
      },
      create,
    };
    const prisma = {
      userSession,
      $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
        fn({ userSession }),
    };
    const cache = {
      get: (k: string) => Promise.resolve(redis.get(k) ?? null),
      set: (k: string, v: unknown) => {
        redis.set(k, v);
        return Promise.resolve();
      },
    };
    const config = { get: () => undefined, getOrThrow: () => 's' };
    const jwt = { signAsync: () => Promise.resolve('access') };
    const service = new TokenService(
      jwt as never,
      config as never,
      prisma as never,
      cache as never,
    );
    return { service, redis };
  }

  it('two tabs rotating the same token at once both stay signed in', async () => {
    const { service } = make();
    const first = await service.issueSession(1n, null, {});
    const [a, b] = await Promise.all([
      service.rotate(first.refreshToken, {}),
      service.rotate(first.refreshToken, {}),
    ]);
    expect(a.refreshToken).not.toBe(b.refreshToken);
    // Both new tokens keep working.
    await expect(service.rotate(a.refreshToken, {})).resolves.toBeDefined();
    await expect(service.rotate(b.refreshToken, {})).resolves.toBeDefined();
  });

  it('a lost refresh response can be retried with the old token', async () => {
    const { service } = make();
    const first = await service.issueSession(1n, null, {});
    await service.rotate(first.refreshToken, {}); // response "lost"
    await expect(service.rotate(first.refreshToken, {})).resolves.toBeDefined();
  });

  it('logout of the child kills the grace window', async () => {
    const { service } = make();
    const first = await service.issueSession(1n, null, {});
    const next = await service.rotate(first.refreshToken, {});
    await service.revokeByRawToken(next.refreshToken);
    await expect(service.rotate(first.refreshToken, {})).rejects.toMatchObject({
      code: ErrorCode.SESSION_INVALID,
    });
  });

  it('revoke-all (password reset) kills the grace window', async () => {
    const { service } = make();
    const first = await service.issueSession(1n, null, {});
    await service.rotate(first.refreshToken, {});
    await service.revokeAllForUser(1n);
    await expect(service.rotate(first.refreshToken, {})).rejects.toMatchObject({
      code: ErrorCode.SESSION_INVALID,
    });
  });

  it('an old rotated token is rejected once the grace marker is gone', async () => {
    const { service, redis } = make();
    const first = await service.issueSession(1n, null, {});
    await service.rotate(first.refreshToken, {});
    redis.clear(); // TTL elapsed / Redis down
    await expect(service.rotate(first.refreshToken, {})).rejects.toMatchObject({
      code: ErrorCode.SESSION_INVALID,
    });
  });
});
