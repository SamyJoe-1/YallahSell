import { Injectable, Logger } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';

/**
 * Brute-force / abuse mitigation for the unauthenticated auth surface.
 *
 * WHY IT LIVES HERE AND NOT AT A GLOBAL GUARD. The keys are per-IP *and*
 * per-identifier, and the identifier is only known inside the resolver's input —
 * a transport-level guard cannot see "which account is being hammered". So the
 * throttle is applied at the few service methods that are the actual attack
 * surface (login, OTP verify, password reset, access-link redeem, register).
 *
 * FAIL-OPEN, DELIBERATELY. Built on `CacheService.incrWindow`, which returns 0
 * when Redis is down (see its contract). A cache outage must not lock every
 * user out of signing in — the primary defence against an offline password
 * guess is argon2's cost plus the CRITICAL type-check in TokenService; this
 * layer is defence-in-depth that slows online guessing when Redis is up. A
 * distributed limiter still belongs at the edge (CLAUDE.md §6); this is the app
 * tier's share of that responsibility, not the whole of it.
 *
 * Two shapes:
 *  - `hit(...)`   fixed-window counter over ALL attempts from a key (per-IP
 *                 flood control). Counts every call.
 *  - failure counter (`tooManyFailures` / `recordFailure` / `clearFailures`)
 *                 counts only WRONG attempts per identifier and is cleared on
 *                 success — so an honest user typing one bad password does not
 *                 march toward a lockout, and the window is short (kept small on
 *                 purpose) to bound the targeted-lockout nuisance.
 */
@Injectable()
export class AuthThrottleService {
  private readonly logger = new Logger(AuthThrottleService.name);

  constructor(private readonly cache: CacheService) {}

  /**
   * Increment a fixed-window counter and throw RATE_LIMITED once it exceeds
   * `limit` within `windowSec`. A null id (no IP resolved) is a no-op — we
   * cannot key a limit we cannot attribute.
   */
  async hit(
    bucket: string,
    id: string | null | undefined,
    limit: number,
    windowSec: number,
  ): Promise<void> {
    if (!id) return;
    const window = Math.max(1, windowSec);
    const slot = Math.floor(Date.now() / 1000 / window);
    const key = `rl:auth:${bucket}:${id}:${slot}`;
    const count = await this.cache.incrWindow(key, window * 2);
    if (count > limit) {
      this.logger.warn(
        `auth throttle: ${bucket} over limit for ${id} (${count}/${limit})`,
      );
      throw new AppException(
        ErrorCode.RATE_LIMITED,
        'Too many attempts. Please wait a minute and try again.',
      );
    }
  }

  private failKey(bucket: string, id: string): string {
    return `rl:authfail:${bucket}:${id.toLowerCase()}`;
  }

  /**
   * Throw if this identifier already has `limit` or more recorded failures in
   * the current window. Checked BEFORE the credential is verified, so a locked
   * bucket costs no argon2 work.
   */
  async tooManyFailures(
    bucket: string,
    id: string | null | undefined,
    limit: number,
  ): Promise<void> {
    if (!id) return;
    const current = Number(
      (await this.cache.get<string>(this.failKey(bucket, id))) ?? 0,
    );
    if (current >= limit) {
      this.logger.warn(
        `auth throttle: ${bucket} failure lock for ${id} (${current}/${limit})`,
      );
      throw new AppException(
        ErrorCode.RATE_LIMITED,
        'Too many failed attempts. Please wait a few minutes and try again.',
      );
    }
  }

  /** Record one failed attempt against an identifier (fixed window). */
  async recordFailure(
    bucket: string,
    id: string | null | undefined,
    windowSec: number,
  ): Promise<void> {
    if (!id) return;
    await this.cache.incrWindow(this.failKey(bucket, id), windowSec);
  }

  /** Clear the failure counter for an identifier after a successful auth. */
  async clearFailures(
    bucket: string,
    id: string | null | undefined,
  ): Promise<void> {
    if (!id) return;
    await this.cache.del(this.failKey(bucket, id));
  }
}
