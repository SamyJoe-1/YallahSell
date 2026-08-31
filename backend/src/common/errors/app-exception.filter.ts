import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { AppException } from './app.exception';
import { ErrorCode } from './error-codes';

/**
 * AppException is the domain's *expected* error type — it always carries a
 * stable code and a user-safe message.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ▲ TWO TRANSPORTS, ONE ENVELOPE
 * ═══════════════════════════════════════════════════════════════════════════
 * On the **GraphQL** surface `toGraphQLError` (in `app.exception.ts`) builds
 * the client envelope, so here we only need to stop Nest from stack-logging a
 * healthy control-flow outcome (an expired access token is a *designed* step of
 * the refresh flow — §6). We claim the error, log it once if it's noteworthy,
 * and rethrow so the GraphQL formatter still runs.
 *
 * On the **REST** surface there is no formatter downstream. Without this filter
 * Nest's default handler answers every `AppException` — including the auth
 * guard's `unauthenticated()` and every `OrderSheetService` validation — with
 * HTTP 500 and an **HTML page containing the full stack trace**. That is three
 * bugs at once: wrong status, §7 stack-trace leak, and a body the frontend
 * cannot read (`{ message }` is absent, so the importer collapses every distinct
 * failure to one generic "That file could not be read."). So for HTTP we build
 * the uniform `{ code, message, traceId }` envelope ourselves, with the right
 * status, exactly as the GraphQL side does.
 *
 * Catch-all (`@Catch()` with no argument) rather than `@Catch(AppException)`:
 * an unexpected throw from a REST controller leaks a stack the same way, so the
 * same guarantee has to cover it — logged with a traceId, returned opaque.
 */

/** Routine control-flow outcomes — never logged. */
const EXPECTED_CODES: ReadonlySet<string> = new Set<string>([
  ErrorCode.TOKEN_EXPIRED,
  ErrorCode.UNAUTHENTICATED,
  ErrorCode.FORBIDDEN,
  ErrorCode.VALIDATION_ERROR,
  ErrorCode.NOT_FOUND,
  ErrorCode.CONFLICT,
  ErrorCode.SESSION_INVALID,
  ErrorCode.INVALID_CREDENTIALS,
  ErrorCode.OTP_INVALID,
  ErrorCode.OTP_EXPIRED,
  ErrorCode.OTP_THROTTLED,
  ErrorCode.EMAIL_NOT_VERIFIED,
  ErrorCode.ACCOUNT_DISABLED,
  ErrorCode.RATE_LIMITED,
]);

/** Stable code → HTTP status. Mirrors the GraphQL envelope's intent. */
const STATUS_BY_CODE: Readonly<Record<string, number>> = {
  [ErrorCode.VALIDATION_ERROR]: HttpStatus.UNPROCESSABLE_ENTITY,
  [ErrorCode.UNAUTHENTICATED]: HttpStatus.UNAUTHORIZED,
  [ErrorCode.TOKEN_EXPIRED]: HttpStatus.UNAUTHORIZED,
  [ErrorCode.SESSION_INVALID]: HttpStatus.UNAUTHORIZED,
  [ErrorCode.INVALID_CREDENTIALS]: HttpStatus.UNAUTHORIZED,
  [ErrorCode.FORBIDDEN]: HttpStatus.FORBIDDEN,
  [ErrorCode.ACCOUNT_DISABLED]: HttpStatus.FORBIDDEN,
  [ErrorCode.EMAIL_NOT_VERIFIED]: HttpStatus.FORBIDDEN,
  [ErrorCode.NOT_FOUND]: HttpStatus.NOT_FOUND,
  [ErrorCode.CONFLICT]: HttpStatus.CONFLICT,
  [ErrorCode.OTP_INVALID]: HttpStatus.BAD_REQUEST,
  [ErrorCode.OTP_EXPIRED]: HttpStatus.BAD_REQUEST,
  [ErrorCode.OTP_THROTTLED]: HttpStatus.TOO_MANY_REQUESTS,
  [ErrorCode.RATE_LIMITED]: HttpStatus.TOO_MANY_REQUESTS,
  [ErrorCode.INTERNAL]: HttpStatus.INTERNAL_SERVER_ERROR,
};

interface ErrorEnvelope {
  code: string;
  message: string;
  traceId: string;
}

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('AppException');

  catch(exception: unknown, host: ArgumentsHost): void {
    // GraphQL keeps its existing path: the formatter downstream owns the
    // envelope, so claim-log-and-rethrow is all that's needed here.
    if (host.getType<'graphql'>() === 'graphql') {
      if (
        exception instanceof AppException &&
        !EXPECTED_CODES.has(exception.code)
      ) {
        this.logger.warn(`${exception.code}: ${exception.message}`);
      }
      throw exception as Error;
    }

    if (host.getType() !== 'http') throw exception as Error;

    const res = host.switchToHttp().getResponse<Response>();
    const traceId = randomUUID();
    const envelope = this.toEnvelope(exception, traceId);
    const status = this.statusFor(exception);

    // Streaming responses (SSE, workbook downloads) may already be on the wire
    // when a late error fires — a second set of headers would throw. Cut the
    // connection instead; the client sees a truncated body and fails the job.
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status).json(envelope);
  }

  private statusFor(exception: unknown): number {
    if (exception instanceof AppException) {
      return STATUS_BY_CODE[exception.code] ?? HttpStatus.INTERNAL_SERVER_ERROR;
    }
    if (exception instanceof HttpException) return exception.getStatus();
    return HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private toEnvelope(exception: unknown, traceId: string): ErrorEnvelope {
    if (exception instanceof AppException) {
      if (!EXPECTED_CODES.has(exception.code)) {
        this.logger.warn(`${exception.code}: ${exception.message}`);
      }
      return { code: exception.code, message: exception.message, traceId };
    }

    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : ((body as { message?: string | string[] }).message ??
            exception.message);
      return {
        code: this.codeForStatus(exception.getStatus()),
        message: Array.isArray(message) ? message.join(', ') : message,
        traceId,
      };
    }

    // Anything else is unexpected: log it with the traceId so a developer can
    // find it, return an opaque envelope so the client learns nothing internal.
    this.logger.error(
      `[${traceId}] Unhandled REST error: ${
        exception instanceof Error ? exception.stack : String(exception)
      }`,
    );
    return {
      code: ErrorCode.INTERNAL,
      message: 'Something went wrong. Please try again.',
      traceId,
    };
  }

  private codeForStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return ErrorCode.VALIDATION_ERROR;
      case HttpStatus.UNAUTHORIZED:
        return ErrorCode.UNAUTHENTICATED;
      case HttpStatus.FORBIDDEN:
        return ErrorCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ErrorCode.NOT_FOUND;
      case HttpStatus.CONFLICT:
        return ErrorCode.CONFLICT;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ErrorCode.RATE_LIMITED;
      default:
        return ErrorCode.INTERNAL;
    }
  }
}
