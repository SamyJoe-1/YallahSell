import { Scalar, CustomScalar } from '@nestjs/graphql';
import { Kind, ValueNode } from 'graphql';
import { logContext } from '../../logging/log-context';
import { naiveWallClockToInstant } from '../datetime/zoned-time';

/**
 * Root-level fix for a recurring class of bug (see OrdersMapper.toPage,
 * StockMovementRowModel.at, InvoicesService.merchantInvoices): every
 * `CacheService.getOrLoad` value round-trips through `JSON.stringify`/`parse`
 * on a cache HIT, which turns a `Date` object into a plain ISO string. Nest's
 * built-in `DateTime` scalar (`@nestjs/graphql/dist/scalars/iso-date.scalar`)
 * serializes with `value instanceof Date ? value.toISOString() : null` — so
 * ANY cached `Date` field silently becomes `null` on every cache hit and
 * crashes a non-nullable field. That has now been hand-patched three times in
 * three different modules; this scalar closes the whole bug class at its
 * true source instead of a fourth call-site patch.
 *
 * Registering a provider named 'DateTime' overrides Nest's built-in scalar of
 * the same name — `@Field(() => Date)` resolves to whichever 'DateTime'
 * scalar is registered, built-in or this one.
 *
 * INPUT TIMEZONES — the second job of this scalar.
 * A date picker yields a NAIVE wall clock ("2026-09-25 15:00", no offset).
 * `new Date()` reads that in the SERVER's zone, so the stored instant depended
 * on where Node ran (Cairo box: right by luck; UTC box: 3h ahead, and "a call
 * cannot be logged in the future"). The browser now sends its zone as
 * `x-cs-tz`; a naive string is read in THAT zone. Anything else — an ISO string
 * with `Z`/offset, a date-only value, an epoch number, a request with no or an
 * invalid header — takes the exact previous path, and any failure in the
 * conversion falls back to it too.
 */
function parseInput(value: string | number): Date {
  if (typeof value === 'string') {
    try {
      const tz = logContext.get()?.tz;
      if (tz) {
        const zoned = naiveWallClockToInstant(value, tz);
        if (zoned && !isNaN(zoned.getTime())) return zoned;
      }
    } catch {
      // fall through to the legacy parse
    }
  }
  return new Date(value);
}

@Scalar('DateTime', () => Date)
export class DateTimeScalar implements CustomScalar<string, Date | null> {
  description = 'A date-time string at UTC, compliant with ISO-8601.';

  parseValue(value: unknown): Date {
    return parseInput(value as string | number);
  }

  serialize(value: unknown): string | null {
    if (value instanceof Date) {
      return isNaN(value.getTime()) ? null : value.toISOString();
    }
    // The tolerant branch: a value that survived a JSON round-trip (Redis
    // cache hit) as a string or epoch number, rather than a genuine Date.
    if (typeof value === 'string' || typeof value === 'number') {
      const d = new Date(value);
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
    return null;
  }

  parseLiteral(ast: ValueNode): Date | null {
    if (ast.kind === Kind.STRING) return parseInput(ast.value);
    if (ast.kind === Kind.INT || ast.kind === Kind.FLOAT) {
      return new Date(Number(ast.value));
    }
    return null;
  }
}
