"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomPlatformModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const custom_platform_cron_1 = require("./custom-platform.cron");
const custom_platform_payload_controller_1 = require("./custom-platform.payload.controller");
const custom_platform_hooks_1 = require("./custom-platform.hooks");
const custom_platform_resolver_1 = require("./custom-platform.resolver");
const custom_platform_service_1 = require("./custom-platform.service");
const custom_platform_source_1 = require("./custom-platform.source");
let CustomPlatformModule = class CustomPlatformModule {
};
exports.CustomPlatformModule = CustomPlatformModule;
exports.CustomPlatformModule = CustomPlatformModule = __decorate([
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule],
        controllers: [custom_platform_payload_controller_1.CustomPlatformPayloadController],
        providers: [custom_platform_source_1.CustomPlatformSource, custom_platform_service_1.CustomPlatformService, custom_platform_cron_1.CustomPlatformCron, custom_platform_hooks_1.CustomPlatformHooks, custom_platform_resolver_1.CustomPlatformResolver],
        exports: [custom_platform_service_1.CustomPlatformService, custom_platform_hooks_1.CustomPlatformHooks],
    })
], CustomPlatformModule);
//# sourceMappingURL=custom-platform.module.js.map