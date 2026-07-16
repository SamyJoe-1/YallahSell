import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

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

  app.enableCors({
    origin: config.get<string>('frontendOrigin') ?? 'http://localhost:3000',
    credentials: true,
  });

  const port = config.get<number>('port') ?? 4000;
  await app.listen(port);
  Logger.log(`🚀 Clickshare API ready at http://localhost:${port}/graphql`, 'Bootstrap');
}
void bootstrap();
