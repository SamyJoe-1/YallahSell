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
exports.ShipmentTrackingResolver = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const app_exception_1 = require("../common/errors/app.exception");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const authz_service_1 = require("../authz/authz.service");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const qs_integration_models_1 = require("./qs-integration.models");
const qs_tracking_service_1 = require("./qs-tracking.service");
let ShipmentTrackingResolver = class ShipmentTrackingResolver {
    tracking;
    authz;
    scope;
    constructor(tracking, authz, scope) {
        this.tracking = tracking;
        this.authz = authz;
        this.scope = scope;
    }
    async viewer(me) {
        const sc = await this.scope
            .resolve(me.id, { all: 'orders.viewAll', agency: 'orders.viewAgency', self: 'orders.view' })
            .catch(() => ({ kind: 'self', id: me.id }));
        return {
            userId: me.id,
            viewAll: sc.kind === 'all',
            agencyIds: sc.kind === 'agency' ? sc.ids : null,
        };
    }
    async shipmentTracking(me, awb, orderId) {
        const v = await this.viewer(me);
        if (awb?.trim())
            return this.tracking.view(awb, v);
        if (orderId && /^\d+$/.test(orderId)) {
            return this.tracking.view(await this.tracking.awbForOrder(BigInt(orderId), v), v);
        }
        throw app_exception_1.AppException.validation('An AWB or an order id is required.');
    }
    async setOrderAwb(orderId, awb, me) {
        if (!/^\d+$/.test(orderId))
            throw app_exception_1.AppException.validation('Bad order id');
        return this.tracking.setAwb(BigInt(orderId), awb, me.id);
    }
    async refreshShipmentTracking(awb, me) {
        return this.tracking.refresh(awb, await this.viewer(me));
    }
};
exports.ShipmentTrackingResolver = ShipmentTrackingResolver;
__decorate([
    (0, graphql_1.Query)(() => qs_integration_models_1.ShipmentTrackingModel, {
        description: 'The stored status flow of an AWB. Served from our database; QS is called only when nothing is stored yet.',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('awb', { type: () => String, nullable: true })),
    __param(2, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], ShipmentTrackingResolver.prototype, "shipmentTracking", null);
__decorate([
    (0, graphql_1.Mutation)(() => String, {
        description: 'Correct the AWB of an order in DIP. Staff only (orders.awbEdit). Returns the saved AWB.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view', 'orders.awbEdit'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('awb')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object]),
    __metadata("design:returntype", Promise)
], ShipmentTrackingResolver.prototype, "setOrderAwb", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.ShipmentTrackingModel, {
        description: 'Pull the latest flow from QS. One call per AWB per minute.',
    }),
    __param(0, (0, graphql_1.Args)('awb')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ShipmentTrackingResolver.prototype, "refreshShipmentTracking", null);
exports.ShipmentTrackingResolver = ShipmentTrackingResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __metadata("design:paramtypes", [qs_tracking_service_1.QsTrackingService,
        authz_service_1.AuthzService,
        merchant_scope_service_1.MerchantScopeService])
], ShipmentTrackingResolver);
//# sourceMappingURL=qs-tracking.resolver.js.map