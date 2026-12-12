"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WalletModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const wallet_resolver_1 = require("./wallet.resolver");
const wallet_service_1 = require("./wallet.service");
const wallet_write_service_1 = require("./wallet-write.service");
const wallet_correction_service_1 = require("./wallet-correction.service");
const wallet_purge_service_1 = require("./wallet-purge.service");
const wallet_statement_service_1 = require("./wallet-statement.service");
const referral_index_service_1 = require("./referral-index.service");
const export_module_1 = require("../export/export.module");
let WalletModule = class WalletModule {
};
exports.WalletModule = WalletModule;
exports.WalletModule = WalletModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule, authz_module_1.AuthzModule, export_module_1.ExportModule],
        providers: [
            wallet_resolver_1.WalletResolver,
            wallet_service_1.WalletService,
            wallet_write_service_1.WalletWriteService,
            wallet_purge_service_1.WalletPurgeService,
            wallet_statement_service_1.WalletStatementService,
            wallet_correction_service_1.WalletCorrectionService,
            referral_index_service_1.ReferralIndexService,
        ],
        exports: [wallet_write_service_1.WalletWriteService, wallet_service_1.WalletService, referral_index_service_1.ReferralIndexService],
    })
], WalletModule);
//# sourceMappingURL=wallet.module.js.map