import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { from, switchMap, type Observable } from 'rxjs';
import { ApiError, Errors } from './errors';

/** 15 orders × 50 lines is far below this; anything bigger is not a legitimate batch. */
export const MAX_BODY_BYTES = 256 * 1024;

/**
 * Reads the JSON body of the few POST endpoints — and ONLY here.
 *
 * The app boots with `bodyParser: false` on purpose: a body must never be read
 * for an unauthenticated caller. Guards run before interceptors, so by the time
 * this executes the key is valid, enabled, permitted for the endpoint and within
 * its quota. The read is capped by `Content-Length` up front and again while
 * streaming (a client can lie about the header), and the server's request
 * timeout bounds a slow sender.
 */
@Injectable()
export class JsonBodyInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request>();
    return from(readJson(req)).pipe(
      switchMap((body) => {
        req.body = body;
        return next.handle();
      }),
    );
  }
}

export async function readJson(req: Request): Promise<unknown> {
  if (!/^application\/json(\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the body as application/json.');
  }
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > MAX_BODY_BYTES) throw tooLarge();

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_BODY_BYTES) throw tooLarge();
    chunks.push(buf);
  }
  if (size === 0) throw Errors.badRequest('Body is empty.');
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw Errors.badRequest('Body is not valid JSON.');
  }
}

const tooLarge = (): ApiError => new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
