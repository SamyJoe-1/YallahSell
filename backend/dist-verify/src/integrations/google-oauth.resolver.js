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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GoogleOAuthResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const google_oauth_service_1 = require("./google-oauth.service");
let GoogleAccountModel = class GoogleAccountModel {
    id;
    email;
    lastUsedAt;
};
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], GoogleAccountModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], GoogleAccountModel.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], GoogleAccountModel.prototype, "lastUsedAt", void 0);
GoogleAccountModel = __decorate([
    (0, graphql_1.ObjectType)('GoogleAccount')
], GoogleAccountModel);
let GoogleOAuthResolver = class GoogleOAuthResolver {
    oauth;
    constructor(oauth) {
        this.oauth = oauth;
    }
    googleAccounts(me) {
        return this.oauth.listAccounts(me.id);
    }
    googleAuthorizeUrl(me, returnTo) {
        return this.oauth.authorizeUrl(me.id, typeof returnTo === 'string' ? returnTo.slice(0, 300) : null);
    }
    disconnectGoogleAccount(me, id) {
        return this.oauth.disconnect(me.id, BigInt(id));
    }
};
exports.GoogleOAuthResolver = GoogleOAuthResolver;
__decorate([
    (0, graphql_1.Query)(() => [GoogleAccountModel]),
    (0, permissions_decorator_1.Permissions)('integrations.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], GoogleOAuthResolver.prototype, "googleAccounts", null);
__decorate([
    (0, graphql_1.Query)(() => String, {
        description: 'A ready Google consent URL. Navigate the browser to it; Google redirects back to /integrations/google/callback which stores the grant and bounces to `returnTo`.',
    }),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('returnTo', { type: () => String, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", String)
], GoogleOAuthResolver.prototype, "googleAuthorizeUrl", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], GoogleOAuthResolver.prototype, "disconnectGoogleAccount", null);
exports.GoogleOAuthResolver = GoogleOAuthResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [google_oauth_service_1.GoogleOAuthService])
], GoogleOAuthResolver);
//# sourceMappingURL=google-oauth.resolver.js.map