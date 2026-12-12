"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const order_money_rollup_service_1 = require("../orders/order-money-rollup.service");
async function main() {
    const i = process.argv.indexOf('--days');
    const days = i >= 0 ? Number(process.argv[i + 1]) : null;
    if (days !== null && (!Number.isInteger(days) || days < 1)) {
        throw new Error('--days must be a positive integer');
    }
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    try {
        const svc = app.get(order_money_rollup_service_1.OrderMoneyRollupService, { strict: false });
        const t = Date.now();
        const r = await svc.reconcile(days);
        console.log(`order-money: scanned ${r.scanned} order(s), corrected ${r.fixed}, in ${((Date.now() - t) / 1000).toFixed(1)}s`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=order-money-rebuild.js.map