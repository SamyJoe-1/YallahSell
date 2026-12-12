"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const TOKEN_RE = /CS-\d{6}-[A-Z2-9]{8}/gi;
const SQL_RE = 'CS-[0-9]{6}-[A-Z2-9]{8}';
const BATCH = 500;
async function main() {
    const dry = process.argv.includes('--dry');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    try {
        const cols = await db.$queryRawUnsafe(`
      SELECT c.TABLE_NAME AS t, c.COLUMN_NAME AS c, c.DATA_TYPE AS dt
        FROM information_schema.COLUMNS c
        JOIN information_schema.TABLES tb
          ON tb.TABLE_SCHEMA = c.TABLE_SCHEMA AND tb.TABLE_NAME = c.TABLE_NAME
       WHERE c.TABLE_SCHEMA = DATABASE()
         AND tb.TABLE_TYPE = 'BASE TABLE'
         AND c.DATA_TYPE IN ('varchar','char','tinytext','text','mediumtext','longtext','json')
         AND NOT (c.TABLE_NAME = 'orders' AND c.COLUMN_NAME = 'reference')
    `);
        const idByRef = new Map();
        for (let after = 0n;;) {
            const page = await db.$queryRawUnsafe(`SELECT id, reference FROM orders
          WHERE id > ? AND reference LIKE 'CS-%'
          ORDER BY id LIMIT 50000`, after);
            if (page.length === 0)
                break;
            for (const o of page)
                idByRef.set(o.reference.toUpperCase(), o.id.toString());
            after = page[page.length - 1].id;
        }
        console.log(`Loaded ${idByRef.size} generated reference(s) from orders.\n`);
        let totalRows = 0;
        let unresolved = 0;
        for (const { t, c, dt } of cols) {
            const pk = (await db.$queryRawUnsafe(`SELECT COLUMN_NAME AS n FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = 'PRIMARY'
            ORDER BY ORDINAL_POSITION`, t)).map((r) => r.n);
            const expr = dt === 'json' ? `CAST(\`${c}\` AS CHAR)` : `\`${c}\``;
            const [{ n }] = await db.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${t}\` WHERE ${expr} REGEXP '${SQL_RE}'`);
            const hits = Number(n);
            if (hits === 0)
                continue;
            console.log(`${t}.${c}: ${hits} row(s)${pk.length ? '' : '  (no primary key — SKIPPED)'}`);
            if (dry || pk.length === 0)
                continue;
            for (;;) {
                const batch = await db.$queryRawUnsafe(`SELECT ${pk.map((k) => `\`${k}\``).join(', ')}, ${expr} AS __v
             FROM \`${t}\` WHERE ${expr} REGEXP '${SQL_RE}' LIMIT ${BATCH}`);
                if (batch.length === 0)
                    break;
                let changed = 0;
                for (const r of batch) {
                    const before = String(r.__v);
                    const next = before.replace(TOKEN_RE, (tok) => {
                        const id = idByRef.get(tok.toUpperCase());
                        if (!id)
                            unresolved++;
                        return id ?? '?';
                    });
                    if (next === before)
                        continue;
                    await db.$executeRawUnsafe(`UPDATE \`${t}\` SET \`${c}\` = ? WHERE ${pk.map((k) => `\`${k}\` = ?`).join(' AND ')}`, next, ...pk.map((k) => r[k]));
                    totalRows++;
                    changed++;
                }
                if (changed === 0)
                    throw new Error(`no progress on ${t}.${c}`);
            }
        }
        const [{ n: left }] = await db.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM orders WHERE reference LIKE 'CS-%'`);
        console.log(`\norders.reference still holding a CS- value: ${left}`);
        if (dry) {
            console.log('Dry run only — re-run without --dry to apply.');
            return;
        }
        let blanked = 0;
        for (let after = 0n;;) {
            const ids = await db.$queryRawUnsafe(`SELECT id FROM orders
          WHERE id > ? AND reference LIKE 'CS-%'
            AND REGEXP_LIKE(reference, '^${SQL_RE}$', 'c')
          ORDER BY id LIMIT 5000`, after);
            if (ids.length === 0)
                break;
            blanked += await db.$executeRawUnsafe(`UPDATE orders SET reference = NULL WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids.map((i) => i.id));
            after = ids[ids.length - 1].id;
        }
        console.log(`\nRewrote ${totalRows} text row(s) (${unresolved} token(s) had no order and became "?"); blanked ${blanked} orders.reference value(s).`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=scrub-order-reference.js.map