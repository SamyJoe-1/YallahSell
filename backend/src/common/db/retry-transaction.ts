import { Logger } from '@nestjs/common';
import { AppException } from '../errors/app.exception';

/**
 * Bounded retry for transactions that lost a LOCK RACE — and for nothing else.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS EXISTS
 * ═════════════════════════════════════════════════════════════════════════════
 * The stock path takes row locks on the order and on every SKU it touches. At
 * 2k orders/day on one MySQL box that is fine almost always — but "almost
 * always" is not the standard for inventory. Two transactions that grab the
 * same rows in an interleaving InnoDB cannot resolve are killed by the server
 * with 1213 (deadlock) or timed out with 1205 (lock wait). Both are TRANSIENT:
 * the loser rolled back completely, nothing was written, and running it again a
 * few milliseconds later almost always succeeds.
 *
 * Without a retry those surface to an operator as "something went wrong" on a
 * button that would have worked if pressed again — which is exactly the failure
 * that erodes trust in a stock system.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHAT MUST NEVER BE RETRIED
 * ═════════════════════════════════════════════════════════════════════════════
 * A BUSINESS REJECTION. "Out of stock", "this order changed while you were
 * working on it", "already applied" — every `AppException` — is a decision, not
 * a collision. Retrying one runs the identical rejection two more times, holds
 * locks while doing it, and delays the same error the operator was always going
 * to see. `AppException` is therefore rethrown on sight, before any classifier
 * runs, so a future error code cannot accidentally opt itself in.
 *
 * The same goes for a duplicate key (P2002): the guard tables are DESIGNED to
 * collide, and a collision is the correct answer, not a fault.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * SAFETY REQUIREMENT ON THE CALLER
 * ═════════════════════════════════════════════════════════════════════════════
 * `fn` must open the transaction ITSELF and must be safe to run from the top.
 * Wrapping an already-open `tx` would be worse than useless — the transaction
 * is dead once the server killed it, and the second attempt would write into a
 * rolled-back handle. Every call site here passes `() => db.$transaction(...)`.
 */

const logger = new Logger('RetryTransaction');

/** Attempts INCLUDING the first. Three is two retries. */
const MAX_ATTEMPTS = 3;
/** First backoff, doubled each attempt, plus jitter. Lock races clear in ms. */
const BASE_DELAY_MS = 25;

/**
 * Is this the database saying "you two collided, try again"?
 *
 * Matched on BOTH the Prisma envelope and the raw driver text, because the
 * catalog client runs through the MariaDB driver adapter and a deadlock can
 * surface either as Prisma's own P2034 or as the raw server error passed
 * through from `$executeRaw`. Matching only one of those is how a retry that
 * looks implemented turns out never to fire.
 */
function isTransientLockError(e: unknown): boolean {
  const code = (e as { code?: unknown })?.code;
  // P2034 — Prisma's "transaction failed due to a write conflict or a deadlock".
  if (code === 'P2034') return true;
  // Raw MySQL/MariaDB: 1213 deadlock, 1205 lock wait timeout.
  if (code === 1213 || code === 1205) return true;
  if (code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT') {
    return true;
  }
  const message = e instanceof Error ? e.message : String(e ?? '');
  return (
    /deadlock found/i.test(message) ||
    /lock wait timeout exceeded/i.test(message) ||
    /write conflict|deadlock/i.test(message)
  );
}

/** Full jitter — two collided transactions must not retry in lockstep. */
function backoffMs(attempt: number): number {
  const ceiling = BASE_DELAY_MS * 2 ** (attempt - 1);
  return Math.floor(Math.random() * ceiling) + 1;
}

export async function withDeadlockRetry<T>(
  fn: () => Promise<T>,
  label: string,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (e) {
      // A decision, not a collision. Straight back out — see the header.
      if (e instanceof AppException) throw e;
      if (!isTransientLockError(e)) throw e;

      lastError = e;
      if (attempt === MAX_ATTEMPTS) break;

      const wait = backoffMs(attempt);
      logger.warn(
        `${label}: lock conflict on attempt ${attempt}/${MAX_ATTEMPTS} — ` +
          `retrying in ${wait}ms (${(e as Error).message})`,
      );
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  // Out of attempts. This is a real contention problem, not a blip, and it must
  // be loud — but the operator still gets a sentence they can act on rather
  // than a driver string.
  logger.error(
    `${label}: gave up after ${MAX_ATTEMPTS} lock conflicts — ` +
      `${(lastError as Error)?.message}`,
  );
  throw AppException.conflict(
    'The system was busy with another change to the same records. Please try again.',
  );
}
