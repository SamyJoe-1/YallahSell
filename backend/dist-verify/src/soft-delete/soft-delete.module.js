"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SoftDeleteModule = void 0;
const common_1 = require("@nestjs/common");
const prisma_module_1 = require("../prisma/prisma.module");
const cache_module_1 = require("../cache/cache.module");
const admin_read_cache_module_1 = require("../admin/admin.read-cache.module");
const storefront_module_1 = require("../cache-admin/storefront.module");
const order_money_module_1 = require("../orders/order-money.module");
const soft_delete_service_1 = require("./soft-delete.service");
let SoftDeleteModule = class SoftDeleteModule {
};
exports.SoftDeleteModule = SoftDeleteModule;
exports.SoftDeleteModule = SoftDeleteModule = __decorate([
    (0, common_1.Module)({
        imports: [prisma_module_1.PrismaModule, cache_module_1.CacheModule, admin_read_cache_module_1.AdminReadCacheModule, storefront_module_1.StorefrontModule, order_money_module_1.OrderMoneyModule],
        providers: [soft_delete_service_1.SoftDeleteService],
        exports: [soft_delete_service_1.SoftDeleteService],
    })
], SoftDeleteModule);
//# sourceMappingURL=soft-delete.module.js.map