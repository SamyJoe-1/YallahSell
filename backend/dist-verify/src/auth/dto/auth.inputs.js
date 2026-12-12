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
exports.PhoneCheckInput = exports.UpdateUserTimezoneInput = exports.CompleteProfileInput = exports.RedeemAccessLinkInput = exports.AdminSetUserPasswordInput = exports.ChangeMyPasswordInput = exports.LogoutInput = exports.RefreshInput = exports.ResetPasswordInput = exports.VerifyPasswordResetCodeInput = exports.RequestPasswordResetInput = exports.GoogleLoginInput = exports.VerifyLoginOtpInput = exports.LoginInput = exports.ResendEmailOtpInput = exports.VerifyEmailInput = exports.IdentityInput = exports.AdditionalInfoInput = exports.RegisterInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const client_1 = require("@prisma/client");
const class_validator_1 = require("class-validator");
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
let RegisterInput = class RegisterInput {
    firstName;
    lastName;
    countryCode;
    phone;
    phoneDialCode;
    email;
    password;
    acceptTerms;
    ref;
};
exports.RegisterInput = RegisterInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], RegisterInput.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], RegisterInput.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/^[A-Za-z]{2}$/, { message: 'countryCode must be ISO-3166 alpha-2' }),
    __metadata("design:type", String)
], RegisterInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/^\+?[0-9]{4,20}$/, { message: 'phone must be a valid number' }),
    __metadata("design:type", String)
], RegisterInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' }),
    __metadata("design:type", String)
], RegisterInput.prototype, "phoneDialCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], RegisterInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(PASSWORD_RULE, {
        message: 'Password must be at least 8 characters and include upper, lower and a number.',
    }),
    __metadata("design:type", String)
], RegisterInput.prototype, "password", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], RegisterInput.prototype, "acceptTerms", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], RegisterInput.prototype, "ref", void 0);
exports.RegisterInput = RegisterInput = __decorate([
    (0, graphql_1.InputType)()
], RegisterInput);
let AdditionalInfoInput = class AdditionalInfoInput {
    registrationToken;
    storeName;
    dropshippingExperience;
    mainConcern;
};
exports.AdditionalInfoInput = AdditionalInfoInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AdditionalInfoInput.prototype, "registrationToken", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], AdditionalInfoInput.prototype, "storeName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], AdditionalInfoInput.prototype, "dropshippingExperience", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.MaxLength)(2000),
    __metadata("design:type", String)
], AdditionalInfoInput.prototype, "mainConcern", void 0);
exports.AdditionalInfoInput = AdditionalInfoInput = __decorate([
    (0, graphql_1.InputType)()
], AdditionalInfoInput);
let IdentityInput = class IdentityInput {
    registrationToken;
    type;
    frontBase64;
    backBase64;
    selfieBase64;
};
exports.IdentityInput = IdentityInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], IdentityInput.prototype, "registrationToken", void 0);
__decorate([
    (0, graphql_1.Field)(() => client_1.IdentityType),
    (0, class_validator_1.IsEnum)(client_1.IdentityType),
    __metadata("design:type", String)
], IdentityInput.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], IdentityInput.prototype, "frontBase64", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], IdentityInput.prototype, "backBase64", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], IdentityInput.prototype, "selfieBase64", void 0);
exports.IdentityInput = IdentityInput = __decorate([
    (0, graphql_1.InputType)()
], IdentityInput);
let VerifyEmailInput = class VerifyEmailInput {
    registrationToken;
    code;
};
exports.VerifyEmailInput = VerifyEmailInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], VerifyEmailInput.prototype, "registrationToken", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(4, 8),
    __metadata("design:type", String)
], VerifyEmailInput.prototype, "code", void 0);
exports.VerifyEmailInput = VerifyEmailInput = __decorate([
    (0, graphql_1.InputType)()
], VerifyEmailInput);
let ResendEmailOtpInput = class ResendEmailOtpInput {
    registrationToken;
};
exports.ResendEmailOtpInput = ResendEmailOtpInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ResendEmailOtpInput.prototype, "registrationToken", void 0);
exports.ResendEmailOtpInput = ResendEmailOtpInput = __decorate([
    (0, graphql_1.InputType)()
], ResendEmailOtpInput);
let LoginInput = class LoginInput {
    identifier;
    password;
};
exports.LoginInput = LoginInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], LoginInput.prototype, "identifier", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    __metadata("design:type", String)
], LoginInput.prototype, "password", void 0);
exports.LoginInput = LoginInput = __decorate([
    (0, graphql_1.InputType)()
], LoginInput);
let VerifyLoginOtpInput = class VerifyLoginOtpInput {
    challengeToken;
    code;
};
exports.VerifyLoginOtpInput = VerifyLoginOtpInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], VerifyLoginOtpInput.prototype, "challengeToken", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(4, 8),
    __metadata("design:type", String)
], VerifyLoginOtpInput.prototype, "code", void 0);
exports.VerifyLoginOtpInput = VerifyLoginOtpInput = __decorate([
    (0, graphql_1.InputType)()
], VerifyLoginOtpInput);
let GoogleLoginInput = class GoogleLoginInput {
    idToken;
};
exports.GoogleLoginInput = GoogleLoginInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], GoogleLoginInput.prototype, "idToken", void 0);
exports.GoogleLoginInput = GoogleLoginInput = __decorate([
    (0, graphql_1.InputType)()
], GoogleLoginInput);
let RequestPasswordResetInput = class RequestPasswordResetInput {
    email;
};
exports.RequestPasswordResetInput = RequestPasswordResetInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], RequestPasswordResetInput.prototype, "email", void 0);
exports.RequestPasswordResetInput = RequestPasswordResetInput = __decorate([
    (0, graphql_1.InputType)()
], RequestPasswordResetInput);
let VerifyPasswordResetCodeInput = class VerifyPasswordResetCodeInput {
    email;
    code;
};
exports.VerifyPasswordResetCodeInput = VerifyPasswordResetCodeInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], VerifyPasswordResetCodeInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(4, 8),
    __metadata("design:type", String)
], VerifyPasswordResetCodeInput.prototype, "code", void 0);
exports.VerifyPasswordResetCodeInput = VerifyPasswordResetCodeInput = __decorate([
    (0, graphql_1.InputType)()
], VerifyPasswordResetCodeInput);
let ResetPasswordInput = class ResetPasswordInput {
    resetToken;
    newPassword;
};
exports.ResetPasswordInput = ResetPasswordInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ResetPasswordInput.prototype, "resetToken", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(PASSWORD_RULE, {
        message: 'Password must be at least 8 characters and include upper, lower and a number.',
    }),
    __metadata("design:type", String)
], ResetPasswordInput.prototype, "newPassword", void 0);
exports.ResetPasswordInput = ResetPasswordInput = __decorate([
    (0, graphql_1.InputType)()
], ResetPasswordInput);
let RefreshInput = class RefreshInput {
    refreshToken;
};
exports.RefreshInput = RefreshInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RefreshInput.prototype, "refreshToken", void 0);
exports.RefreshInput = RefreshInput = __decorate([
    (0, graphql_1.InputType)()
], RefreshInput);
let LogoutInput = class LogoutInput {
    refreshToken;
};
exports.LogoutInput = LogoutInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], LogoutInput.prototype, "refreshToken", void 0);
exports.LogoutInput = LogoutInput = __decorate([
    (0, graphql_1.InputType)()
], LogoutInput);
let ChangeMyPasswordInput = class ChangeMyPasswordInput {
    oldPassword;
    newPassword;
};
exports.ChangeMyPasswordInput = ChangeMyPasswordInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ChangeMyPasswordInput.prototype, "oldPassword", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(PASSWORD_RULE, {
        message: 'Password must be at least 8 characters and include upper, lower and a number.',
    }),
    __metadata("design:type", String)
], ChangeMyPasswordInput.prototype, "newPassword", void 0);
exports.ChangeMyPasswordInput = ChangeMyPasswordInput = __decorate([
    (0, graphql_1.InputType)()
], ChangeMyPasswordInput);
let AdminSetUserPasswordInput = class AdminSetUserPasswordInput {
    userId;
    newPassword;
};
exports.AdminSetUserPasswordInput = AdminSetUserPasswordInput;
__decorate([
    (0, graphql_1.Field)(() => String),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AdminSetUserPasswordInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(PASSWORD_RULE, {
        message: 'Password must be at least 8 characters and include upper, lower and a number.',
    }),
    __metadata("design:type", String)
], AdminSetUserPasswordInput.prototype, "newPassword", void 0);
exports.AdminSetUserPasswordInput = AdminSetUserPasswordInput = __decorate([
    (0, graphql_1.InputType)()
], AdminSetUserPasswordInput);
let RedeemAccessLinkInput = class RedeemAccessLinkInput {
    token;
};
exports.RedeemAccessLinkInput = RedeemAccessLinkInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(64, 64),
    __metadata("design:type", String)
], RedeemAccessLinkInput.prototype, "token", void 0);
exports.RedeemAccessLinkInput = RedeemAccessLinkInput = __decorate([
    (0, graphql_1.InputType)()
], RedeemAccessLinkInput);
let CompleteProfileInput = class CompleteProfileInput {
    countryCode;
    phone;
    phoneDialCode;
};
exports.CompleteProfileInput = CompleteProfileInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/^[A-Za-z]{2}$/, { message: 'countryCode must be ISO-3166 alpha-2' }),
    __metadata("design:type", String)
], CompleteProfileInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.Matches)(/^\+?[0-9]{4,20}$/, { message: 'phone must be a valid number' }),
    __metadata("design:type", String)
], CompleteProfileInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' }),
    __metadata("design:type", String)
], CompleteProfileInput.prototype, "phoneDialCode", void 0);
exports.CompleteProfileInput = CompleteProfileInput = __decorate([
    (0, graphql_1.InputType)()
], CompleteProfileInput);
let UpdateUserTimezoneInput = class UpdateUserTimezoneInput {
    timezone;
};
exports.UpdateUserTimezoneInput = UpdateUserTimezoneInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], UpdateUserTimezoneInput.prototype, "timezone", void 0);
exports.UpdateUserTimezoneInput = UpdateUserTimezoneInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateUserTimezoneInput);
let PhoneCheckInput = class PhoneCheckInput {
    phone;
    dialCode;
    countryCode;
};
exports.PhoneCheckInput = PhoneCheckInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], PhoneCheckInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[0-9]{1,4}$/, { message: 'dialCode must be 1-4 digits' }),
    __metadata("design:type", String)
], PhoneCheckInput.prototype, "dialCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[A-Za-z]{2}$/, { message: 'countryCode must be ISO-3166 alpha-2' }),
    __metadata("design:type", String)
], PhoneCheckInput.prototype, "countryCode", void 0);
exports.PhoneCheckInput = PhoneCheckInput = __decorate([
    (0, graphql_1.InputType)()
], PhoneCheckInput);
//# sourceMappingURL=auth.inputs.js.map