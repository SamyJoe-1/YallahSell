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
exports.AdminAgentsResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const app_exception_1 = require("../common/errors/app.exception");
const admin_agents_service_1 = require("./admin.agents.service");
const admin_agents_dto_1 = require("./admin.agents.dto");
let AdminAgentsResolver = class AdminAgentsResolver {
    agents;
    constructor(agents) {
        this.agents = agents;
    }
    adminAgents(args, me) {
        return this.agents.list(args, me.id);
    }
    adminAgent(id, me) {
        return this.agents.one(this.parseId(id), me.id);
    }
    adminCreateAgent(input, me) {
        return this.agents.create(input, me.id);
    }
    adminUpdateAgent(input, me) {
        return this.agents.update(input, me.id);
    }
    adminSetAgentPassword(input, me) {
        return this.agents.setPassword(input.id, input.newPassword, me.id);
    }
    adminSetAgentActive(id, active, me) {
        return this.agents.setActive(id, active, me.id);
    }
    parseId(raw) {
        if (!/^[1-9]\d{0,17}$/.test(raw)) {
            throw app_exception_1.AppException.notFound('That account does not exist.');
        }
        return BigInt(raw);
    }
};
exports.AdminAgentsResolver = AdminAgentsResolver;
__decorate([
    (0, graphql_1.Query)(() => admin_agents_dto_1.AdminAgentPageModel),
    (0, permissions_decorator_1.Permissions)('agents.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_agents_dto_1.AdminAgentsArgs, Object]),
    __metadata("design:returntype", Promise)
], AdminAgentsResolver.prototype, "adminAgents", null);
__decorate([
    (0, graphql_1.Query)(() => admin_agents_dto_1.AdminAgentRowModel),
    (0, permissions_decorator_1.Permissions)('agents.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AdminAgentsResolver.prototype, "adminAgent", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('agents.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_agents_dto_1.CreateAgentInput, Object]),
    __metadata("design:returntype", Promise)
], AdminAgentsResolver.prototype, "adminCreateAgent", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('agents.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_agents_dto_1.UpdateAgentInput, Object]),
    __metadata("design:returntype", Promise)
], AdminAgentsResolver.prototype, "adminUpdateAgent", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('agents.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [admin_agents_dto_1.SetAgentPasswordInput, Object]),
    __metadata("design:returntype", Promise)
], AdminAgentsResolver.prototype, "adminSetAgentPassword", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('agents.setStatus'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('active', { type: () => Boolean })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Object]),
    __metadata("design:returntype", Promise)
], AdminAgentsResolver.prototype, "adminSetAgentActive", null);
exports.AdminAgentsResolver = AdminAgentsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [admin_agents_service_1.AdminAgentsService])
], AdminAgentsResolver);
//# sourceMappingURL=admin.agents.resolver.js.map