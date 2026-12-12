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
exports.IntakeQueueResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const intake_queue_service_1 = require("./intake-queue.service");
const intake_queue_consumer_1 = require("./intake-queue.consumer");
const intake_queue_models_1 = require("./intake-queue.models");
let IntakeQueueResolver = class IntakeQueueResolver {
    queue;
    consumer;
    authz;
    constructor(queue, consumer, authz) {
        this.queue = queue;
        this.consumer = consumer;
        this.authz = authz;
    }
    async intakeJobs(args, me) {
        const canViewPii = await this.authz.hasAll(me.id, ['users.viewPii']);
        return this.queue.list({
            userId: args.userId,
            canViewPii,
            page: args.page,
            perPage: args.perPage,
            status: args.status,
            source: args.source,
            integrationId: args.integrationId,
            search: args.search,
        });
    }
    async intakeJob(id) {
        return this.queue.getOne(BigInt(id));
    }
    async retryIntakeJobs({ ids }) {
        const affected = await this.queue.requeue(ids.map((i) => BigInt(i)));
        if (affected > 0)
            this.consumer.kick();
        return { affected };
    }
    async deleteIntakeJobs({ ids }) {
        const affected = await this.queue.remove(ids.map((i) => BigInt(i)));
        return { affected };
    }
};
exports.IntakeQueueResolver = IntakeQueueResolver;
__decorate([
    (0, graphql_1.Query)(() => intake_queue_models_1.IntakeJobPageModel),
    (0, permissions_decorator_1.Permissions)('integrations.viewAll'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [intake_queue_models_1.IntakeJobListArgs, Object]),
    __metadata("design:returntype", Promise)
], IntakeQueueResolver.prototype, "intakeJobs", null);
__decorate([
    (0, graphql_1.Query)(() => intake_queue_models_1.IntakeJobDetailModel, { nullable: true }),
    (0, permissions_decorator_1.Permissions)('integrations.viewAll'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], IntakeQueueResolver.prototype, "intakeJob", null);
__decorate([
    (0, graphql_1.Mutation)(() => intake_queue_models_1.IntakeJobActionResultModel),
    (0, permissions_decorator_1.Permissions)('integrations.viewAll'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [intake_queue_models_1.IntakeJobIdsArgs]),
    __metadata("design:returntype", Promise)
], IntakeQueueResolver.prototype, "retryIntakeJobs", null);
__decorate([
    (0, graphql_1.Mutation)(() => intake_queue_models_1.IntakeJobActionResultModel),
    (0, permissions_decorator_1.Permissions)('integrations.viewAll'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [intake_queue_models_1.IntakeJobIdsArgs]),
    __metadata("design:returntype", Promise)
], IntakeQueueResolver.prototype, "deleteIntakeJobs", null);
exports.IntakeQueueResolver = IntakeQueueResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [intake_queue_service_1.IntakeQueueService,
        intake_queue_consumer_1.IntakeQueueConsumer,
        authz_service_1.AuthzService])
], IntakeQueueResolver);
//# sourceMappingURL=intake-queue.resolver.js.map