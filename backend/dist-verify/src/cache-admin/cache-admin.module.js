"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CacheAdminModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const catalog_module_1 = require("../catalog/catalog.module");
const cache_admin_service_1 = require("./cache-admin.service");
const cache_admin_resolver_1 = require("./cache-admin.resolver");
const storefront_module_1 = require("./storefront.module");
let CacheAdminModule = class CacheAdminModule {
};
exports.CacheAdminModule = CacheAdminModule;
exports.CacheAdminModule = CacheAdminModule = __decorate([
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule, catalog_module_1.CatalogModule, storefront_module_1.StorefrontModule],
        providers: [cache_admin_service_1.CacheAdminService, cache_admin_resolver_1.CacheAdminResolver],
        exports: [cache_admin_service_1.CacheAdminService],
    })
], CacheAdminModule);
//# sourceMappingURL=cache-admin.module.js.map