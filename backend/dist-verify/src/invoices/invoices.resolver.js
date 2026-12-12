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
exports.InvoicesResolver = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const invoices_service_1 = require("./invoices.service");
const invoices_write_service_1 = require("./invoices-write.service");
const invoices_models_1 = require("./invoices.models");
let InvoicesResolver = class InvoicesResolver {
    invoices;
    write;
    authz;
    scope;
    constructor(invoices, write, authz, scope) {
        this.invoices = invoices;
        this.write = write;
        this.authz = authz;
        this.scope = scope;
    }
    async agencyIds(me) {
        const held = await this.authz.getEffectivePermissions(me.id);
        if (held.has('wallet.invoices.view') || !held.has('wallet.viewAgency'))
            return null;
        const sc = await this.scope.resolve(me.id, { all: 'wallet.viewAll', agency: 'wallet.viewAgency', self: 'wallet.view' }, held);
        return sc.kind === 'agency' ? sc.ids : null;
    }
    async canViewAll(me) {
        return this.authz.hasAll(me.id, ['wallet.invoices.view']);
    }
    async canManageBanks(me) {
        return this.authz.hasAll(me.id, ['wallet.bankAccounts.manage']);
    }
    merchantInvoices(args, me) {
        return this.invoices.merchantInvoices(args, me.id);
    }
    async agencyMerchantInvoices(args, me) {
        const ids = await this.agencyIds(me);
        if (!ids)
            throw app_exception_1.AppException.forbidden();
        return this.invoices.merchantInvoices(args, me.id, {
            ids,
            token: `ag${me.id}v${await this.scope.version()}`,
        });
    }
    myInvoice(me) {
        return this.invoices.myInvoice(me.id);
    }
    myWithdrawable(me) {
        return this.invoices.myWithdrawable(me.id);
    }
    async invoicePayments(args, me) {
        return this.invoices.paymentHistory(args, {
            id: me.id,
            canViewAll: await this.canViewAll(me),
        });
    }
    async merchantBankAccounts(args, me) {
        return this.invoices.bankAccounts(args, {
            id: me.id,
            agencyIds: await this.agencyIds(me),
            canManageAll: await this.canManageBanks(me),
        });
    }
    async bankAccountOptions(userId, me) {
        const target = userId && (await this.canManageBanks(me)) ? BigInt(userId) : me.id;
        return this.invoices.bankAccountOptions(target);
    }
    async recordInvoicePayment(input, me) {
        const id = await this.write.recordPayment(input, me.id);
        return this.invoices.paymentById(id, { id: me.id, canViewAll: true });
    }
    async requestInvoicePayment(input, me) {
        const id = await this.write.requestPayment(input, me.id, 'invoice');
        return this.invoices.paymentById(id, { id: me.id, canViewAll: false });
    }
    async requestWithdrawal(input, me) {
        const id = await this.write.requestPayment(input, me.id, 'withdrawal');
        return this.invoices.paymentById(id, { id: me.id, canViewAll: false });
    }
    async resetWallets(me) {
        const { affected } = await this.write.resetAllWallets(me.id);
        return affected;
    }
    async resetWallet(userId, me) {
        return this.write.resetOneWallet(BigInt(userId), me.id);
    }
    async decideInvoicePayment(input, me) {
        const id = await this.write.decide(input, me.id);
        return this.invoices.paymentById(id, { id: me.id, canViewAll: true });
    }
    async editInvoicePayment(input, me) {
        const id = await this.write.editPayment(input, me.id);
        return this.invoices.paymentById(id, { id: me.id, canViewAll: true });
    }
    async saveMerchantBankAccount(input, me) {
        const manageAll = await this.canManageBanks(me);
        const held = manageAll ? null : await this.authz.getEffectivePermissions(me.id);
        if (held?.has('wallet.bankAccounts.manageAgency') &&
            input.userId &&
            BigInt(input.userId) !== me.id) {
            const ids = await this.agencyIds(me);
            const target = BigInt(input.userId);
            if (!ids?.some((i) => i === target)) {
                throw app_exception_1.AppException.notFound('That merchant no longer exists.');
            }
            const aid = await this.write.saveBankAccount({ ...input, isPrimary: false }, target, me.id);
            return aid.toString();
        }
        const effectiveUserId = this.resolveOwner(input.userId, me.id, manageAll);
        const id = await this.write.saveBankAccount(input, effectiveUserId, me.id);
        return id.toString();
    }
    async deleteMerchantBankAccount(id, me) {
        const manageAll = await this.canManageBanks(me);
        return this.write.deleteBankAccount(BigInt(id), manageAll ? null : me.id, me.id);
    }
    async setPrimaryBankAccount(id, me) {
        const manageAll = await this.canManageBanks(me);
        return this.write.setPrimary(BigInt(id), manageAll ? null : me.id, me.id);
    }
    resolveOwner(inputUserId, meId, manageAll) {
        if (!manageAll) {
            if (inputUserId && BigInt(inputUserId) !== meId) {
                throw app_exception_1.AppException.forbidden();
            }
            return meId;
        }
        if (!inputUserId) {
            throw app_exception_1.AppException.validation('Pick the merchant this account belongs to.');
        }
        return BigInt(inputUserId);
    }
};
exports.InvoicesResolver = InvoicesResolver;
__decorate([
    (0, graphql_1.Query)(() => invoices_models_1.MerchantInvoicePageModel, {
        description: 'Merchants whose Withdrawn Balance is below zero — they owe the platform. Admin only.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.invoices.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.InvoiceListArgs, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "merchantInvoices", null);
__decorate([
    (0, graphql_1.Query)(() => invoices_models_1.MerchantInvoicePageModel, { name: 'agencyMerchantInvoices' }),
    (0, permissions_decorator_1.Permissions)('wallet.viewAgency'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.InvoiceListArgs, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "agencyMerchantInvoices", null);
__decorate([
    (0, graphql_1.Query)(() => invoices_models_1.MyInvoiceModel, {
        nullable: true,
        description: "The caller's own outstanding invoice, or null when nothing is owed.",
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "myInvoice", null);
__decorate([
    (0, graphql_1.Query)(() => invoices_models_1.MyInvoiceModel, {
        nullable: true,
        description: "052 — the caller's own positive balance available to withdraw, or null when he is at zero or in debt.",
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "myWithdrawable", null);
__decorate([
    (0, graphql_1.Query)(() => invoices_models_1.InvoicePaymentPageModel, {
        description: 'Invoice payment history. Staff see everyone; a merchant sees only his own.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.InvoicePaymentListArgs, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "invoicePayments", null);
__decorate([
    (0, graphql_1.Query)(() => invoices_models_1.BankAccountPageModel, {
        description: 'Bank accounts. Staff with `wallet.bankAccounts.manage` see all; a merchant sees only his own.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.BankAccountListArgs, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "merchantBankAccounts", null);
__decorate([
    (0, graphql_1.Query)(() => [invoices_models_1.BankAccountOptionModel], {
        description: 'Compact bank-account list for the payment dialog picker. `userId` is honoured only for staff.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID, nullable: true })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "bankAccountOptions", null);
__decorate([
    (0, graphql_1.Mutation)(() => invoices_models_1.InvoicePaymentModel, {
        description: "Admin records a settlement against a merchant's balance — a payment when he owes us, a pay-out when we owe him. The direction is the sign of his live balance. Moves the balance immediately.",
    }),
    (0, permissions_decorator_1.Permissions)('wallet.invoices.settle'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.RecordInvoicePaymentInput, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "recordInvoicePayment", null);
__decorate([
    (0, graphql_1.Mutation)(() => invoices_models_1.InvoicePaymentModel, {
        description: 'Merchant submits an invoice payment for review. Nothing moves until an admin approves it.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.RequestInvoicePaymentInput, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "requestInvoicePayment", null);
__decorate([
    (0, graphql_1.Mutation)(() => invoices_models_1.InvoicePaymentModel, {
        description: '052 — merchant submits a withdrawal of his positive balance for review. Nothing moves until an admin approves it. Proof is required.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.RequestInvoicePaymentInput, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "requestWithdrawal", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int, {
        description: '052 — zero every merchant wallet (both directions) and its pending bucket, leaving each a public transaction line. Irreversible. Returns the number of wallets affected.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.reset'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "resetWallets", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: "052 — zero ONE merchant's wallet (both directions) and its pending bucket, leaving a public transaction line. Irreversible. Returns false when the wallet was already zero. Same grant as the fleet-wide reset.",
    }),
    (0, permissions_decorator_1.Permissions)('wallet.reset'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "resetWallet", null);
__decorate([
    (0, graphql_1.Mutation)(() => invoices_models_1.InvoicePaymentModel, {
        description: 'Admin approves (moves the balance) or rejects (moves nothing) a merchant request.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.invoices.settle'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.DecideInvoicePaymentInput, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "decideInvoicePayment", null);
__decorate([
    (0, graphql_1.Mutation)(() => invoices_models_1.InvoicePaymentModel, {
        description: 'Edit an approved withdrawal / payment within 7 days: the old one is rejected and its balance move undone, then the new figures are applied as a fresh payment. One transaction.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.invoices.settle'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.EditInvoicePaymentInput, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "editInvoicePayment", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID, {
        description: 'Create or edit a bank account. Staff for anyone; a merchant for himself.',
    }),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [invoices_models_1.BankAccountInput, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "saveMerchantBankAccount", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "deleteMerchantBankAccount", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('wallet.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], InvoicesResolver.prototype, "setPrimaryBankAccount", null);
exports.InvoicesResolver = InvoicesResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [invoices_service_1.InvoicesService,
        invoices_write_service_1.InvoicesWriteService,
        authz_service_1.AuthzService,
        merchant_scope_service_1.MerchantScopeService])
], InvoicesResolver);
//# sourceMappingURL=invoices.resolver.js.map