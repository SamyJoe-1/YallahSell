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
exports.UpdateAgencyMerchantInput = exports.CreateAgencyMerchantInput = exports.AgencyMerchantsArgs = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const admin_args_1 = require("../admin/admin.args");
const admin_agents_dto_1 = require("../admin/admin.agents.dto");
const trim = ({ value }) => typeof value === 'string' ? value.trim() : value;
const PHONE_RULE = /^\+\d{6,20}$/;
const PASSWORD_MESSAGE = 'Password must be 8-128 characters and include upper, lower and a number.';
let AgencyMerchantsArgs = class AgencyMerchantsArgs extends admin_args_1.AdminListArgs {
    active;
};
exports.AgencyMerchantsArgs = AgencyMerchantsArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AgencyMerchantsArgs.prototype, "active", void 0);
exports.AgencyMerchantsArgs = AgencyMerchantsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AgencyMerchantsArgs);
let CreateAgencyMerchantInput = class CreateAgencyMerchantInput {
    firstName;
    lastName;
    username;
    email;
    phone;
    countryCode;
    password;
};
exports.CreateAgencyMerchantInput = CreateAgencyMerchantInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.Matches)(PHONE_RULE, { message: 'Enter the phone number with its country code, e.g. +201001234567.' }),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)),
    (0, class_validator_1.Matches)(/^[A-Z]{2}$/, { message: 'Country must be a 2-letter code.' }),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(admin_agents_dto_1.AGENT_PASSWORD_RULE, { message: PASSWORD_MESSAGE }),
    __metadata("design:type", String)
], CreateAgencyMerchantInput.prototype, "password", void 0);
exports.CreateAgencyMerchantInput = CreateAgencyMerchantInput = __decorate([
    (0, graphql_1.InputType)()
], CreateAgencyMerchantInput);
let UpdateAgencyMerchantInput = class UpdateAgencyMerchantInput {
    id;
    firstName;
    lastName;
    username;
    phone;
    countryCode;
};
exports.UpdateAgencyMerchantInput = UpdateAgencyMerchantInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], UpdateAgencyMerchantInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UpdateAgencyMerchantInput.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UpdateAgencyMerchantInput.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], UpdateAgencyMerchantInput.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.Matches)(PHONE_RULE, { message: 'Enter the phone number with its country code, e.g. +201001234567.' }),
    __metadata("design:type", String)
], UpdateAgencyMerchantInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)),
    (0, class_validator_1.Matches)(/^[A-Z]{2}$/, { message: 'Country must be a 2-letter code.' }),
    __metadata("design:type", String)
], UpdateAgencyMerchantInput.prototype, "countryCode", void 0);
exports.UpdateAgencyMerchantInput = UpdateAgencyMerchantInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateAgencyMerchantInput);
//# sourceMappingURL=agency-merchants.dto.js.map