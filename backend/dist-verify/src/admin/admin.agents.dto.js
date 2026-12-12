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
exports.SetAgentPasswordInput = exports.UpdateAgentInput = exports.CreateAgentInput = exports.AdminAgentsArgs = exports.AdminAgentPageModel = exports.AdminAgentRowModel = exports.AGENT_PASSWORD_RULE = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const admin_args_1 = require("./admin.args");
const admin_models_1 = require("./admin.models");
const agent_team_1 = require("../authz/agent-team");
exports.AGENT_PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/;
const PASSWORD_MESSAGE = 'Password must be 8-128 characters and include upper, lower and a number.';
const PHONE_RULE = /^\+\d{6,20}$/;
const trim = ({ value }) => typeof value === 'string' ? value.trim() : value;
let AdminAgentRowModel = class AdminAgentRowModel {
    id;
    username;
    firstName;
    lastName;
    email;
    phone;
    avatar;
    countryCode;
    accountRoleKey;
    accountRoleName;
    status;
    active;
    createdAt;
    createdByLabel;
    isSelf;
};
exports.AdminAgentRowModel = AdminAgentRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "avatar", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "accountRoleKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "accountRoleName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminAgentRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminAgentRowModel.prototype, "createdByLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminAgentRowModel.prototype, "isSelf", void 0);
exports.AdminAgentRowModel = AdminAgentRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminAgentRow')
], AdminAgentRowModel);
let AdminAgentPageModel = class AdminAgentPageModel {
    rows;
    pageInfo;
};
exports.AdminAgentPageModel = AdminAgentPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminAgentRowModel]),
    __metadata("design:type", Array)
], AdminAgentPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], AdminAgentPageModel.prototype, "pageInfo", void 0);
exports.AdminAgentPageModel = AdminAgentPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminAgentPage')
], AdminAgentPageModel);
let AdminAgentsArgs = class AdminAgentsArgs extends admin_args_1.AdminListArgs {
    status;
    active;
    roleKey;
};
exports.AdminAgentsArgs = AdminAgentsArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminAgentsArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminAgentsArgs.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)([...agent_team_1.AGENT_TEAM_ROLE_KEYS]),
    __metadata("design:type", String)
], AdminAgentsArgs.prototype, "roleKey", void 0);
exports.AdminAgentsArgs = AdminAgentsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminAgentsArgs);
let CreateAgentInput = class CreateAgentInput {
    firstName;
    lastName;
    username;
    email;
    phone;
    countryCode;
    password;
    role;
};
exports.CreateAgentInput = CreateAgentInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.Matches)(PHONE_RULE, { message: 'Enter the phone number with its country code, e.g. +201001234567.' }),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)),
    (0, class_validator_1.Matches)(/^[A-Z]{2}$/, { message: 'Country must be a 2-letter code.' }),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(exports.AGENT_PASSWORD_RULE, { message: PASSWORD_MESSAGE }),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "password", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['agent', 'supervisor']),
    __metadata("design:type", String)
], CreateAgentInput.prototype, "role", void 0);
exports.CreateAgentInput = CreateAgentInput = __decorate([
    (0, graphql_1.InputType)()
], CreateAgentInput);
let UpdateAgentInput = class UpdateAgentInput {
    id;
    firstName;
    lastName;
    username;
    email;
    phone;
    countryCode;
};
exports.UpdateAgentInput = UpdateAgentInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsEmail)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.Matches)(PHONE_RULE, { message: 'Enter the phone number with its country code, e.g. +201001234567.' }),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)),
    (0, class_validator_1.Matches)(/^[A-Z]{2}$/, { message: 'Country must be a 2-letter code.' }),
    __metadata("design:type", String)
], UpdateAgentInput.prototype, "countryCode", void 0);
exports.UpdateAgentInput = UpdateAgentInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateAgentInput);
let SetAgentPasswordInput = class SetAgentPasswordInput {
    id;
    newPassword;
};
exports.SetAgentPasswordInput = SetAgentPasswordInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], SetAgentPasswordInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(exports.AGENT_PASSWORD_RULE, { message: PASSWORD_MESSAGE }),
    __metadata("design:type", String)
], SetAgentPasswordInput.prototype, "newPassword", void 0);
exports.SetAgentPasswordInput = SetAgentPasswordInput = __decorate([
    (0, graphql_1.InputType)()
], SetAgentPasswordInput);
//# sourceMappingURL=admin.agents.dto.js.map