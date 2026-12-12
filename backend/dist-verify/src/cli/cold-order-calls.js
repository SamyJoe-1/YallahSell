"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_mutations_service_1 = require("../orders/order-mutations.service");
const PAGE = 500;
function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
}
async function main() {
    const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    const merchantArg = arg('merchant') ?? positional[0];
    const dryRun = process.argv.includes('--dry-run');
    if (!merchantArg || !/^\d+$/.test(merchantArg) || BigInt(merchantArg) <= 0n) {
        throw new Error('merchant id required: --merchant <id>');
    }
    const merchantId = BigInt(merchantArg);
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    try {
        const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
        const mutations = app.get(order_mutations_service_1.OrderMutationsService);
        let cursor = 0n;
        let added = 0;
        let moved = 0;
        let failed = 0;
        const noAgent = [];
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
            if (!page.length)
                break;
            cursor = page[page.length - 1].id;
            for (const o of page) {
                if (o.agentId === null) {
                    noAgent.push(o.id);
                    continue;
                }
                if (dryRun) {
                    added++;
                    if (o.status === 'pending')
                        moved++;
                    continue;
                }
                try {
                    await mutations.logContact({
                        orderId: o.id,
                        channel: 'phone',
                        result: 'answered',
                        occurredAt: o.createdAt,
                    }, o.agentId);
                    added++;
                    if (o.status === 'pending')
                        moved++;
                }
                catch (e) {
                    failed++;
                    console.error(`order ${o.id}: ${e.message}`);
                }
            }
        }
        console.log(`merchant #${merchantId}${dryRun ? ' (dry run, nothing written)' : ''}: ` +
            `${added} call(s) ${dryRun ? 'would be ' : ''}added, ` +
            `${moved} pending → processing, ${failed} failed, ` +
            `${noAgent.length} skipped (no assigned agent)` +
            (noAgent.length ? `: ${noAgent.slice(0, 50).join(', ')}` : ''));
        if (failed)
            process.exitCode = 1;
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
});
//# sourceMappingURL=cold-order-calls.js.map