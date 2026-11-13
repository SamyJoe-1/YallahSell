/* eslint-disable no-console */
/**
 * Give every call-less order of ONE merchant a single ANSWERED phone call,
 * logged under the order's own assigned agent and dated exactly at the order's
 * creation time. Orders that already have any call are skipped.
 *
 *   npm run orders:cold-call -- --merchant 5212
 *   npm run orders:cold-call -- 5212
 *   npm run orders:cold-call -- --merchant 5212 --dry-run
 *
 * Goes through OrderMutationsService.logContact — the same path as a hand-
 * logged call — so a still-`pending` order also moves to `processing`, and the
 * streak, fee accrual, activity row and cache bumps are identical. Orders with
 * no assigned agent are skipped and listed (a call needs an owner).
 * Idempotent: a second run finds every order already has a call.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderMutationsService } from '../orders/order-mutations.service';

const PAGE = 500;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const merchantArg = arg('merchant') ?? positional[0];
  const dryRun = process.argv.includes('--dry-run');
  if (!merchantArg || !/^\d+$/.test(merchantArg) || BigInt(merchantArg) <= 0n) {
    throw new Error('merchant id required: --merchant <id>');
  }
  const merchantId = BigInt(merchantArg);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get(CatalogPrismaService);
    const mutations = app.get(OrderMutationsService);

    let cursor = 0n;
    let added = 0;
    let moved = 0;
    let failed = 0;
    const noAgent: bigint[] = [];

    for (;;) {
      const page = await db.order.findMany({
        where: {
          merchantId,
          deletedAt: null,
          id: { gt: cursor },
          contacts: { none: {} },
        },
        select: { id: true, agentId: true, status: true, createdAt: true },
        orderBy: { id: 'asc' },
        take: PAGE,
      });
      if (!page.length) break;
      cursor = page[page.length - 1].id;

      for (const o of page) {
        if (o.agentId === null) {
          noAgent.push(o.id);
          continue;
        }
        if (dryRun) {
          added++;
          if (o.status === 'pending') moved++;
          continue;
        }
        try {
          await mutations.logContact(
            {
              orderId: o.id,
              channel: 'phone',
              result: 'answered',
              occurredAt: o.createdAt,
            },
            o.agentId,
          );
          added++;
          if (o.status === 'pending') moved++;
        } catch (e) {
          failed++;
          console.error(`order ${o.id}: ${(e as Error).message}`);
        }
      }
    }

    console.log(
      `merchant #${merchantId}${dryRun ? ' (dry run, nothing written)' : ''}: ` +
        `${added} call(s) ${dryRun ? 'would be ' : ''}added, ` +
        `${moved} pending → processing, ${failed} failed, ` +
        `${noAgent.length} skipped (no assigned agent)` +
        (noAgent.length ? `: ${noAgent.slice(0, 50).join(', ')}` : ''),
    );
    if (failed) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
