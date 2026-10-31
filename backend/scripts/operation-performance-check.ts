/**
 * 095 / Operation Performance sanity — read-only.
 *   npx ts-node -r tsconfig-paths/register scripts/operation-performance-check.ts [from] [to]
 * Runs the real service (cards + both tables, every sort key) over a window and
 * cross-checks the Orders card's four widgets against its total.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { OperationPerformanceService } from '../src/operation-performance/operation-performance.service';
import { ReportDateField } from '../src/reports/reports.models';
import {
  OpOrdersScope,
  OpOrdersSort,
  OpSortDir,
} from '../src/operation-performance/operation-performance.models';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  const svc = app.get(OperationPerformanceService);
  const filter = {
    from: process.argv[2] ?? '2026-01-01',
    to: process.argv[3] ?? '2026-12-31',
    dateField: ReportDateField.CREATION,
  };
  const cards = await svc.cards(filter);
  console.log(JSON.stringify(cards, null, 2));
  const o = cards.orders;
  const sum = o.pending + o.cancelled + o.active + o.completed;
  console.log(`orders widgets sum ${sum} vs total ${o.total} — ${sum === o.total ? 'OK' : 'MISMATCH'}`);

  for (const scope of [OpOrdersScope.FINISHED, OpOrdersScope.OPEN]) {
    for (const sort of Object.values(OpOrdersSort)) {
      for (const dir of [OpSortDir.ASC, OpSortDir.DESC]) {
        const p = await svc.ordersPage(filter, { scope, page: 1, pageSize: 25, sort, dir });
        if (sort === OpOrdersSort.ID && dir === OpSortDir.DESC) {
          console.log(`${scope}: total ${p.total}, first row`, p.rows[0], 'serverNow', p.serverNow);
        }
      }
    }
  }
  console.log('every scope × sort × dir ran');
  await app.close();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
