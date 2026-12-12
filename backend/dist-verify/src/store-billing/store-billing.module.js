"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StoreBillingModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const wallet_module_1 = require("../wallet/wallet.module");
const store_billing_service_1 = require("./store-billing.service");
const store_billing_resolver_1 = require("./store-billing.resolver");
const store_billing_job_1 = require("./store-billing.job");
let StoreBillingModule = class StoreBillingModule {
};
exports.StoreBillingModule = StoreBillingModule;
exports.StoreBillingModule = StoreBillingModule = __decorate([
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule, wallet_module_1.WalletModule],
        providers: [store_billing_service_1.StoreBillingService, store_billing_resolver_1.StoreBillingResolver, store_billing_job_1.StoreBillingJob],
        exports: [store_billing_service_1.StoreBillingService],
    })
], StoreBillingModule);
//# sourceMappingURL=store-billing.module.js.map