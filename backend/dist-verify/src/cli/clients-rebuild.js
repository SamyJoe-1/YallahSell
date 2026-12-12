"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const client_stats_service_1 = require("../clients/client-stats.service");
async function main() {
    const i = process.argv.indexOf('--days');
    const days = i > -1 ? Number(process.argv[i + 1]) : null;
    if (days !== null && (!Number.isFinite(days) || days < 1)) {
        throw new Error('--days must be a positive number');
    }
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    try {
        const stats = app.get(client_stats_service_1.ClientStatsService, { strict: false });
        const t = Date.now();
        const r = await stats.reconcile(days);
        console.log(`scanned ${r.scanned} client(s), corrected ${r.fixed} in ${((Date.now() - t) / 1000).toFixed(1)}s`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=clients-rebuild.js.map