"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const fs = __importStar(require("fs"));
const crypto = __importStar(require("crypto"));
const argon2 = __importStar(require("argon2"));
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const prisma_service_1 = require("../prisma/prisma.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const OUT = process.argv[3];
(async () => {
    const mode = process.argv[2];
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error'] });
    const auth = app.get(prisma_service_1.PrismaService);
    const cat = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const scope = app.get(merchant_scope_service_1.MerchantScopeService);
    if (mode === 'up') {
        const top = await cat.$queryRawUnsafe('SELECT merchant_id m FROM orders WHERE deleted_at IS NULL GROUP BY merchant_id ORDER BY COUNT(*) DESC LIMIT 2');
        const ids = top.map((t) => BigInt(t.m));
        const prev = {};
        for (const id of ids)
            prev[String(id)] = (await auth.user.findUniqueOrThrow({ where: { id }, select: { agencyId: true } })).agencyId?.toString() ?? null;
        const pw = 'Ag' + crypto.randomBytes(9).toString('hex') + '!9';
        const role = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });
        const tag = 'zzwalk' + Date.now();
        const u = await auth.user.create({ data: { firstName: 'Zz', lastName: 'Walkthrough', username: tag, email: tag + '@example.invalid', password: await argon2.hash(pw), status: 'active', emailVerifiedAt: new Date(), roleId: role.id, roles: { create: { roleId: role.id } } }, select: { id: true } });
        await auth.agency.create({ data: { userId: u.id, active: true, createdBy: u.id } });
        await auth.user.updateMany({ where: { id: { in: ids } }, data: { agencyId: u.id } });
        await scope.bump();
        fs.writeFileSync(OUT, JSON.stringify({ id: u.id.toString(), email: tag + '@example.invalid', pw, members: ids.map(String), prev }));
        console.log('fixture up, agency id', u.id.toString(), 'members', ids.map(String).join(','));
    }
    else {
        const f = JSON.parse(fs.readFileSync(OUT, 'utf8'));
        for (const [id, p] of Object.entries(f.prev))
            await auth.user.update({ where: { id: BigInt(id) }, data: { agencyId: p ? BigInt(p) : null } });
        await auth.agency.deleteMany({ where: { userId: BigInt(f.id) } });
        await auth.userRole.deleteMany({ where: { userId: BigInt(f.id) } }).catch(() => undefined);
        await auth.user.delete({ where: { id: BigInt(f.id) } });
        await scope.bump();
        console.log('fixture removed');
    }
    await app.close();
    process.exit(0);
})();
//# sourceMappingURL=_tmp-fixture.js.map