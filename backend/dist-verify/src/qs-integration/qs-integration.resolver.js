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
exports.QsIntegrationResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const app_exception_1 = require("../common/errors/app.exception");
const authz_service_1 = require("../authz/authz.service");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const qs_order_mover_1 = require("./qs-order-mover");
const qs_admin_service_1 = require("./qs-admin.service");
const qs_account_service_1 = require("./qs-account.service");
const qs_webhook_service_1 = require("./qs-webhook.service");
const config_1 = require("@nestjs/config");
const qs_cron_service_1 = require("./qs-cron.service");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_shipment_service_1 = require("./qs-shipment.service");
const qs_integration_models_1 = require("./qs-integration.models");
const ACCESS = 'qs-integration.access';
const CONNECTION = 'qs-integration.connection';
const CRON = 'qs-integration.cron';
let QsIntegrationResolver = class QsIntegrationResolver {
    settings;
    shipments;
    admin;
    cron;
    mover;
    authz;
    accounts;
    webhooks;
    config;
    constructor(settings, shipments, admin, cron, mover, authz, accounts, webhooks, config) {
        this.settings = settings;
        this.shipments = shipments;
        this.admin = admin;
        this.cron = cron;
        this.mover = mover;
        this.authz = authz;
        this.accounts = accounts;
        this.webhooks = webhooks;
        this.config = config;
    }
    async need(me, key) {
        if (!(await this.authz.hasAll(me.id, [key]))) {
            throw app_exception_1.AppException.forbidden('You do not have permission to change this.');
        }
    }
    async model(s, me) {
        const [canEditConnection, canEditCron] = await Promise.all([
            this.authz.hasAll(me.id, [CONNECTION]),
            this.authz.hasAll(me.id, [CRON]),
        ]);
        return {
            enabled: s.enabled,
            integrated: this.mover.wired,
            canEditConnection,
            canEditCron,
            hasWebhook: await this.webhooks.hasToken(),
            cronEnabled: s.cronEnabled,
            cronIntervalMin: s.cronIntervalMin,
            maxPushAttempts: s.maxPushAttempts,
            systemActorId: s.systemActorId === null ? null : s.systemActorId.toString(),
            deliveredCodes: s.statusMap?.delivered ?? [],
            returnedCodes: s.statusMap?.returned ?? [],
            cancelledCodes: s.statusMap?.cancelled ?? [],
            lastCronAt: s.lastCronAt,
            lastCronSummary: s.lastCronSummary,
        };
    }
    async qsSettings(me) {
        return this.model(await this.settings.get(), me);
    }
    async qsSaveSettings(i, me) {
        const touchesConnection = i.systemActorId !== undefined;
        const touchesCron = i.cronEnabled !== undefined ||
            i.cronIntervalMin !== undefined ||
            i.maxPushAttempts !== undefined ||
            i.deliveredCodes !== undefined ||
            i.returnedCodes !== undefined ||
            i.cancelledCodes !== undefined;
        if (touchesConnection)
            await this.need(me, CONNECTION);
        if (touchesCron)
            await this.need(me, CRON);
        const touchesMap = i.deliveredCodes !== undefined ||
            i.returnedCodes !== undefined ||
            i.cancelledCodes !== undefined;
        const cur = touchesMap ? (await this.settings.get()).statusMap : null;
        const clean = (a, fallback) => (a ?? fallback ?? []).map((x) => x.trim()).filter(Boolean);
        return this.model(await this.settings.update({
            cronEnabled: i.cronEnabled,
            cronIntervalMin: i.cronIntervalMin,
            maxPushAttempts: i.maxPushAttempts,
            systemActorId: i.systemActorId === undefined ? undefined : BigInt(i.systemActorId),
            statusMap: touchesMap
                ? {
                    delivered: clean(i.deliveredCodes, cur?.delivered),
                    returned: clean(i.returnedCodes, cur?.returned),
                    cancelled: clean(i.cancelledCodes, cur?.cancelled),
                }
                : undefined,
        }, me.id), me);
    }
    async qsRotateWebhook(me) {
        await this.need(me, CONNECTION);
        const token = await this.webhooks.rotateToken(me.id);
        const origin = this.config.get('publicApiUrl') ??
            process.env.PUBLIC_API_URL ??
            'http://localhost:4000';
        return {
            url: `${origin.replace(/\/+$/, '')}/webhook/qs`,
            headerName: qs_webhook_service_1.QS_WEBHOOK_HEADER.replace(/(^|-)([a-z])/g, (m) => m.toUpperCase()),
            token,
        };
    }
    qsAccounts() {
        return this.accounts.list();
    }
    async qsSaveAccount(i, me) {
        await this.need(me, CONNECTION);
        return this.accounts.upsert(i, me.id);
    }
    async qsDeleteAccount({ id }, me) {
        await this.need(me, CONNECTION);
        await this.accounts.remove(id);
        return true;
    }
    async qsTestAccount({ id }, me) {
        await this.need(me, CONNECTION);
        return this.accounts.test(id);
    }
    async qsSetEnabled(enabled, me) {
        await this.need(me, CONNECTION);
        return this.model(await this.settings.setEnabled(enabled, me.id), me);
    }
    qsProductQuantities({ accountId, skus }) {
        return this.admin.quantities(accountId, skus);
    }
    qsTrack({ accountId, awbs }) {
        return this.admin.track(accountId, awbs);
    }
    qsSandboxOrder(input) {
        return this.admin.sandboxOrder(input);
    }
    async qsRenameProduct(a) {
        const r = await this.admin.renameProduct(a.accountId, a.sku, a.name);
        return {
            sku: r.sku,
            found: true,
            name: r.name,
            available: null,
            message: null,
        };
    }
    async qsPushOrders(a, me) {
        const r = await this.shipments.pushOrders(a.orderIds.map((i) => BigInt(i)), { actorId: me.id, moveOrders: a.moveOrders });
        return r.map((x) => ({ ...x, orderId: x.orderId.toString() }));
    }
    async qsSyncNow(me) {
        await this.need(me, CRON);
        return this.shipments.syncOpen();
    }
    async qsRunCycle(me) {
        await this.need(me, CRON);
        return this.cron.runCycle('manual');
    }
    async qsRetryMove(a, me) {
        const ids = a.ids.map((i) => BigInt(i));
        await this.shipments.forgiveAttempts(ids);
        const r = await this.shipments.pushOrders(ids, {
            actorId: me.id,
            moveOrders: true,
            source: ids.length > 1 ? 'bulk' : 'manual',
        });
        return r.map((x) => ({ ...x, orderId: x.orderId.toString() }));
    }
    qsRetryShipments({ ids }) {
        return this.shipments.retry(ids.map((i) => BigInt(i)));
    }
    qsShipments(a) {
        return this.admin.shipments(a);
    }
    qsAttempts(a) {
        return this.admin.attempts(a);
    }
    qsCallLog(a) {
        return this.admin.callLog(a);
    }
};
exports.QsIntegrationResolver = QsIntegrationResolver;
__decorate([
    (0, graphql_1.Query)(() => qs_integration_models_1.QsSettingsModel),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsSettings", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsSettingsModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsSettingsInput, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsSaveSettings", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsWebhookSetupModel),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsRotateWebhook", null);
__decorate([
    (0, graphql_1.Query)(() => [qs_integration_models_1.QsAccountModel]),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsAccounts", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsAccountModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsAccountInput, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsSaveAccount", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsAccountIdArgs, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsDeleteAccount", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsTestResultModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsAccountIdArgs, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsTestAccount", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsSettingsModel),
    __param(0, (0, graphql_1.Args)('enabled')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Boolean, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsSetEnabled", null);
__decorate([
    (0, graphql_1.Query)(() => [qs_integration_models_1.QsQuantityModel]),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsSkusArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsProductQuantities", null);
__decorate([
    (0, graphql_1.Query)(() => [qs_integration_models_1.QsTrackRowModel]),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsAwbsArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsTrack", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsSandboxResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsSandboxOrderInput]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsSandboxOrder", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsQuantityModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsUpdateNameArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsRenameProduct", null);
__decorate([
    (0, graphql_1.Mutation)(() => [qs_integration_models_1.QsPushResultModel]),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsOrderIdsArgs, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsPushOrders", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsSyncResultModel),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsSyncNow", null);
__decorate([
    (0, graphql_1.Mutation)(() => qs_integration_models_1.QsCycleResultModel),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsRunCycle", null);
__decorate([
    (0, graphql_1.Mutation)(() => [qs_integration_models_1.QsPushResultModel]),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsIdsArgs, Object]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsRetryMove", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsIdsArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsRetryShipments", null);
__decorate([
    (0, graphql_1.Query)(() => qs_integration_models_1.QsShipmentPageModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsListArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsShipments", null);
__decorate([
    (0, graphql_1.Query)(() => qs_integration_models_1.QsAttemptPageModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsListArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsAttempts", null);
__decorate([
    (0, graphql_1.Query)(() => qs_integration_models_1.QsCallLogPageModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [qs_integration_models_1.QsListArgs]),
    __metadata("design:returntype", Promise)
], QsIntegrationResolver.prototype, "qsCallLog", null);
exports.QsIntegrationResolver = QsIntegrationResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)(ACCESS),
    __param(4, (0, common_1.Inject)(qs_order_mover_1.QS_ORDER_MOVER)),
    __metadata("design:paramtypes", [qs_settings_service_1.QsSettingsService,
        qs_shipment_service_1.QsShipmentService,
        qs_admin_service_1.QsAdminService,
        qs_cron_service_1.QsCronService, Object, authz_service_1.AuthzService,
        qs_account_service_1.QsAccountService,
        qs_webhook_service_1.QsWebhookService,
        config_1.ConfigService])
], QsIntegrationResolver);
//# sourceMappingURL=qs-integration.resolver.js.map