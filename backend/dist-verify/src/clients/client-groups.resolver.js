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
exports.ClientGroupsResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const app_exception_1 = require("../common/errors/app.exception");
const client_groups_service_1 = require("./client-groups.service");
const client_groups_models_1 = require("./client-groups.models");
let ClientGroupsResolver = class ClientGroupsResolver {
    service;
    constructor(service) {
        this.service = service;
    }
    clientGroups(args) {
        return this.service.list(args);
    }
    clientGroupOptions() {
        return this.service.options();
    }
    createClientGroup(input, me) {
        return this.service.create(input.name, me.id);
    }
    renameClientGroup(id, input, me) {
        return this.service.rename(id, input.name, me.id);
    }
    async deleteClientGroup(id, me) {
        await this.service.remove(id, me.id);
        return true;
    }
    setClientGroups(input, me) {
        return this.service.setForClients(input.clientIds.map((i) => BigInt(i)), input.groupIds, input.mode, me.id);
    }
    async setClientGroupAgents(groupId, agentIds, me) {
        if (agentIds.length > 100 || agentIds.some((a) => !/^\d+$/.test(a))) {
            throw app_exception_1.AppException.validation('Invalid agents');
        }
        await this.service.setAgents(groupId, agentIds.map((a) => BigInt(a)), me.id);
        return true;
    }
};
exports.ClientGroupsResolver = ClientGroupsResolver;
__decorate([
    (0, graphql_1.Query)(() => client_groups_models_1.ClientGroupPageModel),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [client_groups_models_1.ClientGroupListArgs]),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "clientGroups", null);
__decorate([
    (0, graphql_1.Query)(() => [client_groups_models_1.ClientGroupRefModel], { description: 'Every group, for the Set / Remove Group pop-up.' }),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "clientGroupOptions", null);
__decorate([
    (0, graphql_1.Mutation)(() => client_groups_models_1.ClientGroupRefModel),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [client_groups_models_1.SaveClientGroupInput, Object]),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "createClientGroup", null);
__decorate([
    (0, graphql_1.Mutation)(() => client_groups_models_1.ClientGroupRefModel),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __param(1, (0, graphql_1.Args)('input')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, client_groups_models_1.SaveClientGroupInput, Object]),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "renameClientGroup", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, { description: 'Delete a group = unset it from every client it is linked to.' }),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "deleteClientGroup", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int, { description: 'Set (add) or Remove groups on clients. Returns rows changed.' }),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [client_groups_models_1.SetClientGroupsInput, Object]),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "setClientGroups", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, { description: 'Replace the agents a group is assigned to.' }),
    (0, permissions_decorator_1.Permissions)('clients.groups'),
    __param(0, (0, graphql_1.Args)('groupId', { type: () => graphql_1.Int })),
    __param(1, (0, graphql_1.Args)('agentIds', { type: () => [graphql_1.ID] })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Array, Object]),
    __metadata("design:returntype", Promise)
], ClientGroupsResolver.prototype, "setClientGroupAgents", null);
exports.ClientGroupsResolver = ClientGroupsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [client_groups_service_1.ClientGroupsService])
], ClientGroupsResolver);
//# sourceMappingURL=client-groups.resolver.js.map