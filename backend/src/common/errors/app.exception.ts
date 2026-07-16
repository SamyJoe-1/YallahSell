import { GraphQLError } from 'graphql';
import { randomUUID } from 'node:crypto';
import { ErrorCode } from './error-codes';

/**
 * The single error type the domain throws. It carries a stable code and a
 * user-safe message. Converted to the uniform envelope at the GraphQL boundary.
 */
export class AppException extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppException';
    this.code = code;
    this.details = details;
  }

  static validation(message: string, details?: Record<string, unknown>) {
    return new AppException(ErrorCode.VALIDATION_ERROR, message, details);
  }
  static unauthenticated(message = 'Authentication required') {
    return new AppException(ErrorCode.UNAUTHENTICATED, message);
  }
  static forbidden(message = 'You do not have access to this resource') {
    return new AppException(ErrorCode.FORBIDDEN, message);
  }
  static notFound(message = 'Resource not found') {
    return new AppException(ErrorCode.NOT_FOUND, message);
  }
  static conflict(message: string, details?: Record<string, unknown>) {
    return new AppException(ErrorCode.CONFLICT, message, details);
  }
}

/** Maps AppException / unknown errors to the uniform GraphQL error envelope. */
export function toGraphQLError(error: unknown): GraphQLError {
  const traceId = randomUUID();

  if (error instanceof AppException) {
    return new GraphQLError(error.message, {
      extensions: { code: error.code, traceId, details: error.details },
    });
  }

  if (error instanceof GraphQLError) {
    // Validation / parse errors from the GraphQL layer — safe to surface.
    const code =
      (error.extensions?.code as string) ?? ErrorCode.VALIDATION_ERROR;
    return new GraphQLError(error.message, {
      nodes: error.nodes,
      source: error.source,
      positions: error.positions,
      path: error.path,
      extensions: { ...error.extensions, code, traceId },
    });
  }

  // Anything else is unexpected: log with traceId, return an opaque envelope.
  // eslint-disable-next-line no-console
  console.error(`[${traceId}] Unhandled error:`, error);
  return new GraphQLError('Something went wrong. Please try again.', {
    extensions: { code: ErrorCode.INTERNAL, traceId },
  });
}
