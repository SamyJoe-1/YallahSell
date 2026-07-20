import { Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { AppException } from './app.exception';
import { ErrorCode } from './error-codes';

/**
 * AppException is the domain's *expected* error type — it always carries a
 * stable code and a user-safe message, and it is turned into the uniform
 * envelope by `formatGraphqlError` at the GraphQL boundary.
 *
 * Without this filter Nest's built-in ExceptionsHandler treats every
 * AppException as an unhandled crash and prints a full stack trace at ERROR
 * level. That is actively harmful: an expired access token is a normal,
 * designed step of the refresh flow (§6 — short-lived access tokens), so the
 * logs fill with red stacks for healthy traffic and real faults stop standing
 * out. Log noise that trains you to ignore logs is a production liability.
 *
 * This filter claims AppException so Nest stops logging it, then rethrows so
 * the GraphQL formatter still produces the client envelope. Codes that signal
 * a genuine problem worth noticing are logged once, at warn, without a stack.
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

@Catch(AppException)
export class AppExceptionFilter implements ExceptionFilter<AppException> {
  private readonly logger = new Logger('AppException');

  catch(exception: AppException): never {
    if (!EXPECTED_CODES.has(exception.code)) {
      this.logger.warn(`${exception.code}: ${exception.message}`);
    }
    // Rethrow: the GraphQL error formatter owns the client-facing envelope.
    throw exception;
  }
}
