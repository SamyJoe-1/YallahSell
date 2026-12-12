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
var ClientsResolver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientsResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const clients_service_1 = require("./clients.service");
const admin_export_service_1 = require("../admin/admin.export.service");
const admin_models_1 = require("../admin/admin.models");
const clients_models_1 = require("./clients.models");
const client_groups_models_1 = require("./client-groups.models");
let ClientsResolver = class ClientsResolver {
    static { ClientsResolver_1 = this; }
    service;
    authz;
    exports;
    static EXPORT_COLUMNS = [
        { key: 'id', label: 'ID', type: 'int' },
        { key: 'name', label: 'Name', type: 'text' },
        { key: 'phone', label: 'Phone', type: 'text' },
        { key: 'country', label: 'Country', type: 'text' },
        { key: 'groups', label: 'Groups', type: 'text' },
        { key: 'createdAt', label: 'Created', type: 'date' },
        { key: 'orders', label: 'Orders', type: 'int' },
        { key: 'cancelled', label: 'Cancelled', type: 'int' },
        { key: 'confirmed', label: 'Confirmed', type: 'int' },
        { key: 'delivered', label: 'Delivered', type: 'int' },
        { key: 'returned', label: 'Returned', type: 'int' },
        { key: 'cod', label: 'COD', type: 'number' },
        { key: 'sales', label: 'Sales', type: 'number' },
        { key: 'currency', label: 'Currency', type: 'text' },
        { key: 'lastStatus', label: 'Last order status', type: 'text' },
        { key: 'lastOrderAt', label: 'Last order date', type: 'date' },
    ];
    constructor(service, authz, exports) {
        this.service = service;
        this.authz = authz;
        this.exports = exports;
    }
    async viewer(me) {
        const perms = await this.authz.getEffectivePermissions(me.id);
        if (perms.has('clients.view'))
            return { id: me.id, all: true };
        if (perms.has('clients.viewOwn'))
            return { id: me.id, all: false };
        if (perms.has('clients.viewGroups'))
            return { id: me.id, all: false, agent: true };
        throw app_exception_1.AppException.forbidden();
    }
    async clients(args, me) {
        return this.service.list(await this.viewer(me), args);
    }
    async clientGroupFilterOptions(me) {
        return this.service.groupOptions(await this.viewer(me));
    }
    async clientTabCounts(me) {
        return this.service.tabCounts(await this.viewer(me));
    }
    async clientProfile(id, me) {
        return this.service.profile(await this.viewer(me), BigInt(id));
    }
    async clientMerchants(id, me) {
        return this.service.merchantsOf(await this.viewer(me), BigInt(id));
    }
    async clientAgents(id, me) {
        return this.service.agentsOf(await this.viewer(me), BigInt(id));
    }
    async clientOrders(id, me) {
        return this.service.ordersOf(await this.viewer(me), BigInt(id));
    }
    async clientOrderDefaults(id, me) {
        return this.service.orderDefaults(await this.viewer(me), BigInt(id));
    }
    async clientsStartExport(args, me) {
        const viewer = await this.viewer(me);
        const wanted = new Set(args.columns ?? []);
        const picked = ClientsResolver_1.EXPORT_COLUMNS.filter((c) => wanted.has(c.key));
        const columns = picked.length ? picked : ClientsResolver_1.EXPORT_COLUMNS;
        const ids = (args.ids ?? []).filter((i) => /^\d+$/.test(i)).map((i) => BigInt(i));
        const fetcher = async (page, perPage) => {
            const r = await this.service.exportPage(viewer, {
                tab: args.tab,
                search: args.search,
                ids: ids.length ? ids : undefined,
                filters: {
                    statuses: args.statuses,
                    merchantIds: args.merchantIds,
                    productIds: args.productIds,
                    groupIds: args.groupIds,
                    ...(0, clients_service_1.dateFilters)(args.datePreset, args.dateFrom, args.dateTo),
                },
            }, page, perPage);
            return { total: r.total, rows: r.rows };
        };
        return this.exports.start({ kind: 'clients', columns, args, ownerId: me.id }, fetcher);
    }
    clientsExportJob(id, me) {
        return this.exports.get(id, me.id);
    }
    async setClientsHidden(ids, hidden, me) {
        if (ids.length === 0 || ids.length > 500 || ids.some((i) => !/^\d+$/.test(i))) {
            throw app_exception_1.AppException.validation('Pick between 1 and 500 clients');
        }
        return this.service.setHidden(ids.map((i) => BigInt(i)), hidden, me.id);
    }
    async deleteClient(id, me) {
        await this.service.deleteClient(BigInt(id), me.id);
        return true;
    }
    async createClientOrder(input, me) {
        return this.service.createOrder(await this.viewer(me), input, me.id);
    }
    async createClient(input, me) {
        return this.service.createClient(input, me.id);
    }
    async importClients(input, me) {
        return this.service.importChunk(input.rows, me.id);
    }
};
exports.ClientsResolver = ClientsResolver;
__decorate([
    (0, graphql_1.Query)(() => clients_models_1.ClientPageModel, {
        description: 'One page of clients for a tab, with their order numbers and latest order.',
    }),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [clients_models_1.ClientListArgs, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clients", null);
__decorate([
    (0, graphql_1.Query)(() => [client_groups_models_1.ClientGroupRefModel], {
        description: 'Groups the Clients Group filter can pick (staff: all, agent: his own).',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientGroupFilterOptions", null);
__decorate([
    (0, graphql_1.Query)(() => clients_models_1.ClientTabCountsModel),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientTabCounts", null);
__decorate([
    (0, graphql_1.Query)(() => clients_models_1.ClientProfileModel),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientProfile", null);
__decorate([
    (0, graphql_1.Query)(() => [clients_models_1.ClientPartnerModel], {
        description: 'Staff only. The merchants this client ordered from.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientMerchants", null);
__decorate([
    (0, graphql_1.Query)(() => [clients_models_1.ClientPartnerModel], {
        description: 'Staff only. The agents who handled this client orders.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientAgents", null);
__decorate([
    (0, graphql_1.Query)(() => [clients_models_1.ClientOrderModel], {
        description: 'The latest orders of the client, with their product lines.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientOrders", null);
__decorate([
    (0, graphql_1.Query)(() => clients_models_1.ClientOrderDefaultsModel),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientOrderDefaults", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel, {
        description: 'Start an xlsx export of the Clients table under the current tab / search / ticked rows, in the caller scope. Poll with clientsExportJob.',
    }),
    (0, permissions_decorator_1.Permissions)('clients.export'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [clients_models_1.ClientExportArgs, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientsStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel, { description: 'Poll a Clients export started with clientsStartExport.' }),
    (0, permissions_decorator_1.Permissions)('clients.export'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "clientsExportJob", null);
__decorate([
    (0, graphql_1.Mutation)(() => Number, { description: 'Hide or unhide clients. Returns how many changed.' }),
    (0, permissions_decorator_1.Permissions)('clients.view', 'clients.hide'),
    __param(0, (0, graphql_1.Args)('ids', { type: () => [graphql_1.ID] })),
    __param(1, (0, graphql_1.Args)('hidden')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array, Boolean, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "setClientsHidden", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, { description: 'Soft-delete a client that has no live order (Fresh Leads).' }),
    (0, permissions_decorator_1.Permissions)('clients.view', 'clients.delete'),
    __param(0, (0, graphql_1.Args)("id", { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "deleteClient", null);
__decorate([
    (0, graphql_1.Mutation)(() => clients_models_1.ClientOrderCreatedModel, {
        description: 'Create one order for a client and log the call: Processing (answered), No Answer (no-answer call) or Cancelled (answered + reason).',
    }),
    (0, permissions_decorator_1.Permissions)('orders.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [clients_models_1.CreateClientOrderInput, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "createClientOrder", null);
__decorate([
    (0, graphql_1.Mutation)(() => clients_models_1.ClientProfileModel),
    (0, permissions_decorator_1.Permissions)('clients.view', 'clients.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [clients_models_1.CreateClientInput, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "createClient", null);
__decorate([
    (0, graphql_1.Mutation)(() => clients_models_1.ImportClientsResultModel, {
        description: 'One chunk (up to 500 rows) of the client importer. Existing phones are skipped as duplicated.',
    }),
    (0, permissions_decorator_1.Permissions)('clients.view', 'clients.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [clients_models_1.ImportClientsInput, Object]),
    __metadata("design:returntype", Promise)
], ClientsResolver.prototype, "importClients", null);
exports.ClientsResolver = ClientsResolver = ClientsResolver_1 = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [clients_service_1.ClientsService,
        authz_service_1.AuthzService,
        admin_export_service_1.AdminExportService])
], ClientsResolver);
//# sourceMappingURL=clients.resolver.js.map