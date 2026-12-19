import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { InvoicesService } from './invoices.service';
import { InvoicesWriteService } from './invoices-write.service';
import {
  BankAccountInput,
  BankAccountListArgs,
  BankAccountOptionModel,
  BankAccountPageModel,
  DecideInvoicePaymentInput,
  EditInvoicePaymentInput,
  InvoiceListArgs,
  InvoicePaymentListArgs,
  InvoicePaymentModel,
  InvoicePaymentPageModel,
  MerchantInvoicePageModel,
  MyInvoiceModel,
  RecordInvoicePaymentInput,
  RequestInvoicePaymentInput,
} from './invoices.models';
import { missingBankFields } from './bank-fields';

/**
 * Finance → Invoices & Bank Accounts (046).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * GRANTS
 * ─────────────────────────────────────────────────────────────────────────────
 *   wallet.view              a merchant's own invoice + payment history +
 *                            own bank accounts. Every seller holds it (031).
 *   wallet.invoices.view     the admin Invoices table (every merchant with a
 *                            negative balance) + all payment history.
 *   wallet.invoices.settle   record a payment / approve / reject a request.
 *   wallet.bankAccounts.manage   CRUD on ANY merchant's bank accounts.
 *
 * A merchant's own bank-account CRUD rides `wallet.view` + an ownership check;
 * he can never name another user's id.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class InvoicesResolver {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly write: InvoicesWriteService,
    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
  ) {}

  /** 127 — the caller's merchant set when it is an ACTIVE agency, else null. */
  private async agencyIds(me: AuthContextUser): Promise<bigint[] | null> {
    const held = await this.authz.getEffectivePermissions(me.id);
    if (held.has('wallet.invoices.view') || !held.has('wallet.viewAgency')) return null;
    const sc = await this.scope.resolve(
      me.id,
      { all: 'wallet.viewAll', agency: 'wallet.viewAgency', self: 'wallet.view' },
      held,
    );
    return sc.kind === 'agency' ? sc.ids : null;
  }

  private async canViewAll(me: AuthContextUser): Promise<boolean> {
    return this.authz.hasAll(me.id, ['wallet.invoices.view']);
  }
  private async canManageBanks(me: AuthContextUser): Promise<boolean> {
    return this.authz.hasAll(me.id, ['wallet.bankAccounts.manage']);
  }

  // ── Reads ──────────────────────────────────────────────────────────────────

  @Query(() => MerchantInvoicePageModel, {
    description:
      'Merchants whose Withdrawn Balance is below zero — they owe the platform. Admin only.',
  })
  @Permissions('wallet.invoices.view')
  merchantInvoices(
    @Args() args: InvoiceListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<MerchantInvoicePageModel> {
    return this.invoices.merchantInvoices(args, me.id);
  }

  /** 127 — the agency's read-only Wallets page: only its own merchants' balances. */
  @Query(() => MerchantInvoicePageModel, { name: 'agencyMerchantInvoices' })
  @Permissions('wallet.viewAgency')
  async agencyMerchantInvoices(
    @Args() args: InvoiceListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<MerchantInvoicePageModel> {
    const ids = await this.agencyIds(me);
    if (!ids) throw AppException.forbidden();
    return this.invoices.merchantInvoices(args, me.id, {
      ids,
      token: `ag${me.id}v${await this.scope.version()}`,
    });
  }

  @Query(() => MyInvoiceModel, {
    nullable: true,
    description:
      "The caller's own outstanding invoice, or null when nothing is owed.",
  })
  @Permissions('wallet.view')
  myInvoice(
    @CurrentUser() me: AuthContextUser,
  ): Promise<MyInvoiceModel | null> {
    return this.invoices.myInvoice(me.id);
  }

  @Query(() => MyInvoiceModel, {
    nullable: true,
    description:
      "052 — the caller's own positive balance available to withdraw, or null when he is at zero or in debt.",
  })
  @Permissions('wallet.view')
  myWithdrawable(
    @CurrentUser() me: AuthContextUser,
  ): Promise<MyInvoiceModel | null> {
    return this.invoices.myWithdrawable(me.id);
  }

  @Query(() => InvoicePaymentPageModel, {
    description:
      'Invoice payment history. Staff see everyone; a merchant sees only his own.',
  })
  @Permissions('wallet.view')
  async invoicePayments(
    @Args() args: InvoicePaymentListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InvoicePaymentPageModel> {
    return this.invoices.paymentHistory(args, {
      id: me.id,
      canViewAll: await this.canViewAll(me),
    });
  }

  @Query(() => BankAccountPageModel, {
    description:
      'Bank accounts. Staff with `wallet.bankAccounts.manage` see all; a merchant sees only his own.',
  })
  @Permissions('wallet.view')
  async merchantBankAccounts(
    @Args() args: BankAccountListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BankAccountPageModel> {
    return this.invoices.bankAccounts(args, {
      id: me.id,
      agencyIds: await this.agencyIds(me),
      canManageAll: await this.canManageBanks(me),
    });
  }

  @Query(() => [BankAccountOptionModel], {
    description:
      'Compact bank-account list for the payment dialog picker. `userId` is honoured only for staff.',
  })
  @Permissions('wallet.view')
  async bankAccountOptions(
    @Args('userId', { type: () => ID, nullable: true }) userId: string | null,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BankAccountOptionModel[]> {
    const target =
      userId && (await this.canManageBanks(me)) ? BigInt(userId) : me.id;
    return this.invoices.bankAccountOptions(target);
  }

  // ── Writes ─────────────────────────────────────────────────────────────────

  @Mutation(() => InvoicePaymentModel, {
    description:
      "Admin records a settlement against a merchant's balance — a payment when he owes us, a pay-out when we owe him. The direction is the sign of his live balance. Moves the balance immediately.",
  })
  @Permissions('wallet.invoices.settle')
  async recordInvoicePayment(
    @Args('input') input: RecordInvoicePaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InvoicePaymentModel> {
    const id = await this.write.recordPayment(input, me.id);
    return this.invoices.paymentById(id, { id: me.id, canViewAll: true });
  }

  @Mutation(() => InvoicePaymentModel, {
    description:
      'Merchant submits an invoice payment for review. Nothing moves until an admin approves it.',
  })
  @Permissions('wallet.view')
  async requestInvoicePayment(
    @Args('input') input: RequestInvoicePaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InvoicePaymentModel> {
    const id = await this.write.requestPayment(input, me.id, 'invoice');
    return this.invoices.paymentById(id, { id: me.id, canViewAll: false });
  }

  @Mutation(() => InvoicePaymentModel, {
    description:
      '052 — merchant submits a withdrawal of his positive balance for review. Nothing moves until an admin approves it. Proof is required.',
  })
  @Permissions('wallet.view')
  async requestWithdrawal(
    @Args('input') input: RequestInvoicePaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InvoicePaymentModel> {
    const id = await this.write.requestPayment(input, me.id, 'withdrawal');
    return this.invoices.paymentById(id, { id: me.id, canViewAll: false });
  }

  @Mutation(() => Int, {
    description:
      '052 — zero every merchant wallet (both directions) and its pending bucket, leaving each a public transaction line. Irreversible. Returns the number of wallets affected.',
  })
  @Permissions('wallet.reset')
  async resetWallets(@CurrentUser() me: AuthContextUser): Promise<number> {
    const { affected } = await this.write.resetAllWallets(me.id);
    return affected;
  }

  @Mutation(() => Boolean, {
    description:
      "052 — zero ONE merchant's wallet (both directions) and its pending bucket, leaving a public transaction line. Irreversible. Returns false when the wallet was already zero. Same grant as the fleet-wide reset.",
  })
  @Permissions('wallet.reset')
  async resetWallet(
    @Args('userId', { type: () => ID }) userId: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    return this.write.resetOneWallet(BigInt(userId), me.id);
  }

  @Mutation(() => InvoicePaymentModel, {
    description:
      'Admin approves (moves the balance) or rejects (moves nothing) a merchant request.',
  })
  @Permissions('wallet.invoices.settle')
  async decideInvoicePayment(
    @Args('input') input: DecideInvoicePaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InvoicePaymentModel> {
    const id = await this.write.decide(input, me.id);
    return this.invoices.paymentById(id, { id: me.id, canViewAll: true });
  }

  @Mutation(() => InvoicePaymentModel, {
    description:
      'Edit an approved withdrawal / payment within 7 days: the old one is rejected and its balance move undone, then the new figures are applied as a fresh payment. One transaction.',
  })
  @Permissions('wallet.invoices.settle')
  async editInvoicePayment(
    @Args('input') input: EditInvoicePaymentInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InvoicePaymentModel> {
    const id = await this.write.editPayment(input, me.id);
    return this.invoices.paymentById(id, { id: me.id, canViewAll: true });
  }

  @Mutation(() => ID, {
    description:
      'Create or edit a bank account. Staff for anyone; a merchant for himself.',
  })
  @Permissions('wallet.view')
  async saveMerchantBankAccount(
    @Args('input') input: BankAccountInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<string> {
    const manageAll = await this.canManageBanks(me);
    // Staff may save any set of details; everyone else must fill the standard ones.
    if (!manageAll) {
      const missing = missingBankFields(input.fields);
      if (missing.length > 0) {
        throw AppException.validation(`Please fill in: ${missing.join(', ')}.`);
      }
    }
    // 127 — an agency (wallet.bankAccounts.manageAgency) may ADD / EDIT an account
    // for one of its members. It can never make it primary (a payout-redirect
    // primitive, R1): the first account becomes primary automatically, after
    // that staff or the merchant decide. Delete / set-primary stay refused.
    const held = manageAll ? null : await this.authz.getEffectivePermissions(me.id);
    if (
      held?.has('wallet.bankAccounts.manageAgency') &&
      input.userId &&
      BigInt(input.userId) !== me.id
    ) {
      const ids = await this.agencyIds(me);
      const target = BigInt(input.userId);
      if (!ids?.some((i) => i === target)) {
        throw AppException.notFound('That merchant no longer exists.');
      }
      const aid = await this.write.saveBankAccount({ ...input, isPrimary: false }, target, me.id);
      return aid.toString();
    }
    const effectiveUserId = this.resolveOwner(input.userId, me.id, manageAll);
    const id = await this.write.saveBankAccount(input, effectiveUserId, me.id);
    return id.toString();
  }

  @Mutation(() => Boolean)
  @Permissions('wallet.view')
  async deleteMerchantBankAccount(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    const manageAll = await this.canManageBanks(me);
    return this.write.deleteBankAccount(
      BigInt(id),
      manageAll ? null : me.id,
      me.id,
    );
  }

  @Mutation(() => Boolean)
  @Permissions('wallet.view')
  async setPrimaryBankAccount(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    const manageAll = await this.canManageBanks(me);
    return this.write.setPrimary(BigInt(id), manageAll ? null : me.id, me.id);
  }

  /**
   * Who a bank-account write is FOR. Staff may name any merchant; a merchant
   * gets himself no matter what he sent, and is refused outright if he tried to
   * name someone else (rather than silently rewriting it).
   */
  private resolveOwner(
    inputUserId: string | undefined,
    meId: bigint,
    manageAll: boolean,
  ): bigint {
    if (!manageAll) {
      if (inputUserId && BigInt(inputUserId) !== meId) {
        throw AppException.forbidden();
      }
      return meId;
    }
    if (!inputUserId) {
      throw AppException.validation(
        'Pick the merchant this account belongs to.',
      );
    }
    return BigInt(inputUserId);
  }
}
