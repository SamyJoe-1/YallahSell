"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const j = (x) => JSON.stringify(x, (_k, v) => typeof v === 'bigint' ? v.toString() : v);
(async () => {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: false });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    console.log('PROF', j(await db.profileFee.findMany({ where: { OR: [{ id: 90023 }, { countryId: 5, operation: 'call_center' }] }, select: { id: true, name: true, operation: true, countryId: true, public: true, details: true } })));
    const o = await db.order.findUnique({ where: { id: 35568n }, select: { feeProfileId: true, feeFree: true, epoch: true, status: true } });
    console.log('ORD', j(o), j(await db.orderFee.findMany({ where: { orderId: 35568n } })));
    await app.close();
    process.exit(0);
})();
//# sourceMappingURL=_tmp-q.js.map