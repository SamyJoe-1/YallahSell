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
exports.LightfunnelsResolver = exports.ConnectLightfunnelsInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const integrations_models_1 = require("./integrations.models");
const lightfunnels_service_1 = require("./lightfunnels.service");
let ConnectLightfunnelsInput = class ConnectLightfunnelsInput {
    grant;
    storeName;
    countryId;
    market;
    feeProfileId;
    skuIds;
    userId;
};
exports.ConnectLightfunnelsInput = ConnectLightfunnelsInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(10, 64),
    __metadata("design:type", String)
], ConnectLightfunnelsInput.prototype, "grant", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], ConnectLightfunnelsInput.prototype, "storeName", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], ConnectLightfunnelsInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => integrations_models_1.IntegrationMarket),
    (0, class_validator_1.IsEnum)(integrations_models_1.IntegrationMarket),
    __metadata("design:type", String)
], ConnectLightfunnelsInput.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], ConnectLightfunnelsInput.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(5000),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], ConnectLightfunnelsInput.prototype, "skuIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], ConnectLightfunnelsInput.prototype, "userId", void 0);
exports.ConnectLightfunnelsInput = ConnectLightfunnelsInput = __decorate([
    (0, graphql_1.InputType)()
], ConnectLightfunnelsInput);
let LightfunnelsResolver = class LightfunnelsResolver {
    lightfunnels;
    constructor(lightfunnels) {
        this.lightfunnels = lightfunnels;
    }
    connectLightfunnels(me, input) {
        return this.lightfunnels.connect(input, me.id);
    }
};
exports.LightfunnelsResolver = LightfunnelsResolver;
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID, {
        description: 'Finish a Lightfunnels install: creates the connection and registers the order webhook with Lightfunnels. Returns the integration id.',
    }),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, ConnectLightfunnelsInput]),
    __metadata("design:returntype", Promise)
], LightfunnelsResolver.prototype, "connectLightfunnels", null);
exports.LightfunnelsResolver = LightfunnelsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [lightfunnels_service_1.LightfunnelsService])
], LightfunnelsResolver);
//# sourceMappingURL=lightfunnels.resolver.js.map