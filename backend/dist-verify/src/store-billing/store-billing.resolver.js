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
exports.StoreBillingResolver = exports.SetStorePlanInput = exports.StoreBillingModel = exports.StoreBillingChargeModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const store_billing_service_1 = require("./store-billing.service");
let StoreBillingChargeModel = class StoreBillingChargeModel {
    id;
    kind;
    plan;
    amount;
    orders;
    freeOrders;
    note;
    createdAt;
};
exports.StoreBillingChargeModel = StoreBillingChargeModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingChargeModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingChargeModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingChargeModel.prototype, "plan", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingChargeModel.prototype, "amount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreBillingChargeModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreBillingChargeModel.prototype, "freeOrders", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingChargeModel.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], StoreBillingChargeModel.prototype, "createdAt", void 0);
exports.StoreBillingChargeModel = StoreBillingChargeModel = __decorate([
    (0, graphql_1.ObjectType)('StoreBillingCharge')
], StoreBillingChargeModel);
let StoreBillingModel = class StoreBillingModel {
    plan;
    amount;
    rate;
    nextChargeAt;
    startedAt;
    freePerDay;
    todayOrders;
    todayFree;
    monthFees;
    totalFees;
    charges;
};
exports.StoreBillingModel = StoreBillingModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingModel.prototype, "plan", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingModel.prototype, "amount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingModel.prototype, "rate", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], StoreBillingModel.prototype, "nextChargeAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], StoreBillingModel.prototype, "startedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreBillingModel.prototype, "freePerDay", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreBillingModel.prototype, "todayOrders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreBillingModel.prototype, "todayFree", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingModel.prototype, "monthFees", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreBillingModel.prototype, "totalFees", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreBillingChargeModel]),
    __metadata("design:type", Array)
], StoreBillingModel.prototype, "charges", void 0);
exports.StoreBillingModel = StoreBillingModel = __decorate([
    (0, graphql_1.ObjectType)('StoreBilling')
], StoreBillingModel);
let SetStorePlanInput = class SetStorePlanInput {
    merchantId;
    plan;
    amount;
};
exports.SetStorePlanInput = SetStorePlanInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SetStorePlanInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(['per_order', 'monthly', 'default']),
    __metadata("design:type", String)
], SetStorePlanInput.prototype, "plan", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,6}(\.\d{1,2})?$/),
    __metadata("design:type", String)
], SetStorePlanInput.prototype, "amount", void 0);
exports.SetStorePlanInput = SetStorePlanInput = __decorate([
    (0, graphql_1.InputType)()
], SetStorePlanInput);
let StoreBillingResolver = class StoreBillingResolver {
    billing;
    authz;
    constructor(billing, authz) {
        this.billing = billing;
        this.authz = authz;
    }
    async storeBilling(merchantId, me) {
        let owner = me.id;
        if (merchantId && /^\d{1,15}$/.test(merchantId) && (await this.authz.hasAny(me.id, ['landing-pages.viewAll']))) {
            owner = BigInt(merchantId);
        }
        return this.billing.overview(owner);
    }
    async setStorePlan(input, me) {
        await this.billing.setPlan(BigInt(input.merchantId), input.plan === 'default' ? null : input.plan, input.amount ?? null, me.id);
        return true;
    }
};
exports.StoreBillingResolver = StoreBillingResolver;
__decorate([
    (0, graphql_1.Query)(() => StoreBillingModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)('merchantId', { type: () => String, nullable: true })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], StoreBillingResolver.prototype, "storeBilling", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.review'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SetStorePlanInput, Object]),
    __metadata("design:returntype", Promise)
], StoreBillingResolver.prototype, "setStorePlan", null);
exports.StoreBillingResolver = StoreBillingResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [store_billing_service_1.StoreBillingService,
        authz_service_1.AuthzService])
], StoreBillingResolver);
//# sourceMappingURL=store-billing.resolver.js.map