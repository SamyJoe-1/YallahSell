"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const prisma_service_1 = require("../prisma/prisma.service");
const soft_delete_service_1 = require("../soft-delete/soft-delete.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cascade_plan_1 = require("../soft-delete/cascade-plan");
const DRY = process.argv.includes('--dry');
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const auth = app.get(prisma_service_1.PrismaService);
    const catalog = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const soft = app.get(soft_delete_service_1.SoftDeleteService);
    try {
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
            if (!(0, cascade_plan_1.isEntityKey)(b.rootType)) {
                console.log(`  ⚠ ${b.id} — unknown entity "${b.rootType}", skipped`);
                continue;
            }
            const plan = cascade_plan_1.CASCADE_PLANS[b.rootType];
            const client = plan.db === 'auth' ? auth : catalog;
            const rows = await client.$queryRawUnsafe(`SELECT id FROM \`${plan.table}\` WHERE deleted_batch = ?`, b.id);
            const ids = rows.map((r) => String(r.id));
            console.log(`  ${b.id}  "${b.rootLabel}"  →  ${ids.length} × ${b.rootType} (${ids.join(', ')})`);
            if (DRY)
                continue;
            if (ids.length === 0) {
                console.log(`    ⚠ nothing carries this stamp any more — left as-is`);
                continue;
            }
            try {
                await soft.restore(b.id, b.actorId ?? null);
                const res = await soft.archiveMany(b.rootType, ids, b.actorId ?? null);
                console.log(`    ✓ split into ${res.batchIds.length} batch(es), ${res.total} row(s)`);
            }
            catch (e) {
                console.log(`    ✗ ${e.message.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
            }
        }
        console.log(DRY ? '\nDry run — nothing changed.' : '\nDone.');
    }
    finally {
        await app.close();
    }
}
void main();
//# sourceMappingURL=split-bundled-batches.js.map