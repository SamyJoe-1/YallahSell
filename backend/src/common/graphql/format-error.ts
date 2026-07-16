import { HttpException } from '@nestjs/common';
import type { GraphQLFormattedError } from 'graphql';
import { randomUUID } from 'node:crypto';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import { runtimeFlags } from '../runtime-flags';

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
  const traceId = randomUUID();
  const original = (error as { originalError?: unknown })?.originalError;
  const debug = debugDetail(formatted, error, original);

  if (original instanceof AppException) {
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
    return withDebug(
      {
        message: messages[0],
        extensions: { code: ErrorCode.VALIDATION_ERROR, traceId, details: { messages } },
      },
      debug,
    );
  }

  // GraphQL's own validation/parse errors are safe to surface (no internals).
  const code = formatted.extensions?.code as string | undefined;
  if (code && GQL_SAFE_CODES.has(code)) {
    return withDebug(
      {
        message: formatted.message,
        extensions: { code: ErrorCode.VALIDATION_ERROR, traceId },
      },
      debug,
    );
  }

  // eslint-disable-next-line no-console
  console.error(`[${traceId}] Unhandled GraphQL error:`, error);
  return withDebug(
    {
      message: 'Something went wrong. Please try again.',
      extensions: { code: ErrorCode.INTERNAL, traceId },
    },
    debug,
  );
}
