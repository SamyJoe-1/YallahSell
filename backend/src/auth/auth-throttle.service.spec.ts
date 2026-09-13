import { AuthThrottleService } from './auth-throttle.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';

/**
 * The throttle's job: enforce when Redis is up, and get out of the way (fail
 * open) when it is down. Both are load-bearing — a limiter that hard-fails on a
 * cache blip would lock every user out of signing in.
 */
describe('AuthThrottleService', () => {
  function makeCache(up = true) {
    const store = new Map<string, number>();
    return {
      store,
      isUp: up,
      // Mirrors CacheService.incrWindow: increments, returns count; 0 when down.
      incrWindow: jest.fn((key: string) => {
        if (!up) return Promise.resolve(0);
        const n = (store.get(key) ?? 0) + 1;
        store.set(key, n);
        return Promise.resolve(n);
      }),
      get: jest.fn((key: string) =>
        Promise.resolve(up ? String(store.get(key) ?? 0) : null),
      ),
      del: jest.fn((key: string) => {
        store.delete(key);
        return Promise.resolve();
      }),
    };
  }

  it('hit() allows up to the limit, then throws RATE_LIMITED', async () => {
    const cache = makeCache();
    const svc = new AuthThrottleService(cache as never);
    // limit 3 → 3 pass, 4th throws
    for (let i = 0; i < 3; i++) await svc.hit('login:ip', '1.2.3.4', 3, 300);
    await expect(svc.hit('login:ip', '1.2.3.4', 3, 300)).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
  });

  it('hit() is a no-op when the id is missing (cannot attribute)', async () => {
    const cache = makeCache();
    const svc = new AuthThrottleService(cache as never);
    for (let i = 0; i < 100; i++) await svc.hit('login:ip', undefined, 3, 300);
    expect(cache.incrWindow).not.toHaveBeenCalled();
  });

  it('hit() FAILS OPEN when Redis is down', async () => {
    const cache = makeCache(false);
    const svc = new AuthThrottleService(cache as never);
    // 50 calls, limit 3 — none throw because incrWindow returns 0
    for (let i = 0; i < 50; i++) await svc.hit('login:ip', '1.2.3.4', 3, 300);
    expect(true).toBe(true);
  });

  it('failure counter locks after N, and clearFailures resets it', async () => {
    const cache = makeCache();
    const svc = new AuthThrottleService(cache as never);
    const id = 'victim@example.com';
    // Pre-check passes while under limit; each failure increments.
    for (let i = 0; i < 3; i++) {
      await svc.tooManyFailures('login', id, 3); // does not throw yet
      await svc.recordFailure('login', id, 900);
    }
    // Now 3 recorded → next pre-check throws.
    await expect(svc.tooManyFailures('login', id, 3)).rejects.toBeInstanceOf(
      AppException,
    );
    // Success clears it.
    await svc.clearFailures('login', id);
    await expect(svc.tooManyFailures('login', id, 3)).resolves.toBeUndefined();
  });

  it('failure counter is case-insensitive on the identifier', async () => {
    const cache = makeCache();
    const svc = new AuthThrottleService(cache as never);
    await svc.recordFailure('login', 'User@Example.com', 900);
    await svc.recordFailure('login', 'user@example.com', 900);
    // Both folded to the same key → count 2, throws at limit 2.
    await expect(
      svc.tooManyFailures('login', 'USER@EXAMPLE.COM', 2),
    ).rejects.toMatchObject({
      code: ErrorCode.RATE_LIMITED,
    });
  });
});
