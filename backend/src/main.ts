import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { runtimeFlags } from './common/runtime-flags';
import { AppExceptionFilter } from './common/errors/app-exception.filter';
import { perfContext, perfLog } from './perf/perf-log';

// BigInt is used for DB ids; make it JSON-safe as a last resort (resolvers map
// ids to strings, this only guards accidental serialization).
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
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

  // Perf logging: give each GraphQL request its own AsyncLocalStorage store so
  // the Prisma query hook can attribute SQL to the operation that ran it.
  // When perf_log_mode is OFF this adds a single boolean check per request.
  app.use('/graphql', (_req: unknown, _res: unknown, next: () => void) => {
    if (runtimeFlags.perfLogMode) perfContext.run(next);
    else next();
  });
  app.enableShutdownHooks();
  process.on('beforeExit', () => void perfLog.flushNow());

  const port = config.get<number>('port') ?? 4000;
  await app.listen(port);
  Logger.log(
    `🚀 Clickshare API ready at http://localhost:${port}/graphql`,
    'Bootstrap',
  );
}
void bootstrap();
