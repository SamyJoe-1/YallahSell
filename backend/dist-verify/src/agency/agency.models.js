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
exports.AgencyMembersInput = exports.AgencySettingsInput = exports.AgencyContactModel = exports.AgencyBrandingModel = exports.AgencyOptionModel = exports.AgencyAttachResult = exports.AgencyMemberPage = exports.AgencyMemberModel = exports.AgencyProfileModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
let AgencyProfileModel = class AgencyProfileModel {
    userId;
    isAgency;
    active;
    billingOnAgency;
    logoPath;
    contactDial;
    contactPhone;
    memberCount;
    code;
    maxMembers;
};
exports.AgencyProfileModel = AgencyProfileModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgencyProfileModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AgencyProfileModel.prototype, "isAgency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AgencyProfileModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AgencyProfileModel.prototype, "billingOnAgency", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyProfileModel.prototype, "logoPath", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyProfileModel.prototype, "contactDial", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyProfileModel.prototype, "contactPhone", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgencyProfileModel.prototype, "memberCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyProfileModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgencyProfileModel.prototype, "maxMembers", void 0);
exports.AgencyProfileModel = AgencyProfileModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyProfileModel);
let AgencyMemberModel = class AgencyMemberModel {
    id;
    name;
    email;
    phone;
};
exports.AgencyMemberModel = AgencyMemberModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgencyMemberModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencyMemberModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencyMemberModel.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyMemberModel.prototype, "phone", void 0);
exports.AgencyMemberModel = AgencyMemberModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyMemberModel);
let AgencyMemberPage = class AgencyMemberPage {
    items;
    total;
};
exports.AgencyMemberPage = AgencyMemberPage;
__decorate([
    (0, graphql_1.Field)(() => [AgencyMemberModel]),
    __metadata("design:type", Array)
], AgencyMemberPage.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgencyMemberPage.prototype, "total", void 0);
exports.AgencyMemberPage = AgencyMemberPage = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyMemberPage);
let AgencyAttachResult = class AgencyAttachResult {
    changed;
    skipped;
};
exports.AgencyAttachResult = AgencyAttachResult;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgencyAttachResult.prototype, "changed", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], AgencyAttachResult.prototype, "skipped", void 0);
exports.AgencyAttachResult = AgencyAttachResult = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyAttachResult);
let AgencyOptionModel = class AgencyOptionModel {
    id;
    label;
};
exports.AgencyOptionModel = AgencyOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgencyOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencyOptionModel.prototype, "label", void 0);
exports.AgencyOptionModel = AgencyOptionModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyOptionModel);
let AgencyBrandingModel = class AgencyBrandingModel {
    name;
    logoUrl;
};
exports.AgencyBrandingModel = AgencyBrandingModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencyBrandingModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyBrandingModel.prototype, "logoUrl", void 0);
exports.AgencyBrandingModel = AgencyBrandingModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyBrandingModel);
let AgencyContactModel = class AgencyContactModel {
    name;
    dial;
    phone;
};
exports.AgencyContactModel = AgencyContactModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencyContactModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyContactModel.prototype, "dial", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencyContactModel.prototype, "phone", void 0);
exports.AgencyContactModel = AgencyContactModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgencyContactModel);
let AgencySettingsInput = class AgencySettingsInput {
    userId;
    billingOnAgency;
    logoPath;
    contactDial;
    contactPhone;
};
exports.AgencySettingsInput = AgencySettingsInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AgencySettingsInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AgencySettingsInput.prototype, "billingOnAgency", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    (0, class_validator_1.Matches)(/^\/uploads\/agency-logos\/[A-Za-z0-9._-]+$/, { message: 'Invalid logo path.' }),
    __metadata("design:type", Object)
], AgencySettingsInput.prototype, "logoPath", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\+?\d{1,6}$/, { message: 'Invalid dial code.' }),
    __metadata("design:type", Object)
], AgencySettingsInput.prototype, "contactDial", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{4,20}$/, { message: 'Phone must be 4–20 digits.' }),
    __metadata("design:type", Object)
], AgencySettingsInput.prototype, "contactPhone", void 0);
exports.AgencySettingsInput = AgencySettingsInput = __decorate([
    (0, graphql_1.InputType)()
], AgencySettingsInput);
let AgencyMembersInput = class AgencyMembersInput {
    agencyId;
    userIds;
};
exports.AgencyMembersInput = AgencyMembersInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AgencyMembersInput.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.Matches)(/^\d{1,18}$/, { each: true }),
    __metadata("design:type", Array)
], AgencyMembersInput.prototype, "userIds", void 0);
exports.AgencyMembersInput = AgencyMembersInput = __decorate([
    (0, graphql_1.InputType)()
], AgencyMembersInput);
//# sourceMappingURL=agency.models.js.map