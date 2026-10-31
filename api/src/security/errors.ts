import { HttpException } from '@nestjs/common';

/**
 * One error type for everything the gateway says on purpose. Messages are fixed
 * strings: nothing here ever echoes input, a limit, a counter, a hash, or which
 * of several checks failed.
 */
export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
  ) {
    super({ code, message }, status);
  }
}

export const Errors = {
  unauthorized: () => new ApiError(401, 'UNAUTHORIZED', 'Invalid or missing API key.'),
  disabled: () => new ApiError(403, 'KEY_DISABLED', 'This API key is disabled.'),
  forbidden: () => new ApiError(403, 'FORBIDDEN', 'This API key cannot access this endpoint.'),
  // Deliberately uniform for per-IP bans, floods, quota and auto-blocks: the
  // caller learns nothing about which one it was, or that any limit exists.
  tryLater: () => new ApiError(429, 'TRY_AGAIN_LATER', 'Too many requests. Please try again later.'),
  unavailable: () =>
    new ApiError(503, 'UNAVAILABLE', 'Service temporarily unavailable. Please try again later.'),
  notFound: () => new ApiError(404, 'NOT_FOUND', 'Not found.'),
  method: () => new ApiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.'),
  uriTooLong: () => new ApiError(414, 'URI_TOO_LONG', 'Request URI too long.'),
  badRequest: (message: string) => new ApiError(400, 'VALIDATION_ERROR', message),
};
