/* eslint-disable no-console */
/**
 * One-shot: split every LEGACY bundled bulk-archive batch into one batch per
 * root.
 *
 *   npx ts-node -r tsconfig-paths/register src/cli/split-bundled-batches.ts
 *   npx ts-node -r tsconfig-paths/register src/cli/split-bundled-batches.ts --dry
 *
 * Bulk archive used to bundle a whole selection into ONE `deletion_batches`
 * row (`root_label` = "17 × Product"), which meant one Restore / one Delete-
 * forever for the lot. That model is gone — `archiveMany` now makes one batch
 * per root — but rows created before the change are still bundled.
 *
 * For each bundled batch this: reads the distinct root ids still carrying its
 * stamp, `restore()`s the batch (un-stamps everything, marks it restored so it
 * stays as an audit record), then `archiveMany()`s those roots again under the
 * new engine. End state is identical — same rows archived — but as N separate,
 * individually-actionable entries. Reuses the tested engine; nothing bespoke
 * touches a tombstone.
 *
 * A restored batch that was itself part of a cascade parent still archived is
 * skipped and reported (its own `restore()` refuses, correctly).
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CASCADE_PLANS, isEntityKey } from '../soft-delete/cascade-plan';

const DRY = process.argv.includes('--dry');

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const auth = app.get(PrismaService);
  const catalog = app.get(CatalogPrismaService);
  const soft = app.get(SoftDeleteService);

  try {
    // "N × Label" is exactly what the old archiveMany wrote; the new one never
    // does. Still-actionable only.
    const bundled = await auth.deletionBatch.findMany({
      where: {
        restoredAt: null,
        purgedAt: null,
        rootLabel: { contains: ' × ' },
      },
      orderBy: { createdAt: 'asc' },
    });

    if (bundled.length === 0) {
      console.log('No legacy bundled batches to split.');
      return;
    }
    console.log(`Found ${bundled.length} bundled batch(es).\n`);

    for (const b of bundled) {
      if (!isEntityKey(b.rootType)) {
        console.log(`  ⚠ ${b.id} — unknown entity "${b.rootType}", skipped`);
        continue;
      }
      const plan = CASCADE_PLANS[b.rootType];
      const client = plan.db === 'auth' ? auth : catalog;
      const rows = await client.$queryRawUnsafe<Array<{ id: bigint | number | string }>>(
        `SELECT id FROM \`${plan.table}\` WHERE deleted_batch = ?`,
        b.id,
      );
      const ids = rows.map((r) => String(r.id));

      console.log(
        `  ${b.id}  "${b.rootLabel}"  →  ${ids.length} × ${b.rootType} (${ids.join(', ')})`,
      );
      if (DRY) continue;
      if (ids.length === 0) {
        console.log(`    ⚠ nothing carries this stamp any more — left as-is`);
        continue;
      }

      try {
        await soft.restore(b.id, b.actorId ?? null);
        const res = await soft.archiveMany(b.rootType, ids, b.actorId ?? null);
        console.log(
          `    ✓ split into ${res.batchIds.length} batch(es), ${res.total} row(s)`,
        );
      } catch (e) {
        console.log(`    ✗ ${(e as Error).message.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
      }
    }
    console.log(DRY ? '\nDry run — nothing changed.' : '\nDone.');
  } finally {
    await app.close();
  }
}

void main();
