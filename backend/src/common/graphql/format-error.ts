import { HttpException } from '@nestjs/common';
import type { GraphQLFormattedError } from 'graphql';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { runtimeFlags } from '../runtime-flags';
import { appLog } from '../../logging/app-log';
import { logContext } from '../../logging/log-context';
import { resolveSection } from '../../logging/log-sections';

/**
 * Error codes that are normal control flow, not faults: an expired access
 * token is a designed step of the refresh cycle, a failed login is a user
 * typing their password wrong. Writing them to the error log would bury real
 * incidents under healthy traffic — the same reasoning as the EXPECTED_CODES
 * list in errors/app-exception.filter.ts, which is why that list is reused
 * conceptually here but scoped to what belongs ON DISK.
 *
 * They are still counted as failures in the stat counters (the client did not
 * get what it asked for), so the rate cards stay honest.
 */
const NOT_WORTH_A_LOG_LINE: ReadonlySet<string> = new Set<string>([
  ErrorCode.TOKEN_EXPIRED,
  ErrorCode.UNAUTHENTICATED,
  // A caller hitting something they lack permission for is access control
  // WORKING, not an incident. It was the single biggest source of warn-level
  // noise on the auth section (every pre-login `Me`/`SectionBadges` probe), so
  // it is filtered from disk here — it still counts toward the failure-rate
  // cards, which want an honest denominator.
  ErrorCode.FORBIDDEN,
  ErrorCode.INVALID_CREDENTIALS,
  ErrorCode.OTP_INVALID,
  ErrorCode.OTP_EXPIRED,
  ErrorCode.EMAIL_NOT_VERIFIED,
  ErrorCode.SESSION_INVALID,
  ErrorCode.NOT_FOUND,
]);

/**
 * Persist the fault to the classified pipeline. `level` reflects blame:
 * INTERNAL is ours (error); a rejected input or a forbidden action is the
 * caller's and only ever a warn — otherwise every bot probing the API turns
 * the error log red and operators stop reading it.
 */
function persist(
  code: string,
  message: string,
  traceId: string,
  error: unknown,
): void {
  if (NOT_WORTH_A_LOG_LINE.has(code)) return;
  const ctx = logContext.get();
  const isOurFault = code === ErrorCode.INTERNAL;
  const cause = (error as { originalError?: unknown })?.originalError ?? error;
  appLog.write({
    t: new Date().toISOString(),
    level: isOurFault ? 'error' : 'warn',
    section: resolveSection({
      section: ctx?.section,
      op: ctx?.op,
      route: ctx?.route,
    }),
    code,
    // The DEVELOPER message goes to the file — including the real one behind
    // an opaque INTERNAL envelope. That asymmetry is the whole point: the user
    // sees "something went wrong", the operator sees what actually broke (§7).
    message: cause instanceof Error ? cause.message : message,
    traceId,
    op: ctx?.op,
    route: ctx?.route,
    userId: ctx?.userId,
    origin: 'server',
    context: { clientMessage: message },
    stack:
      isOurFault && cause instanceof Error
        ? cause.stack?.split('\n').map((l) => l.trim())
        : undefined,
  });
}

/**
 * Debug Mode (super-admin flag): full developer detail attached to the error
 * envelope. Only ever added when the flag is ON — the default production
 * envelope stays opaque (CLAUDE.md §6, §7).
 */
function debugDetail(
  formatted: GraphQLFormattedError,
  error: unknown,
  original: unknown,
): Record<string, unknown> | undefined {
  if (!runtimeFlags.debugMode) return undefined;
  const source = (original ?? error) as Error | undefined;
  return {
    originalMessage: source?.message ?? formatted.message,
    exception: source?.constructor?.name,
    stack: source?.stack?.split('\n').map((l) => l.trim()),
    path: formatted.path,
  };
}

function withDebug(
  result: GraphQLFormattedError,
  debug: Record<string, unknown> | undefined,
): GraphQLFormattedError {
  if (!debug) return result;
  return {
    ...result,
    extensions: { ...result.extensions, debug },
  };
}

const GQL_SAFE_CODES = new Set([
  'GRAPHQL_VALIDATION_FAILED',
  'GRAPHQL_PARSE_FAILED',
  'BAD_USER_INPUT',
]);

/**
 * Every error leaves the API as { message, extensions:{ code, traceId } }.
 * Internal errors are logged with their traceId and returned opaquely — no
 * stack traces or internals reach the client. (CLAUDE.md §6, §7)
 */
export function formatGraphqlError(
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError {
  // One id per REQUEST, minted on the way in (logging/log-context.ts) — the
  // reference shown to the user is the same string that stamps every log line
  // and perf record for that request, so it is actually searchable.
  const traceId = logContext.traceId();
  const original = (error as { originalError?: unknown })?.originalError;
  const debug = debugDetail(formatted, error, original);

  if (original instanceof AppException) {
    persist(original.code, original.message, traceId, error);
    return withDebug(
      {
        message: original.message,
        extensions: { code: original.code, traceId, details: original.details },
      },
      debug,
    );
  }

  // Nest ValidationPipe failures (class-validator) -> friendly validation error.
  if (original instanceof HttpException) {
    const res = original.getResponse() as { message?: string | string[] };
    const messages = Array.isArray(res?.message)
      ? res.message
      : [res?.message ?? original.message];
    persist(ErrorCode.VALIDATION_ERROR, messages[0], traceId, error);
    return withDebug(
      {
        message: messages[0],
        extensions: {
          code: ErrorCode.VALIDATION_ERROR,
          traceId,
          details: { messages },
        },
      },
      debug,
    );
  }

  // GraphQL's own parse/validation/coercion errors (`GRAPHQL_VALIDATION_FAILED`,
  // `BAD_USER_INPUT`, …). These carry NO stack or secret, but their message is
  // graphql-js internals — "Field \"badge\" is not defined by type
  // \"ProductContentInput\"", or a dump of the whole variables object. That is a
  // developer signal, never something a user can act on, so it goes to the LOG
  // in full and the client gets the same opaque envelope as any other fault.
  // (CLAUDE.md §7: friendly to the user, detailed for the developer — and the
  // developer detail is log-only.) Deliberate, authored validation messages
  // reach the user through the `AppException`/`HttpException` branches above;
  // this branch is exclusively framework noise.
  const code = formatted.extensions?.code as string | undefined;
  if (code && GQL_SAFE_CODES.has(code)) {
    // `error` (the graphql-js error) carries the real message; `persist` writes
    // `cause.message` to the log line, so the full "Field \"badge\" is not
    // defined by type …" text lands on disk with the traceId even though the
    // client only ever sees the opaque envelope.
    persist(
      ErrorCode.INTERNAL,
      'Something went wrong. Please try again.',
      traceId,
      error,
    );
    console.error(`[${traceId}] GraphQL validation error:`, formatted.message);
    return withDebug(
      {
        message: 'Something went wrong. Please try again.',
        extensions: { code: ErrorCode.INTERNAL, traceId },
      },
      debug,
    );
  }

  // Apollo's own HTTP-level rejections (CSRF preflight guard, malformed body,
  // unsupported method) carry `BAD_REQUEST`. They are the CALLER's fault — a
  // bot, scanner or health check hitting /graphql without a JSON content-type —
  // so they are a client-blame warn, never an INTERNAL error that turns the log
  // red. The first-party frontend always sends JSON and cannot trigger this.
  if (code === 'BAD_REQUEST') {
    persist(ErrorCode.VALIDATION_ERROR, formatted.message, traceId, error);
    return withDebug(
      {
        message: 'Invalid request.',
        extensions: { code: ErrorCode.VALIDATION_ERROR, traceId },
      },
      debug,
    );
  }

  persist(
    ErrorCode.INTERNAL,
    'Something went wrong. Please try again.',
    traceId,
    error,
  );
  console.error(`[${traceId}] Unhandled GraphQL error:`, error);
  return withDebug(
    {
      message: 'Something went wrong. Please try again.',
      extensions: { code: ErrorCode.INTERNAL, traceId },
    },
    debug,
  );
}
