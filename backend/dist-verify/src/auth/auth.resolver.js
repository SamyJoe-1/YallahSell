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
exports.AuthResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const auth_service_1 = require("./auth.service");
const gql_auth_guard_1 = require("./guards/gql-auth.guard");
const current_user_decorator_1 = require("./decorators/current-user.decorator");
const auth_inputs_1 = require("./dto/auth.inputs");
const config_1 = require("@nestjs/config");
const auth_models_1 = require("./models/auth.models");
const ok = (message) => ({ ok: true, message });
let AuthResolver = class AuthResolver {
    auth;
    config;
    constructor(auth, config) {
        this.auth = auth;
        this.config = config;
    }
    authConfig() {
        return { googleClientId: this.config.get('google.clientId') ?? '' };
    }
    detectCountry(ctx) {
        const raw = ctx.req.headers['cf-ipcountry'];
        const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
        return {
            countryCode: /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' ? code : null,
        };
    }
    phoneCheck(input, ctx) {
        return this.auth.checkPhone(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    register(input, ctx) {
        return this.auth.register(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    async registerAdditionalInfo(input) {
        await this.auth.saveAdditionalInfo(input);
        return ok('Saved.');
    }
    async registerIdentity(input) {
        await this.auth.saveIdentity(input);
        return ok('Documents uploaded.');
    }
    async resendEmailOtp(input) {
        await this.auth.resendEmailOtp(input.registrationToken);
        return ok('A new code has been sent.');
    }
    verifyEmail(input, ctx) {
        return this.auth.verifyEmail(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    login(input, ctx) {
        return this.auth.login(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    verifyLoginOtp(input, ctx) {
        return this.auth.verifyLoginOtp(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    loginWithGoogle(input, ctx) {
        return this.auth.loginWithGoogle(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    async requestPasswordReset(input, ctx) {
        await this.auth.requestPasswordReset(input.email, (0, current_user_decorator_1.requestMeta)(ctx.req));
        return ok('If an account exists for that email, a reset code has been sent.');
    }
    verifyPasswordResetCode(input, ctx) {
        return this.auth.verifyPasswordResetCode(input.email, input.code, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    async resetPassword(input, ctx) {
        await this.auth.resetPassword(input, (0, current_user_decorator_1.requestMeta)(ctx.req));
        return ok('Password updated. You can sign in now.');
    }
    refreshToken(input, ctx) {
        return this.auth.refresh(input.refreshToken, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    redeemAccessLink(input, ctx) {
        return this.auth.redeemAccessLink(input.token, (0, current_user_decorator_1.requestMeta)(ctx.req));
    }
    async logout(input, ctx) {
        await this.auth.logout(input.refreshToken, (0, current_user_decorator_1.requestMeta)(ctx.req));
        return ok('Signed out.');
    }
    async logoutAll(user, ctx) {
        await this.auth.logoutAll(user.id, (0, current_user_decorator_1.requestMeta)(ctx.req));
        return ok('Signed out of all devices.');
    }
    async changeMyPassword(input, user, ctx) {
        await this.auth.changeMyPassword(user.id, input.oldPassword, input.newPassword, (0, current_user_decorator_1.requestMeta)(ctx.req));
        return ok('Password updated.');
    }
    async completeMyProfile(input, user) {
        await this.auth.completeProfile(user.id, input);
        return ok('Profile completed.');
    }
    async updateMyTimezone(input, user, ctx) {
        await this.auth.updateTimezone(user.id, input.timezone, (0, current_user_decorator_1.requestMeta)(ctx.req));
        return ok('Timezone updated.');
    }
    me(user) {
        return this.auth.me(user.id);
    }
    mySessions(user) {
        return this.auth.listSessions(user.id);
    }
    async revokeSession(user, sessionId) {
        await this.auth.revokeSession(user.id, sessionId);
        return ok('Session revoked.');
    }
};
exports.AuthResolver = AuthResolver;
__decorate([
    (0, graphql_1.Query)(() => auth_models_1.AuthConfig),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", auth_models_1.AuthConfig)
], AuthResolver.prototype, "authConfig", null);
__decorate([
    (0, graphql_1.Query)(() => auth_models_1.DetectedCountry),
    __param(0, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", auth_models_1.DetectedCountry)
], AuthResolver.prototype, "detectCountry", null);
__decorate([
    (0, graphql_1.Query)(() => auth_models_1.PhoneCheck),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.PhoneCheckInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "phoneCheck", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.RegisterResult),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.RegisterInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "register", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.AdditionalInfoInput]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "registerAdditionalInfo", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.IdentityInput]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "registerIdentity", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.ResendEmailOtpInput]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "resendEmailOtp", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.AuthPayload),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.VerifyEmailInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "verifyEmail", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.LoginResult),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.LoginInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "login", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.LoginResult),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.VerifyLoginOtpInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "verifyLoginOtp", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.AuthPayload),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.GoogleLoginInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "loginWithGoogle", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.RequestPasswordResetInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "requestPasswordReset", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.PasswordResetToken),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.VerifyPasswordResetCodeInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "verifyPasswordResetCode", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.ResetPasswordInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "resetPassword", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.AuthTokens),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.RefreshInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "refreshToken", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.AuthPayload),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.RedeemAccessLinkInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "redeemAccessLink", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.LogoutInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "logout", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "logoutAll", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __param(2, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.ChangeMyPasswordInput, Object, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "changeMyPassword", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.CompleteProfileInput, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "completeMyProfile", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __param(2, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [auth_inputs_1.UpdateUserTimezoneInput, Object, Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "updateMyTimezone", null);
__decorate([
    (0, graphql_1.Query)(() => auth_models_1.AuthUser),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "me", null);
__decorate([
    (0, graphql_1.Query)(() => [auth_models_1.SessionModel]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "mySessions", null);
__decorate([
    (0, graphql_1.Mutation)(() => auth_models_1.OkResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('sessionId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], AuthResolver.prototype, "revokeSession", null);
exports.AuthResolver = AuthResolver = __decorate([
    (0, graphql_1.Resolver)(),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        config_1.ConfigService])
], AuthResolver);
//# sourceMappingURL=auth.resolver.js.map