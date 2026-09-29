/* eslint-disable no-console */
/**
 * One-off scrub for the retired generated order reference (`CS-YYMMDD-XXXXXXXX`).
 *
 * The application no longer generates, stores, shows or searches it (migration
 * 065). Rows written BEFORE that still carry it in two places:
 *
 *   1. free text — activity-log summaries, order/status logs, notification
 *      bodies, anything a string column quoted it in;
 *   2. `orders.reference` itself, on every order that predates 065.
 *
 * This walks every text/JSON column of the catalog database, replaces each
 * `CS-…` token with the numeric `orders.id` it named (looked up through
 * `orders.reference`), and only THEN blanks `orders.reference` on those orders
 * — the order matters, the column is the lookup table for step 1.
 *
 *   npm run orders:scrub-reference -- --dry   # report only, write nothing
 *   npm run orders:scrub-reference            # apply
 *
 * PRODUCTION (the image has no ts-node — it runs the compiled file):
 *   docker compose exec backend node dist/src/cli/scrub-order-reference.js --dry
 *   docker compose exec backend node dist/src/cli/scrub-order-reference.js
 *
 * Idempotent: a second run finds nothing. A token whose order no longer exists
 * is replaced by "?" so the row stops matching (and the run terminates).
 * Cold path, run once at low traffic — the column scans are full scans.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';

// Case-INSENSITIVE, like the SQL REGEXP below (utf8mb4_*_ci): a mismatch would
// select a row the JS then cannot change, and loop on it forever.
const TOKEN_RE = /CS-\d{6}-[A-Z2-9]{8}/gi;
const SQL_RE = 'CS-[0-9]{6}-[A-Z2-9]{8}';
const BATCH = 500;

interface Col {
  t: string;
  c: string;
  dt: string;
}

async function main(): Promise<void> {
  const dry = process.argv.includes('--dry');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const db = app.get(CatalogPrismaService);

  try {
    const cols = await db.$queryRawUnsafe<Col[]>(`
      SELECT c.TABLE_NAME AS t, c.COLUMN_NAME AS c, c.DATA_TYPE AS dt
        FROM information_schema.COLUMNS c
        JOIN information_schema.TABLES tb
          ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME
       WHERE c.TABLE_SCHEMA = DATABASE()
         AND tb.TABLE_TYPE = 'BASE TABLE'
         AND c.DATA_TYPE IN ('varchar','char','tinytext','text','mediumtext','longtext','json')
         AND NOT (c.TABLE_NAME = 'orders' AND c.COLUMN_NAME = 'reference')
    `);

    // ONE scan of orders for the whole run. `uq_orders_reference` is gone
    // (065), so a per-batch `reference IN (…)` would full-scan the hot table
    // thousands of times. Ids only, held in memory.
    const idByRef = new Map<string, string>();
    for (let after = 0n; ; ) {
      const page = await db.$queryRawUnsafe<Array<{ id: bigint; reference: string }>>(
        `SELECT id, reference FROM orders
          WHERE id > ? AND reference LIKE 'CS-%'
          ORDER BY id LIMIT 50000`,
        after,
      );
      if (page.length === 0) break;
      for (const o of page) idByRef.set(o.reference.toUpperCase(), o.id.toString());
      after = page[page.length - 1].id;
    }
    console.log(`Loaded ${idByRef.size} generated reference(s) from orders.\n`);

    let totalRows = 0;
    let unresolved = 0;

    for (const { t, c, dt } of cols) {
      const pk = (
        await db.$queryRawUnsafe<Array<{ n: string }>>(
          `SELECT COLUMN_NAME AS n FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY'
            ORDER BY ORDINAL_POSITION`,
          t,
        )
      ).map((r) => r.n);

      const expr = dt === 'json' ? `CAST(\`${c}\` AS CHAR)` : `\`${c}\``;
      const [{ n }] = await db.$queryRawUnsafe<Array<{ n: bigint }>>(
        `SELECT COUNT(*) AS n FROM \`${t}\` WHERE ${expr} REGEXP '${SQL_RE}'`,
      );
      const hits = Number(n);
      if (hits === 0) continue;
      console.log(`${t}.${c}: ${hits} row(s)${pk.length ? '' : '  (no primary key — SKIPPED)'}`);
      if (dry || pk.length === 0) continue;

      for (;;) {
        const batch = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
          `SELECT ${pk.map((k) => `\`${k}\``).join(', ')}, ${expr} AS __v
             FROM \`${t}\` WHERE ${expr} REGEXP '${SQL_RE}' LIMIT ${BATCH}`,
        );
        if (batch.length === 0) break;

        let changed = 0;
        for (const r of batch) {
          const before = String(r.__v);
          const next = before.replace(TOKEN_RE, (tok) => {
            const id = idByRef.get(tok.toUpperCase());
            if (!id) unresolved++;
            return id ?? '?';
          });
          if (next === before) continue;
          await db.$executeRawUnsafe(
            `UPDATE \`${t}\` SET \`${c}\` = ? WHERE ${pk.map((k) => `\`${k}\` = ?`).join(' AND ')}`,
            next,
            ...pk.map((k) => r[k]),
          );
          totalRows++;
          changed++;
        }
        // A batch that changed nothing would be re-selected forever.
        if (changed === 0) throw new Error(`no progress on ${t}.${c}`);
      }
    }

    const [{ n: left }] = await db.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) AS n FROM orders WHERE reference LIKE 'CS-%'`,
    );
    console.log(`\norders.reference still holding a CS- value: ${left}`);

    if (dry) {
      console.log('Dry run only — re-run without --dry to apply.');
      return;
    }

    let blanked = 0;
    for (let after = 0n; ; ) {
      const ids = await db.$queryRawUnsafe<Array<{ id: bigint }>>(
        `SELECT id FROM orders
          WHERE id > ? AND reference LIKE 'CS-%'
            AND REGEXP_LIKE(reference, '^${SQL_RE}$', 'c')
          ORDER BY id LIMIT 5000`,
        after,
      );
      if (ids.length === 0) break;
      blanked += await db.$executeRawUnsafe(
        `UPDATE orders SET reference = NULL WHERE id IN (${ids.map(() => '?').join(',')})`,
        ...ids.map((i) => i.id),
      );
      after = ids[ids.length - 1].id;
    }
    console.log(
      `\nRewrote ${totalRows} text row(s) (${unresolved} token(s) had no order and became "?"); blanked ${blanked} orders.reference value(s).`,
    );
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
