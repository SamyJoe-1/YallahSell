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
exports.SubscriptionsResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const app_exception_1 = require("../common/errors/app.exception");
const subscriptions_service_1 = require("./subscriptions.service");
const subscriptions_models_1 = require("./subscriptions.models");
const idOf = (raw) => {
    if (!/^[1-9]\d{0,17}$/.test(raw))
        throw app_exception_1.AppException.notFound('That subscription does not exist.');
    return BigInt(raw);
};
let SubscriptionsResolver = class SubscriptionsResolver {
    subs;
    constructor(subs) {
        this.subs = subs;
    }
    agencySubscriptions(args) {
        return this.subs.list(args);
    }
    agencySubscriptionHistory(subscriptionId, page, perPage) {
        return this.subs.history(idOf(subscriptionId), page, perPage, null);
    }
    saveAgencySubscription(input, me) {
        return this.subs.save(input, me.id);
    }
    closeAgencySubscription(id, note, me) {
        return this.subs.close(idOf(id), note ?? null, me.id);
    }
    decideSubscriptionCharge(input, me) {
        return this.subs.decide(input, me.id);
    }
    recordSubscriptionPayment(subscriptionId, note, newExpiresAt, me) {
        return this.subs.recordPayment(idOf(subscriptionId), note ?? null, newExpiresAt ?? null, me.id);
    }
    mySubscription(me) {
        return this.subs.mine(me.id);
    }
    async mySubscriptionHistory(page, perPage, me) {
        const cur = await this.subs.mine(me.id);
        if (!cur)
            return { rows: [], total: 0 };
        return this.subs.history(BigInt(cur.id), page, perPage, me.id);
    }
    submitSubscriptionPayment(input, me) {
        return this.subs.submit(me.id, input);
    }
};
exports.SubscriptionsResolver = SubscriptionsResolver;
__decorate([
    (0, graphql_1.Query)(() => subscriptions_models_1.AgencySubscriptionPage),
    (0, permissions_decorator_1.Permissions)('subscriptions.manage'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [subscriptions_models_1.AgencySubscriptionsArgs]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "agencySubscriptions", null);
__decorate([
    (0, graphql_1.Query)(() => subscriptions_models_1.SubscriptionChargePage),
    (0, permissions_decorator_1.Permissions)('subscriptions.manage'),
    __param(0, (0, graphql_1.Args)('subscriptionId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('page', { type: () => graphql_1.Int, defaultValue: 1 })),
    __param(2, (0, graphql_1.Args)('perPage', { type: () => graphql_1.Int, defaultValue: 25 })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Number]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "agencySubscriptionHistory", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('subscriptions.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [subscriptions_models_1.SaveAgencySubscriptionInput, Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "saveAgencySubscription", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('subscriptions.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('note', { type: () => String, nullable: true })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "closeAgencySubscription", null);
__decorate([
    (0, graphql_1.Mutation)(() => subscriptions_models_1.SubscriptionChargeModel),
    (0, permissions_decorator_1.Permissions)('subscriptions.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [subscriptions_models_1.DecideSubscriptionChargeInput, Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "decideSubscriptionCharge", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('subscriptions.manage'),
    __param(0, (0, graphql_1.Args)('subscriptionId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('note', { type: () => String, nullable: true })),
    __param(2, (0, graphql_1.Args)('newExpiresAt', { type: () => String, nullable: true })),
    __param(3, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object, Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "recordSubscriptionPayment", null);
__decorate([
    (0, graphql_1.Query)(() => subscriptions_models_1.AgencySubscriptionModel, { nullable: true }),
    (0, permissions_decorator_1.Permissions)('subscriptions.viewOwn'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "mySubscription", null);
__decorate([
    (0, graphql_1.Query)(() => subscriptions_models_1.SubscriptionChargePage),
    (0, permissions_decorator_1.Permissions)('subscriptions.viewOwn'),
    __param(0, (0, graphql_1.Args)('page', { type: () => graphql_1.Int, defaultValue: 1 })),
    __param(1, (0, graphql_1.Args)('perPage', { type: () => graphql_1.Int, defaultValue: 25 })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number, Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "mySubscriptionHistory", null);
__decorate([
    (0, graphql_1.Mutation)(() => subscriptions_models_1.SubscriptionChargeModel),
    (0, permissions_decorator_1.Permissions)('subscriptions.pay'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [subscriptions_models_1.SubmitSubscriptionPaymentInput, Object]),
    __metadata("design:returntype", Promise)
], SubscriptionsResolver.prototype, "submitSubscriptionPayment", null);
exports.SubscriptionsResolver = SubscriptionsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [subscriptions_service_1.SubscriptionsService])
], SubscriptionsResolver);
//# sourceMappingURL=subscriptions.resolver.js.map