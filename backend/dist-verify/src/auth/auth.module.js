"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthModule = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const auth_service_1 = require("./auth.service");
const auth_resolver_1 = require("./auth.resolver");
const token_service_1 = require("./token.service");
const google_service_1 = require("./google.service");
const auth_throttle_service_1 = require("./auth-throttle.service");
const gql_auth_guard_1 = require("./guards/gql-auth.guard");
const otp_module_1 = require("../otp/otp.module");
const legacy_link_module_1 = require("../legacy-link/legacy-link.module");
let AuthModule = class AuthModule {
};
exports.AuthModule = AuthModule;
exports.AuthModule = AuthModule = __decorate([
    (0, common_1.Module)({
        imports: [jwt_1.JwtModule.register({}), otp_module_1.OtpModule, legacy_link_module_1.LegacyLinkModule],
        providers: [
            auth_service_1.AuthService,
            auth_resolver_1.AuthResolver,
            token_service_1.TokenService,
            google_service_1.GoogleService,
            auth_throttle_service_1.AuthThrottleService,
            gql_auth_guard_1.GqlAuthGuard,
        ],
        exports: [token_service_1.TokenService, gql_auth_guard_1.GqlAuthGuard, auth_throttle_service_1.AuthThrottleService],
    })
], AuthModule);
//# sourceMappingURL=auth.module.js.map