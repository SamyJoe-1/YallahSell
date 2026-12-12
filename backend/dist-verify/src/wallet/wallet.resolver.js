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
exports.WalletResolver = void 0;
const app_exception_1 = require("../common/errors/app.exception");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const orders_service_1 = require("../orders/orders.service");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const wallet_service_1 = require("./wallet.service");
const wallet_write_service_1 = require("./wallet-write.service");
const wallet_statement_service_1 = require("./wallet-statement.service");
const wallet_correction_service_1 = require("./wallet-correction.service");
const admin_models_1 = require("../admin/admin.models");
const wallet_models_1 = require("./wallet.models");
let WalletResolver = class WalletResolver {
    wallet;
    write;
    authz;
    statements;
    corrections;
    scope;
    modules;
    constructor(wallet, write, authz, statements, corrections, scope, modules) {
        this.wallet = wallet;
        this.write = write;
        this.authz = authz;
        this.statements = statements;
        this.corrections = corrections;
        this.scope = scope;
        this.modules = modules;
    }
    async walletStartStatement(args, me) {
        return this.statements.start(await this.viewer(me), args);
    }
    async viewer(me) {
        const canViewAll = await this.authz.hasAll(me.id, ['wallet.viewAll']);
        if (canViewAll)
            return { id: me.id, canViewAll };
        const held = await this.authz.getEffectivePermissions(me.id);
        if (held.has('wallet.viewAgency')) {
            const sc = await this.scope.resolve(me.id, { all: 'wallet.viewAll', agency: 'wallet.viewAgency', self: 'wallet.view' }, held);
            if (sc.kind === 'agency')
                return { id: me.id, canViewAll, agencyIds: sc.ids };
        }
        return { id: me.id, canViewAll };
    }
    async walletOverview(me, userId) {
        return this.wallet.overview(await this.viewer(me), userId ?? null);
    }
    async walletTransactions(args, me) {
        return this.wallet.list(await this.viewer(me), args);
    }
    async walletTotals(args, me) {
        return this.wallet.totals(await this.viewer(me), args);
    }
    async walletCountries(me, userId) {
        return this.wallet.countries(await this.viewer(me), userId ?? null);
    }
    async walletDispatchedCount(me, userId) {
        return this.wallet.dispatchedCount(await this.viewer(me), userId ?? null);
    }
    async walletDispatched(me, userId) {
        const orders = this.modules.get(orders_service_1.OrdersService, { strict: false });
        return this.wallet.dispatched(await this.viewer(me), userId ?? null, (ids) => orders.finBadgesFor(ids));
    }
    async adminWalletTransactions(args, me) {
        return this.wallet.adminList(args, me.id);
    }
    async agencyWalletTransactions(args, me) {
        const v = await this.viewer(me);
        if (!v.agencyIds)
            throw app_exception_1.AppException.forbidden();
        return this.wallet.adminList(args, me.id, {
            ids: v.agencyIds,
            token: `ag${me.id}v${await this.scope.version()}`,
        });
    }
    async walletTransaction(id, me) {
        return this.wallet.detail(await this.viewer(me), id);
    }
    async setWalletTxnStatus(input, me) {
        await this.write.setTxnStatus(BigInt(input.txnId), input.status, me.id, input.note ?? null);
        return true;
    }
    async walletTxnCorrectionPreview(input) {
        return this.corrections.preview(input);
    }
    async correctWalletTxn(input, me) {
        const r = await this.corrections.correct(input, me.id);
        return r.newTxnId.toString();
    }
    async deleteWalletTxn(id, me) {
        await this.write.deleteTxn(BigInt(id), me.id);
        return true;
    }
};
exports.WalletResolver = WalletResolver;
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnListArgs, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletStartStatement", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletOverviewModel, {
        description: 'The three wallet cards: Pending, Withdrawn, Estimated Revenue. USD.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletOverview", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletTxnPageModel, {
        name: 'walletTransactions',
        description: 'The wallet transaction grid. Page-paginated; never unbounded.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnListArgs, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletTransactions", null);
__decorate([
    (0, graphql_1.Query)(() => [wallet_models_1.WalletTotalModel], {
        name: 'walletTotals',
        description: 'Footer totals (approved rows, per currency) over the WHOLE filtered set, not one page. Same filters and scope as walletTransactions.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnListArgs, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletTotals", null);
__decorate([
    (0, graphql_1.Query)(() => [wallet_models_1.WalletCountryModel], {
        name: 'walletCountries',
        description: 'Countries that have wallet rows — the Source filter options. Scoped like the grid.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletCountries", null);
__decorate([
    (0, graphql_1.Query)(() => graphql_1.Int, { name: 'walletDispatchedCount' }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletDispatchedCount", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletDispatchedModel, {
        name: 'walletDispatched',
        description: 'Orders currently in DIP for one wallet (COD, fees) + per-currency totals. Scoped like the grid.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletDispatched", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletTxnPageModel, {
        name: 'adminWalletTransactions',
        description: "Every user's transactions, newest first — the admin Transactions page. Not scoped to one wallet; `userId` here is a filter, not a boundary.",
    }),
    (0, permissions_decorator_1.Permissions)('wallet.viewAll'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnListArgs, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "adminWalletTransactions", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletTxnPageModel, { name: 'agencyWalletTransactions' }),
    (0, permissions_decorator_1.Permissions)('wallet.viewAgency'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnListArgs, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "agencyWalletTransactions", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletTxnDetailModel, {
        description: 'One transaction expanded — order, fee lines, product cost, the ledger split, the settlement math.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletTransaction", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Accountant action: approve / hold (pending) / reject one settled transaction. Moves the card totals; never the ledger.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.review'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.SetWalletTxnStatusInput, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "setWalletTxnStatus", null);
__decorate([
    (0, graphql_1.Query)(() => wallet_models_1.WalletTxnCorrectionPreviewModel, {
        description: 'Live preview of an admin correction: the recomputed breakdown, the new amount and what it adds to / takes from the balance. Writes nothing.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.review'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnCorrectionInput]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "walletTxnCorrectionPreview", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID, {
        description: 'Admin correction: rejects the wrong transaction (note required) and writes a replacement with the edited numbers, moving the wallet balance. Wallet only - the order and its ledger are untouched. Returns the new transaction id.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.review'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [wallet_models_1.WalletTxnCorrectionInput, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "correctWalletTxn", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Hard-delete one transaction off the admin Transactions feed. Prunes the row; does NOT move any balance (wallet_rollup is the durable ledger). Same semantics as the 30-day sweep. Gated by `wallet.viewAll` — it moves no money, so seeing every wallet is enough.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.viewAll'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], WalletResolver.prototype, "deleteWalletTxn", null);
exports.WalletResolver = WalletResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [wallet_service_1.WalletService,
        wallet_write_service_1.WalletWriteService,
        authz_service_1.AuthzService,
        wallet_statement_service_1.WalletStatementService,
        wallet_correction_service_1.WalletCorrectionService,
        merchant_scope_service_1.MerchantScopeService,
        core_1.ModuleRef])
], WalletResolver);
//# sourceMappingURL=wallet.resolver.js.map