"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GqlAuthGuard = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const app_exception_1 = require("../../common/errors/app.exception");
const error_codes_1 = require("../../common/errors/error-codes");
const token_service_1 = require("../token.service");
let GqlAuthGuard = class GqlAuthGuard {
    tokens;
    constructor(tokens) {
        this.tokens = tokens;
    }
    async canActivate(context) {
        const req = graphql_1.GqlExecutionContext.create(context).getContext().req;
        const header = req.headers.authorization ?? '';
        const [scheme, token] = header.split(' ');
        if (scheme !== 'Bearer' || !token)
            throw app_exception_1.AppException.unauthenticated();
        const payload = await this.tokens.verifyAccess(token);
        const userId = BigInt(payload.sub);
        if (!(await this.tokens.isAccountActive(userId))) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.ACCOUNT_DISABLED, 'Your account is disabled. Contact support.');
        }
        req.user = {
            id: userId,
            roleId: payload.roleId ? BigInt(payload.roleId) : null,
        };
        return true;
    }
};
exports.GqlAuthGuard = GqlAuthGuard;
exports.GqlAuthGuard = GqlAuthGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [token_service_1.TokenService])
], GqlAuthGuard);
//# sourceMappingURL=gql-auth.guard.js.map