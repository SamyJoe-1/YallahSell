import { NestFactory } from '@nestjs/core';
import { WebhookShield } from './integrations/webhook.shield';
import express from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PartnerApiModule } from './partner-api/partner-api.module';
import path from 'node:path';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { runtimeFlags } from './common/runtime-flags';
import { AppExceptionFilter } from './common/errors/app-exception.filter';
import { perfContext, perfLog } from './perf/perf-log';
import { appLog } from './logging/app-log';
import { logContext } from './logging/log-context';
import { isValidTimeZone } from './common/datetime/zoned-time';
import { logStats } from './logging/log-stats';

/**
 * Last line of defence. An unhandled rejection or uncaught exception is, by
 * definition, a fault nobody wrote a handler for — the single most valuable
 * thing to have on disk and the one most likely to vanish into a terminal
 * nobody was watching. Logged to `infra` and flushed synchronously enough to
 * survive the exit.
 *
 * We do NOT swallow uncaught exceptions: the process state is unknown after
 * one, and pretending otherwise is how a service ends up serving corrupt data
 * for hours. It is recorded, then allowed to terminate so the supervisor
 * restarts it clean.
 */
function installProcessGuards(): void {
  process.on('unhandledRejection', (reason) => {
    appLog.write({
      t: new Date().toISOString(),
      level: 'error',
      section: 'infra',
      code: 'UNHANDLED_REJECTION',
      message: reason instanceof Error ? reason.message : String(reason),
      origin: 'server',
      stack:
        reason instanceof Error
          ? reason.stack?.split('\n').map((l) => l.trim())
          : undefined,
    });
    void appLog.flushNow();
  });

  process.on('uncaughtException', (err) => {
    appLog.write({
      t: new Date().toISOString(),
      level: 'error',
      section: 'infra',
      code: 'UNCAUGHT_EXCEPTION',
      message: err.message,
      origin: 'server',
      stack: err.stack?.split('\n').map((l) => l.trim()),
    });
    void appLog.flushNow();
    Logger.error(`Uncaught exception — exiting: ${err.message}`, 'Bootstrap');
    setTimeout(() => process.exit(1), 200).unref();
  });
}

// BigInt is used for DB ids; make it JSON-safe as a last resort (resolvers map
// ids to strings, this only guards accidental serialization).
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  installProcessGuards();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // TRUST EXACTLY ONE PROXY HOP (the host nginx in front of us — see
  // docker-compose.yml header). Without this, Express leaves `req.ip` as the
  // socket address and any client-supplied `X-Forwarded-For` is taken at face
  // value: an attacker could spoof the header to dodge the per-IP auth/landing
  // rate limits and poison every audit log and security notification that
  // records an IP. With `trust proxy = 1`, Express derives `req.ip` from the
  // LAST XFF entry (the one nginx appended), which the client cannot forge, and
  // ignores any extra hops the client tried to prepend.
  app.set('trust proxy', 1);

  // Baseline security headers on every response (API + SSE + downloads).
  // HSTS tells browsers to refuse plain http to this host for a year; it is
  // ignored over http, so it is harmless on local development.
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  /*
    THE JSON BODY LIMIT — the media upload's real ceiling.

    Express defaults to 100kb. `uploadMedia` accepts 8MB of DECODED file, which
    arrives as base64 (+33%) inside a JSON envelope — so every image over ~70kb
    was rejected by body-parser BEFORE any resolver ran, with a plain HTTP 413
    that carries no `errors` array. The client saw a JSON body with no `data`
    and could only say "the upload did not complete", which is why the failure
    looked like a mystery rather than a size limit.

    12mb = 8MB × 1.33 base64 + envelope, i.e. exactly what the resolver's own
    cap allows through and not one request larger. The resolver still rejects
    on the encoded length first (see media.resolver.ts), so this raises the
    ceiling for uploads without turning every other mutation into an
    unbounded-payload DoS surface.
  */
  /*
    WEBHOOK INGRESS GETS THE RAW BYTES, and must be mounted BEFORE the JSON
    parser below — Express runs middleware in registration order, and whichever
    body parser reads the stream first wins.

    Shopify signs the EXACT bytes it sent (`X-Shopify-Hmac-Sha256` over the raw
    body). `JSON.parse` followed by `JSON.stringify` does not round-trip them:
    key order, unicode escaping and number formatting all shift, and the
    recomputed signature never matches. Verifying a re-serialized body is the
    classic way to end up with HMAC code that "works" only because it is being
    compared against itself.

    Scoped to `/webhook` rather than enabling Nest's global `rawBody`, which
    buffers a second copy of EVERY request body — including 12mb media uploads —
    to serve one route. 1mb is generous for an order payload and bounds the
    unauthenticated surface: this endpoint is, by design, reachable by anyone
    holding a URL.
  */
  // The shield runs FIRST: dead/unknown tokens, banned and flooding IPs never get a body read.
  app.use('/webhook', app.get(WebhookShield).middleware);
  app.use('/webhook', express.raw({ type: '*/*', limit: '1mb' }));

  /*
    THE ORDER-IMPORT UPLOAD, for the same reason and with the same caveat: it
    must be mounted BEFORE the JSON parser, because whichever body parser reads
    the stream first wins.

    One file, no other form fields — so multipart would buy nothing and cost a
    `multer` dependency plus a temp-file lifecycle to get wrong. The browser
    PUTs the workbook's bytes and names it in `?name=`.

    25mb: a 50,000-row .xlsx (the importer's own hard row cap) is comfortably
    under 10MB even with formatting, so this is headroom, not an invitation.
    Scoped to the one path, and behind HttpAuthGuard + the `orders.import`
    permission — unlike /webhook, nothing here is reachable unauthenticated.
  */
  app.use(
    '/orders/import/parse',
    express.raw({ type: '*/*', limit: '25mb' }),
  );
  // Products ▸ Bulk actions: same raw-body upload, same limit and guards.
  app.use(
    '/products/bulk/parse',
    express.raw({ type: '*/*', limit: '25mb' }),
  );

  // Blog analytics beacon: navigator.sendBeacon posts text/plain. 4kb is ten
  // events with room to spare; anything larger is not ours and is refused by
  // the parser before any handler runs. Mounted before the JSON parser.
  app.use('/blog-api/e', express.text({ type: '*/*', limit: '4kb' }));

  app.useBodyParser('json', { limit: '12mb' });
  app.useBodyParser('urlencoded', { limit: '12mb', extended: true });

  // Serve uploaded media. `storage/uploads` only — NOT `storage`, which also
  // holds export jobs that are generated per-user and must not be reachable by
  // guessing a filename.
  //
  // `index: false` and `dotfiles: 'deny'` because this directory contains
  // user-supplied files: directory listing would enumerate every upload, and a
  // dotfile served from here would be one someone managed to name that way.
  // The one-year immutable cache is safe because every stored name is a fresh
  // UUID — a file at a given URL can never change.
  app.use(
    '/uploads',
    express.static(path.join(process.cwd(), 'storage', 'uploads'), {
      index: false,
      dotfiles: 'deny',
      maxAge: '365d',
      immutable: true,
      setHeaders: (res) => {
        // Defence in depth beside the upload-time SVG check: even if something
        // executable lands here, the browser must not run it in our origin.
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
      },
    }),
  );
  const config = app.get(ConfigService);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Claims expected domain errors so Nest stops stack-logging them at ERROR;
  // the GraphQL formatter still owns the client envelope.
  app.useGlobalFilters(new AppExceptionFilter());

  // Explicit allow-list (never a wildcard — `credentials: true` and `origin: *`
  // are mutually exclusive, and this API carries auth cookies).
  app.enableCors({
    origin: config.get<string[]>('frontendOrigins') ?? [
      'http://localhost:3000',
      'http://localhost:3001',
    ],
    credentials: true,
  });

  // Per-request context. Two nested stores, deliberately different in cost:
  //
  //  - logContext is ALWAYS on. It mints the traceId and carries the operation
  //    / route / user so every log line, error envelope and stat counter for a
  //    request share one id. Correlation you can switch off is correlation you
  //    don't have during the incident that needed it. Cost: one ALS.run + one
  //    randomUUID (~1µs).
  //  - perfContext is gated by perf_log_mode, since it accumulates every SQL
  //    statement of the request — worth paying for only while investigating.
  app.use(
    '/graphql',
    (req: { headers?: Record<string, unknown> }, _res: unknown, next: () => void) => {
      const rawPage = req?.headers?.['x-cs-page'];
      const route =
        typeof rawPage === 'string' ? rawPage.slice(0, 300) : undefined;
      // Caller's timezone, so DateTimeScalar can read a naive picker string in
      // the user's zone instead of the server's. Unknown/absent ⇒ undefined ⇒
      // the scalar behaves exactly as it did before this header existed.
      const rawTz = req?.headers?.['x-cs-tz'];
      const tz = isValidTimeZone(rawTz) ? rawTz : undefined;
      logContext.run({ route, tz }, () => {
        if (runtimeFlags.perfLogMode) perfContext.run(next);
        else next();
      });
    },
  );
  app.enableShutdownHooks();

  // ── Partner API — OpenAPI JSON spec ───────────────────────────────────────
  // The HTML docs UI lives in the Next.js frontend at /partner/docs.
  // This endpoint only serves the machine-readable spec the UI fetches.
  const swaggerDoc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('YallahSell Partner API')
      .setDescription(
        'API for platform integrations.\n\n' +
        '**Authentication:** Use the webhook token you received when you created ' +
        'your integration. Click **Authorize** → enter it under `partnerToken`.\n\n' +
        '**Rate limit:** 200 requests / minute per integration.',
      )
      .setVersion('1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'token', description: 'Your integration webhook token.' },
        'partnerToken',
      )
      .build(),
    { include: [PartnerApiModule] },
  );
  app.use('/partner/openapi.json', (_req: unknown, res: { json: (d: unknown) => void }) => {
    res.json(swaggerDoc);
  });

  // Never lose buffered records on a clean exit: both pipelines batch writes,
  // and the entries most worth keeping are the ones written just before the
  // process decided to stop.
  const drain = (): void => {
    void perfLog.flushNow();
    void appLog.flushNow();
    void logStats.flushNow();
  };
  process.on('beforeExit', drain);
  process.on('SIGTERM', drain);
  process.on('SIGINT', drain);

  const port = config.get<number>('port') ?? 4000;
  // Bind explicitly to 0.0.0.0. Inside a container, a listener on 127.0.0.1 is
  // reachable only from within that same container — the port publishes, the
  // proxy connects, and every request is refused. Explicit beats relying on the
  // platform's default binding.
  await app.listen(port, '0.0.0.0');
  Logger.log(
    `🚀 YallahSell API ready at http://localhost:${port}/graphql`,
    'Bootstrap',
  );
}
/**
 * Boot failure is FATAL — it must never be merely logged.
 *
 * Found the hard way: a second instance started while the first held :4000,
 * `app.listen` rejected with EADDRINUSE, the unhandledRejection guard dutifully
 * recorded it to logs/app/infra… and the process stayed alive. A live PID with
 * no listener is the worst possible outcome: a supervisor sees a running
 * service, a health check on the port sees nothing, and the deploy looks green
 * while the API is simply absent. Crash loudly instead, so whatever restarts
 * us actually restarts us.
 */
bootstrap().catch((err: unknown) => {
  const error = err instanceof Error ? err : new Error(String(err));
  appLog.write({
    t: new Date().toISOString(),
    level: 'error',
    section: 'infra',
    code: 'BOOT_FAILED',
    message: error.message,
    origin: 'server',
    stack: error.stack?.split('\n').map((l) => l.trim()),
  });
  Logger.error(`Boot failed — exiting: ${error.message}`, 'Bootstrap');
  void appLog.flushNow().finally(() => process.exit(1));
});
