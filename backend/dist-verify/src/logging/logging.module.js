"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LoggingModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const cache_module_1 = require("../cache/cache.module");
const app_logger_service_1 = require("./app-logger.service");
const log_resolver_1 = require("./log.resolver");
const log_service_1 = require("./log.service");
let LoggingModule = class LoggingModule {
};
exports.LoggingModule = LoggingModule;
exports.LoggingModule = LoggingModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule, cache_module_1.CacheModule],
        providers: [app_logger_service_1.AppLoggerService, log_service_1.LogService, log_resolver_1.LogResolver],
        exports: [app_logger_service_1.AppLoggerService],
    })
], LoggingModule);
//# sourceMappingURL=logging.module.js.map