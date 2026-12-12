"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgencyModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const agency_admin_resolver_1 = require("./agency-admin.resolver");
const agency_admin_service_1 = require("./agency-admin.service");
const agency_public_service_1 = require("./agency-public.service");
let AgencyModule = class AgencyModule {
};
exports.AgencyModule = AgencyModule;
exports.AgencyModule = AgencyModule = __decorate([
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule],
        providers: [agency_admin_resolver_1.AgencyAdminResolver, agency_admin_service_1.AgencyAdminService, agency_public_service_1.AgencyPublicService],
        exports: [agency_public_service_1.AgencyPublicService],
    })
], AgencyModule);
//# sourceMappingURL=agency.module.js.map