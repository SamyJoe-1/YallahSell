import { randomUUID } from 'node:crypto';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AbuseService } from './abuse.service';
import { ApiError } from './errors';
import { reqIp } from './edge.middleware';

/**
 * One error envelope for everything: { code, message, traceId }.
 *
 * Stack traces, exception text and library messages NEVER reach the client; the
 * full detail goes to the server log under the same traceId. Validation errors
 * (class-validator) are the one place we echo text, and those are our own fixed
 * constraint messages, not user input.
 *
 * An unauthenticated 404 (a scanner probing paths) is struck against the IP.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly log = new Logger('http');
  constructor(private readonly abuse: AbuseService) {}

  async catch(err: unknown, host: ArgumentsHost): Promise<void> {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    const traceId = randomUUID();

    let status = 500;
    let code = 'INTERNAL';
    let message = 'Something went wrong. Please try again later.';

    if (err instanceof ApiError) {
      status = err.getStatus();
      code = err.code;
      message = (err.getResponse() as { message: string }).message;
    } else if (err instanceof HttpException) {
      status = err.getStatus();
      const body = err.getResponse() as { message?: string | string[] };
      if (status === 400) {
        code = 'VALIDATION_ERROR';
        message = Array.isArray(body.message) ? body.message.slice(0, 5).join('; ') : (body.message ?? 'Invalid request.');
      } else if (status === 404) {
        code = 'NOT_FOUND';
        message = 'Not found.';
        if (!req.apiKey) await this.abuse.fail(reqIp(req)).catch(() => undefined);
      } else {
        code = `HTTP_${status}`;
        message = 'Request could not be processed.';
      }
    } else {
      this.log.error(`[${traceId}] ${req.method} ${req.path}: ${(err as Error)?.stack ?? err}`);
    }

    res.status(status).json({ code, message, traceId });
  }
}
