import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { CONFIG, type AppConfig } from './config';
import { AbuseService } from './security/abuse.service';
import { edgeMiddleware } from './security/edge.middleware';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // No body parsing at all: every endpoint is a GET. A POST body can never
    // consume memory because the edge middleware 405s it before anything reads it.
    bodyParser: false,
    logger: ['error', 'warn', 'log'],
  });
  const cfg = app.get<AppConfig>(CONFIG);

  app.disable('x-powered-by');
  app.disable('etag');
  app.set('trust proxy', cfg.trustProxyHops);
  // CORS is intentionally NOT enabled: this is a server-to-server API and a key
  // must never be usable from a browser page.

  // FIRST in the chain — covers the API and the docs alike.
  app.use(edgeMiddleware(app.get(AbuseService), cfg.trustCloudflare));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      stopAtFirstError: true,
      validationError: { target: false, value: false },
    }),
  );

  // The docs must always reflect the running build: never cached by Cloudflare, a
  // proxy or the browser (`no-store` is honoured by all three, static assets included).
  app.use((req: { path: string }, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    if (req.path === '/docs' || req.path.startsWith('/docs/') || req.path === '/docs-json') {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      // Browsers that cached the docs BEFORE this header existed would otherwise keep the
      // stale copy until it expires: tell them to drop everything stored for this origin
      // the next time they open the page (HTTPS only; the API itself is untouched).
      if (req.path === '/docs' || req.path === '/docs/') res.setHeader('Clear-Site-Data', '"cache"');
    }
    next();
  });

  const doc = new DocumentBuilder()
    .setTitle('YallahSell Merchant API')
    .setDescription(
      'Read-only access to your orders and products.\n\n' +
        'Authenticate every request with the `x-api-key` header. Keys are issued by our team; ' +
        'keep yours secret and call this API from your server only.\n\n' +
        'Errors always look like `{ "code", "message", "traceId" }` — quote the `traceId` when contacting support.',
    )
    .setVersion('1.0')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'apiKey')
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc), {
    jsonDocumentUrl: 'docs-json',
  });

  // Slowloris / slow-body defence.
  const server = app.getHttpServer();
  server.headersTimeout = 15_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 1_000;

  app.enableShutdownHooks();
  await app.listen(cfg.port, '0.0.0.0');
  new Logger('bootstrap').log(`merchant API listening on :${cfg.port}`);
}

void bootstrap();
