/** One-off: orphan Reports / Insights / Agent-perf / Orders-money caches (version bump, same as the order write path). */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CacheService } from '../src/cache/cache.service';
import { bumpOrderViews, REPORTS_CACHE_NS, INSIGHTS_CACHE_NS, AGENT_PERF_CACHE_NS, ORDER_MONEY_NS } from '../src/orders/orders.cache';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const cache = app.get(CacheService);
  for (const ns of [REPORTS_CACHE_NS, INSIGHTS_CACHE_NS, AGENT_PERF_CACHE_NS, ORDER_MONEY_NS]) await cache.bumpVersion(ns);
  await bumpOrderViews(cache);
  console.log('bumped: reports, insights, agentperf, ordmoney, order views');
  await app.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
