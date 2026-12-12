"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PerishableModule = void 0;
const common_1 = require("@nestjs/common");
const storefront_module_1 = require("../cache-admin/storefront.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const perishable_resolver_1 = require("./perishable.resolver");
const perishable_service_1 = require("./perishable.service");
const perishable_tick_1 = require("./perishable.tick");
let PerishableModule = class PerishableModule {
};
exports.PerishableModule = PerishableModule;
exports.PerishableModule = PerishableModule = __decorate([
    (0, common_1.Module)({
        imports: [storefront_module_1.StorefrontModule, auth_module_1.AuthModule, authz_module_1.AuthzModule],
        providers: [perishable_service_1.PerishableService, perishable_tick_1.PerishableTickService, perishable_resolver_1.PerishableResolver],
        exports: [perishable_service_1.PerishableService],
    })
], PerishableModule);
//# sourceMappingURL=perishable.module.js.map