"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderMoneyModule = void 0;
const common_1 = require("@nestjs/common");
const prisma_module_1 = require("../prisma/prisma.module");
const cache_module_1 = require("../cache/cache.module");
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const client_stats_service_1 = require("../clients/client-stats.service");
let OrderMoneyModule = class OrderMoneyModule {
};
exports.OrderMoneyModule = OrderMoneyModule;
exports.OrderMoneyModule = OrderMoneyModule = __decorate([
    (0, common_1.Module)({
        imports: [prisma_module_1.PrismaModule, cache_module_1.CacheModule],
        providers: [order_money_rollup_service_1.OrderMoneyRollupService, client_stats_service_1.ClientStatsService],
        exports: [order_money_rollup_service_1.OrderMoneyRollupService, client_stats_service_1.ClientStatsService],
    })
], OrderMoneyModule);
//# sourceMappingURL=order-money.module.js.map