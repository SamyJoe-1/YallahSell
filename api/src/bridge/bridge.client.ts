import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, type AppConfig } from '../config';
import { ApiError, Errors } from '../security/errors';

const TIMEOUT_MS = 8_000;
const BREAKER_FAILS = 5;
const BREAKER_OPEN_MS = 10_000;

/**
 * The ONLY way this gateway reaches data: POSTs to the backend's private
 * `/internal/api-access/*` bridge, authenticated by a shared secret.
 *
 * Resilience: hard timeout; a tiny circuit breaker (5 consecutive failures ⇒
 * fail fast for 10 s) so a sick backend is not hammered by retries and callers
 * get an immediate 503 instead of a pile-up. Backend 4xx pass through with their
 * semantics (404/409/400); anything else becomes a generic 503 — internals never
 * reach the client.
 */
@Injectable()
export class BridgeClient {
  private readonly log = new Logger(BridgeClient.name);
  private fails = 0;
  private openUntil = 0;

  constructor(@Inject(CONFIG) private readonly cfg: AppConfig) {}

  async post<T>(path: string, body: unknown): Promise<T> {
    if (Date.now() < this.openUntil) throw Errors.unavailable();
    let res: Response;
    try {
      res = await fetch(`${this.cfg.backendUrl}/internal/api-access/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': this.cfg.internalSecret,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'error',
      });
    } catch (e) {
      this.trip(`bridge ${path} failed: ${(e as Error).name}`);
      throw Errors.unavailable();
    }

    if (res.status >= 500 || res.status === 401 || res.status === 403) {
      this.trip(`bridge ${path} -> ${res.status}`);
      throw Errors.unavailable();
    }
    this.fails = 0;

    if (res.status === 404) throw new ApiError(404, 'NOT_FOUND', 'Not found.');
    if (res.status === 409) {
      const j = (await res.json().catch(() => ({}))) as { message?: string; details?: unknown };
      throw new ApiError(409, 'CONFLICT', j.message ?? 'Conflict.');
    }
    if (res.status >= 400) throw Errors.badRequest('Invalid request.');
    return (await res.json()) as T;
  }

  private trip(why: string): void {
    this.fails += 1;
    this.log.warn(why);
    if (this.fails >= BREAKER_FAILS) {
      this.openUntil = Date.now() + BREAKER_OPEN_MS;
      this.fails = 0;
      this.log.error(`circuit open for ${BREAKER_OPEN_MS / 1000}s`);
    }
  }
}
