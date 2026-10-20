/** 080: the queue's Payment filter narrows correctly. Read-only. */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { OrdersService } from '../src/orders/orders.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrdersService) as unknown as {
    whereFor(v: unknown, f: unknown): object;
  };
  const viewer = { id: 1n, canViewAll: true };
  const n = (f: object) => db.order.count({ where: svc.whereFor(viewer, f) as never });
  const all = await n({});
  const unpaid = await n({ payment: 'unpaid' });
  const paid = await n({ payment: 'paid' });
  const unpaidInPending = await n({ payment: 'unpaid', status: 'pending' });
  const unpaidInDelivered = await n({ payment: 'unpaid', statuses: ['delivered'] });
  console.log({ all, unpaid, paid, unpaidInPending, unpaidInDelivered });
  console.log(
    unpaidInPending === 0 && unpaidInDelivered === unpaid && paid + unpaid > 0
      ? 'OK: filter narrows, never overrides the status view'
      : 'FAIL',
  );
  await app.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
