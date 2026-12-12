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
exports.PhoneCheck = exports.AuthConfig = exports.DetectedCountry = exports.PasswordResetToken = exports.OkResult = exports.SessionModel = exports.RegisterResult = exports.LoginResult = exports.AuthPayload = exports.AuthTokens = exports.AuthUser = void 0;
const graphql_1 = require("@nestjs/graphql");
const client_1 = require("@prisma/client");
(0, graphql_1.registerEnumType)(client_1.IdentityType, { name: 'IdentityType' });
let AuthUser = class AuthUser {
    id;
    username;
    firstName;
    lastName;
    email;
    emailVerified;
    phone;
    countryCode;
    timezone;
    status;
    twoFactorEmail;
    avatar;
    roleKey;
    permissions;
    createdAt;
};
exports.AuthUser = AuthUser;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AuthUser.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthUser.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthUser.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthUser.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthUser.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AuthUser.prototype, "emailVerified", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AuthUser.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AuthUser.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthUser.prototype, "timezone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthUser.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AuthUser.prototype, "twoFactorEmail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AuthUser.prototype, "avatar", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AuthUser.prototype, "roleKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], AuthUser.prototype, "permissions", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], AuthUser.prototype, "createdAt", void 0);
exports.AuthUser = AuthUser = __decorate([
    (0, graphql_1.ObjectType)()
], AuthUser);
let AuthTokens = class AuthTokens {
    accessToken;
    refreshToken;
    accessExpiresIn;
    refreshExpiresAt;
};
exports.AuthTokens = AuthTokens;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthTokens.prototype, "accessToken", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthTokens.prototype, "refreshToken", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthTokens.prototype, "accessExpiresIn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", Date)
], AuthTokens.prototype, "refreshExpiresAt", void 0);
exports.AuthTokens = AuthTokens = __decorate([
    (0, graphql_1.ObjectType)()
], AuthTokens);
let AuthPayload = class AuthPayload {
    user;
    tokens;
    legacyLoginUrl;
};
exports.AuthPayload = AuthPayload;
__decorate([
    (0, graphql_1.Field)(() => AuthUser),
    __metadata("design:type", AuthUser)
], AuthPayload.prototype, "user", void 0);
__decorate([
    (0, graphql_1.Field)(() => AuthTokens),
    __metadata("design:type", AuthTokens)
], AuthPayload.prototype, "tokens", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AuthPayload.prototype, "legacyLoginUrl", void 0);
exports.AuthPayload = AuthPayload = __decorate([
    (0, graphql_1.ObjectType)()
], AuthPayload);
let LoginResult = class LoginResult {
    status;
    payload;
    challengeToken;
    otpTarget;
};
exports.LoginResult = LoginResult;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LoginResult.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => AuthPayload, { nullable: true }),
    __metadata("design:type", AuthPayload)
], LoginResult.prototype, "payload", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], LoginResult.prototype, "challengeToken", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], LoginResult.prototype, "otpTarget", void 0);
exports.LoginResult = LoginResult = __decorate([
    (0, graphql_1.ObjectType)()
], LoginResult);
let RegisterResult = class RegisterResult {
    userId;
    email;
    registrationToken;
    nextStep;
    payload;
};
exports.RegisterResult = RegisterResult;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], RegisterResult.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RegisterResult.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RegisterResult.prototype, "registrationToken", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RegisterResult.prototype, "nextStep", void 0);
__decorate([
    (0, graphql_1.Field)(() => AuthPayload, { nullable: true }),
    __metadata("design:type", AuthPayload)
], RegisterResult.prototype, "payload", void 0);
exports.RegisterResult = RegisterResult = __decorate([
    (0, graphql_1.ObjectType)()
], RegisterResult);
let SessionModel = class SessionModel {
    id;
    ip;
    userAgent;
    deviceLabel;
    current;
    lastUsedAt;
    createdAt;
    expiresAt;
};
exports.SessionModel = SessionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], SessionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SessionModel.prototype, "ip", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SessionModel.prototype, "userAgent", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SessionModel.prototype, "deviceLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SessionModel.prototype, "current", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], SessionModel.prototype, "lastUsedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], SessionModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], SessionModel.prototype, "expiresAt", void 0);
exports.SessionModel = SessionModel = __decorate([
    (0, graphql_1.ObjectType)()
], SessionModel);
let OkResult = class OkResult {
    ok;
    message;
};
exports.OkResult = OkResult;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OkResult.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], OkResult.prototype, "message", void 0);
exports.OkResult = OkResult = __decorate([
    (0, graphql_1.ObjectType)()
], OkResult);
let PasswordResetToken = class PasswordResetToken {
    resetToken;
};
exports.PasswordResetToken = PasswordResetToken;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PasswordResetToken.prototype, "resetToken", void 0);
exports.PasswordResetToken = PasswordResetToken = __decorate([
    (0, graphql_1.ObjectType)()
], PasswordResetToken);
let DetectedCountry = class DetectedCountry {
    countryCode;
};
exports.DetectedCountry = DetectedCountry;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], DetectedCountry.prototype, "countryCode", void 0);
exports.DetectedCountry = DetectedCountry = __decorate([
    (0, graphql_1.ObjectType)()
], DetectedCountry);
let AuthConfig = class AuthConfig {
    googleClientId;
};
exports.AuthConfig = AuthConfig;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AuthConfig.prototype, "googleClientId", void 0);
exports.AuthConfig = AuthConfig = __decorate([
    (0, graphql_1.ObjectType)()
], AuthConfig);
let PhoneCheck = class PhoneCheck {
    ok;
    e164;
    callingCode;
    nationalNumber;
    country;
    type;
    dialCodeSwitched;
    reason;
    message;
};
exports.PhoneCheck = PhoneCheck;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], PhoneCheck.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "e164", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "callingCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "nationalNumber", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "country", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], PhoneCheck.prototype, "dialCodeSwitched", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PhoneCheck.prototype, "message", void 0);
exports.PhoneCheck = PhoneCheck = __decorate([
    (0, graphql_1.ObjectType)()
], PhoneCheck);
//# sourceMappingURL=auth.models.js.map