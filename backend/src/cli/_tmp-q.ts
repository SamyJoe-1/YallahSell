/* eslint-disable no-console */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
const j = (x: unknown) => JSON.stringify(x, (_k, v) => typeof v === 'bigint' ? v.toString() : v);
(async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const db = app.get(CatalogPrismaService);
  console.log('PROF', j(await db.profileFee.findMany({ where: { OR: [{ id: 90023 }, { countryId: 5, operation: 'call_center' }] }, select: { id: true, name: true, operation: true, countryId: true, public: true, details: true } })));
  const o = await db.order.findUnique({ where: { id: 35568n }, select: { feeProfileId: true, feeFree: true, epoch: true, status: true } });
  console.log('ORD', j(o), j(await db.orderFee.findMany({ where: { orderId: 35568n } })));
  await app.close(); process.exit(0);
})();
