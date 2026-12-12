"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsModule = void 0;
const common_1 = require("@nestjs/common");
const prisma_module_1 = require("../prisma/prisma.module");
const cache_module_1 = require("../cache/cache.module");
const authz_module_1 = require("../authz/authz.module");
const auth_module_1 = require("../auth/auth.module");
const notifications_service_1 = require("./notifications.service");
const notifications_bus_1 = require("./notifications.bus");
const notifications_resolver_1 = require("./notifications.resolver");
const notifications_controller_1 = require("./notifications.controller");
const stock_band_service_1 = require("./stock-band.service");
let NotificationsModule = class NotificationsModule {
};
exports.NotificationsModule = NotificationsModule;
exports.NotificationsModule = NotificationsModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        imports: [prisma_module_1.PrismaModule, cache_module_1.CacheModule, authz_module_1.AuthzModule, auth_module_1.AuthModule],
        providers: [
            notifications_service_1.NotificationsService,
            notifications_bus_1.NotificationsBus,
            stock_band_service_1.StockBandService,
            notifications_resolver_1.NotificationsResolver,
        ],
        controllers: [notifications_controller_1.NotificationsController],
        exports: [notifications_service_1.NotificationsService, notifications_bus_1.NotificationsBus, stock_band_service_1.StockBandService],
    })
], NotificationsModule);
//# sourceMappingURL=notifications.module.js.map