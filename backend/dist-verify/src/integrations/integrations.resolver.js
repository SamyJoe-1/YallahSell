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
exports.IntegrationsResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const integration_block_service_1 = require("./integration-block.service");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const integrations_service_1 = require("./integrations.service");
const integration_verify_service_1 = require("./integration-verify.service");
const google_oauth_service_1 = require("./google-oauth.service");
const google_sheet_poller_service_1 = require("./google-sheet-poller.service");
const intake_queue_service_1 = require("./intake-queue.service");
const intake_queue_consumer_1 = require("./intake-queue.consumer");
const intake_queue_models_1 = require("./intake-queue.models");
const integrations_models_1 = require("./integrations.models");
let IntegrationsResolver = class IntegrationsResolver {
    service;
    verify;
    google;
    poller;
    intake;
    intakeConsumer;
    block;
    constructor(service, verify, google, poller, intake, intakeConsumer, block) {
        this.service = service;
        this.verify = verify;
        this.google = google;
        this.poller = poller;
        this.intake = intake;
        this.intakeConsumer = intakeConsumer;
        this.block = block;
    }
    integrations(args, me) {
        return this.service.list(args, me.id);
    }
    integration(id, me) {
        return this.service.detail(id, me.id);
    }
    integrationFeeProfiles(market, countryId, me) {
        return this.service.feeProfileOptions(market, countryId, me.id);
    }
    integrationSkuPicker(args, me) {
        return this.service.skuPicker(args, me.id);
    }
    saveIntegration(input, me) {
        return this.service.save(input, me.id);
    }
    async disableIntegration(id, me) {
        await this.service.assertOperator(me.id);
        await this.block.disable(id, 'manual', me.id);
        return true;
    }
    async enableIntegration(id, me) {
        await this.service.assertOperator(me.id);
        await this.block.enable(id, me.id);
        return true;
    }
    toggleIntegration(id, status, me) {
        return this.service.toggle(id, status, me.id);
    }
    rotateIntegrationSecret(id, me) {
        return this.service.rotateSecret(id, me.id);
    }
    rotateIntegrationSigningSecret(id, me) {
        return this.service.rotateSigningSecret(id, me.id);
    }
    async startIntegrationListen(id, me) {
        await this.service.assertVisible(id, me.id);
        return this.verify.startListen(id);
    }
    async integrationListenState(id, me) {
        await this.service.assertVisible(id, me.id);
        return this.verify.listenState(id);
    }
    async stopIntegrationListen(id, me) {
        await this.service.assertVisible(id, me.id);
        await this.verify.stopListen(id);
        return true;
    }
    testIntegration(id, me) {
        return this.verify.test(id, me.id);
    }
    async integrationSheetHeaders(googleAccountId, spreadsheetId, sheetName, me) {
        const accountId = BigInt(googleAccountId);
        await this.service.assertGoogleAccountVisible(accountId, me.id);
        return this.google.readSheetHeaders(accountId, spreadsheetId, sheetName?.trim() || null);
    }
    async fetchIntegrationSheet(id, me) {
        const row = await this.service.assertVisible(id, me.id);
        if (row.type !== 'google_sheet') {
            return {
                ok: false,
                message: 'Fetch is for Google Sheet connections only.',
                scanned: 0,
                enqueued: 0,
                duplicates: 0,
                skippedCount: 0,
            };
        }
        const s = await this.poller.pollIntegration(id, `manual:${me.id}`);
        if (s.enqueued > 0)
            this.intakeConsumer.kick();
        return {
            ok: s.ok,
            message: s.message,
            scanned: s.scanned,
            enqueued: s.enqueued,
            duplicates: s.duplicates,
            skippedCount: s.skipped.length,
        };
    }
    async retryIntegrationSheetRows(id, me) {
        const row = await this.service.assertVisible(id, me.id);
        if (row.type !== 'google_sheet') {
            return {
                cleared: 0,
                message: 'Retry is for Google Sheet connections only.',
            };
        }
        const r = await this.poller.clearFailedRows(id);
        if (r.cleared > 0)
            this.intakeConsumer.kick();
        return r;
    }
    async integrationSheetResetInfo(id, me) {
        const row = await this.service.assertVisible(id, me.id);
        if (row.type !== 'google_sheet') {
            throw new common_1.BadRequestException('Reset is for Google Sheet connections only.');
        }
        return this.poller.resetInfo(id);
    }
    async resetIntegrationSheet(id, row, cleanup, me) {
        const found = await this.service.assertVisible(id, me.id);
        if (found.type !== 'google_sheet') {
            throw new common_1.BadRequestException('Reset is for Google Sheet connections only.');
        }
        if (!Number.isInteger(row) || row < 0 || row > 10_000_000) {
            throw new common_1.BadRequestException('Enter a row number between 0 and 10,000,000.');
        }
        if (cleanup && row !== 1) {
            throw new common_1.BadRequestException('A cleaned-up sheet must restart from the first row.');
        }
        return this.poller.resetCursor(id, row, cleanup);
    }
    async integrationIntakeLog(integrationId, limit, me) {
        await this.service.assertVisible(integrationId, me.id);
        const page = await this.intake.list({
            page: 1,
            perPage: Math.min(Math.max(limit ?? 25, 1), 100),
            integrationId,
        });
        return page.rows;
    }
};
exports.IntegrationsResolver = IntegrationsResolver;
__decorate([
    (0, graphql_1.Query)(() => integrations_models_1.IntegrationPageModel),
    (0, permissions_decorator_1.Permissions)('integrations.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [integrations_models_1.IntegrationListArgs, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrations", null);
__decorate([
    (0, graphql_1.Query)(() => integrations_models_1.IntegrationDetailModel),
    (0, permissions_decorator_1.Permissions)('integrations.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integration", null);
__decorate([
    (0, graphql_1.Query)(() => [integrations_models_1.IntegrationFeeProfileOptionModel]),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('market', { type: () => integrations_models_1.IntegrationMarket })),
    __param(1, (0, graphql_1.Args)('countryId', { type: () => graphql_1.Int })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrationFeeProfiles", null);
__decorate([
    (0, graphql_1.Query)(() => [integrations_models_1.IntegrationSkuModel]),
    (0, permissions_decorator_1.Permissions)('integrations.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [integrations_models_1.SkuPickerArgs, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrationSkuPicker", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.IntegrationSecretModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [integrations_models_1.SaveIntegrationInput, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "saveIntegration", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "disableIntegration", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "enableIntegration", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.IntegrationModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('status')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "toggleIntegration", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.IntegrationSecretModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "rotateIntegrationSecret", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.IntegrationSigningSecretModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "rotateIntegrationSigningSecret", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.ListenStateModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "startIntegrationListen", null);
__decorate([
    (0, graphql_1.Query)(() => integrations_models_1.ListenStateModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrationListenState", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "stopIntegrationListen", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.TestResultModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "testIntegration", null);
__decorate([
    (0, graphql_1.Query)(() => integrations_models_1.SheetHeadersModel),
    (0, permissions_decorator_1.Permissions)('integrations.manage'),
    __param(0, (0, graphql_1.Args)('googleAccountId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('spreadsheetId', { type: () => String })),
    __param(2, (0, graphql_1.Args)('sheetName', { type: () => String, nullable: true })),
    __param(3, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrationSheetHeaders", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.SheetFetchResultModel),
    (0, permissions_decorator_1.Permissions)('integrations.fetch'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "fetchIntegrationSheet", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.SheetRetryResultModel),
    (0, permissions_decorator_1.Permissions)('integrations.fetch'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "retryIntegrationSheetRows", null);
__decorate([
    (0, graphql_1.Query)(() => integrations_models_1.SheetResetInfoModel),
    (0, permissions_decorator_1.Permissions)('integrations.reset'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrationSheetResetInfo", null);
__decorate([
    (0, graphql_1.Mutation)(() => integrations_models_1.SheetResetResultModel),
    (0, permissions_decorator_1.Permissions)('integrations.reset'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('row', { type: () => graphql_1.Int })),
    __param(2, (0, graphql_1.Args)('cleanup', { type: () => Boolean })),
    __param(3, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Boolean, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "resetIntegrationSheet", null);
__decorate([
    (0, graphql_1.Query)(() => [intake_queue_models_1.IntakeJobModel]),
    (0, permissions_decorator_1.Permissions)('integrations.view'),
    __param(0, (0, graphql_1.Args)('integrationId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int, nullable: true, defaultValue: 25 })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number, Object]),
    __metadata("design:returntype", Promise)
], IntegrationsResolver.prototype, "integrationIntakeLog", null);
exports.IntegrationsResolver = IntegrationsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [integrations_service_1.IntegrationsService,
        integration_verify_service_1.IntegrationVerifyService,
        google_oauth_service_1.GoogleOAuthService,
        google_sheet_poller_service_1.GoogleSheetPollerService,
        intake_queue_service_1.IntakeQueueService,
        intake_queue_consumer_1.IntakeQueueConsumer,
        integration_block_service_1.IntegrationBlockService])
], IntegrationsResolver);
//# sourceMappingURL=integrations.resolver.js.map