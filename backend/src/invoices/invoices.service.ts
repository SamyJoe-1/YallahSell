import { worldCountryName } from './world-countries';
import { bankFields, bankLabel } from './bank-fields';
import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { merchantRef } from '../common/merchant-ref';
import { paginate } from '../admin/admin.util';
import { SortDir } from '../admin/admin.args';
import { INVOICES_LIST_NS } from './invoices.cache';
import { getOrLoadStamped, nsStamp } from '../cache/stamped';
import { afterHold, type WalletHoldRow } from '../wallet/wallet-hold';
import {
  BankAccountListArgs,
  BankAccountModel,
  BankAccountOptionModel,
  BankAccountPageModel,
  InvoiceDirectionGql,
  InvoiceListArgs,
  InvoicePaymentListArgs,
  InvoicePaymentModel,
  InvoicePaymentPageModel,
  InvoicePaymentSourceGql,
  InvoicePaymentStatusGql,
  MerchantInvoiceModel,
  MerchantInvoicePageModel,
  MyInvoiceModel,
} from './invoices.models';
import { withdrawMinimum } from './withdraw-minimum';

const D = Prisma.Decimal;
const ZERO = new D(0);

/**
 * The resolved invoice currency for one merchant.
 *
 *   currency     the single local currency of his settled rows, or 'USD' when
 *                they span more than one (owner's rule).
 *   blendedRate  src units per 1 USD, so `amountSrc = amountBase * blendedRate`.
 *                1 when the currency is USD.
 */
export interface InvoiceCurrency {
  currency: string;
  blendedRate: Prisma.Decimal;
}

/**
 * Finance → Invoices & Bank Accounts — the READ side (046).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   inv:list:{sig}    a page of the admin Invoices table. TTL 30s — same tier
 *                     as the Transactions feed; it is a staff console, not a
 *                     balance. `del`-cleared by every invoice-payment write.
 *   NOT cached        `myInvoice`, the payment history grid, the bank-account
 *                     lists — a merchant must see his just-submitted request
 *                     immediately, and these are all one bounded index read.
 *
 * SCOPE: `wallet.invoices.view` sees every merchant; `wallet.bankAccounts.manage`
 * manages every account; a plain `wallet.view` caller is pinned to their own id
 * on every path here.
 */
@Injectable()
export class InvoicesService {
  private static readonly LIST_TTL = 6 * 60 * 60;
  /** Versioned namespace for the admin Invoices table pages. */
  private static readonly NS = INVOICES_LIST_NS;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
  ) {}

  // ── Currency resolution ───────────────────────────────────────────────────

  /**
   * For each user, the invoice currency and the blended src/USD rate.
   *
   * ONE `groupBy` on `wallet_txn` for the whole page — `(user_id, status)` is
   * `idx_wtxn_status`, so this is N bounded index ranges, not a scan. A user
   * with exactly one non-null `currency_code` gets that currency; anyone with
   * two or more (or none surviving the 30-day sweep) gets USD at rate 1.
   */
  async resolveCurrencies(
    userIds: bigint[],
  ): Promise<Map<string, InvoiceCurrency>> {
    const out = new Map<string, InvoiceCurrency>();
    if (userIds.length === 0) return out;

    const groups = await this.db.walletTxn.groupBy({
      by: ['userId', 'currencyCode'],
      where: { userId: { in: userIds }, status: 'approved' },
      _sum: { grossBase: true, grossSrc: true },
    });

    const perUser = new Map<
      string,
      { code: string; base: Prisma.Decimal; src: Prisma.Decimal }[]
    >();
    for (const g of groups) {
      if (!g.currencyCode) continue;
      const key = g.userId.toString();
      let bucket = perUser.get(key);
      if (!bucket) perUser.set(key, (bucket = []));
      bucket.push({
        code: g.currencyCode,
        base: g._sum.grossBase ?? ZERO,
        src: g._sum.grossSrc ?? ZERO,
      });
    }

    for (const id of userIds) {
      const rows = perUser.get(id.toString()) ?? [];
      if (rows.length !== 1) {
        out.set(id.toString(), { currency: 'USD', blendedRate: new D(1) });
        continue;
      }
      const only = rows[0];
      // sign cancels: both sums are negative for an invoice-side merchant.
      const rate =
        only.base.isZero() || only.src.isZero()
          ? new D(1)
          : only.src.div(only.base).abs();
      out.set(id.toString(), { currency: only.code, blendedRate: rate });
    }
    return out;
  }

  // ── Admin: the Invoices table ─────────────────────────────────────────────

  async merchantInvoices(
    args: InvoiceListArgs,
    viewerId: bigint,
    /** 127 — restrict to an agency's merchant set (read-only Wallets page). */
    agency?: { ids: bigint[]; token: string } | null,
  ): Promise<MerchantInvoicePageModel> {
    const canViewPii = await this.authz.hasAll(viewerId, ['users.viewPii']);
    const search = args.search?.trim() ?? '';
    const sig = [
      agency ? agency.token : 'all',
      canViewPii ? 'pii' : 'nopii',
      args.page,
      args.perPage,
      args.dir,
      search,
    ].join('|');

    const page = await getOrLoadStamped(
      this.cache,
      `inv:list4:${sig}`,
      InvoicesService.LIST_TTL,
      nsStamp(this.cache, [InvoicesService.NS, 'admincount']),
      async () => {
        // 052 — the Wallets table is every merchant with a NON-ZERO balance, in
        // either direction. Still bounded by `idx_rollup_invoice
        // (withdrawn_base)`: a `<> 0` range is two scans from the ends, not a
        // full table read, and the vast majority of rows sit at exactly zero.
        const where: Prisma.WalletRollupWhereInput = {
          withdrawnBase: { not: 0 },
          ...(agency ? { userId: { in: agency.ids } } : {}),
        };

        // Search is on the merchant label. Ids are the only thing we can match
        // without joining the auth surface — a numeric term hits `user_id`.
        if (search && /^\d+$/.test(search)) {
          const want = BigInt(search);
          // Under an agency scope the id must ALSO be in the set (intersect).
          where.userId =
            agency && !agency.ids.some((i) => i === want) ? { in: [] } : want;
        }

        const total = await this.db.walletRollup.count({ where });
        const { skip, take, info } = paginate(args, total);

        const rollups = await this.db.walletRollup.findMany({
          where,
          // Biggest withdrawable balance first (what we owe a merchant), down
          // through zero to the biggest debts (invoices) last. `dir=asc` flips it.
          orderBy: [
            { withdrawnBase: args.dir === SortDir.asc ? 'asc' : 'desc' },
          ],
          skip,
          take,
        });

        const ids = rollups.map((r) => r.userId);
        const [labels, banks, openReqs, currencies, holds] = await Promise.all([
          this.labelsFor(ids, canViewPii),
          this.primaryBanksFor(ids),
          this.db.walletInvoicePayment.findMany({
            where: { userId: { in: ids }, status: 'pending' },
          }),
          this.resolveCurrencies(ids),
          this.db.walletHold.findMany({ where: { userId: { in: ids } } }),
        ]);
        const holdByUser = new Map(holds.map((h) => [h.userId.toString(), h]));
        const openByUser = new Map(
          openReqs.map((p) => [p.userId.toString(), p]),
        );
        const decidedLabels = await this.labelsFor(
          openReqs
            .map((p) => p.decidedBy)
            .filter((x): x is bigint => x != null),
          canViewPii,
        );

        const rows: MerchantInvoiceModel[] = rollups.map((r) => {
          const uid = r.userId.toString();
          const cur = currencies.get(uid) ?? {
            currency: 'USD',
            blendedRate: new D(1),
          };
          const direction: InvoiceDirectionGql = r.withdrawnBase.isNegative()
            ? InvoiceDirectionGql.invoice
            : InvoiceDirectionGql.withdrawal;
          // Signed, after the hold. The magnitudes below are never negative;
          // `direction` and `balanceBase` carry the sign.
          const available = InvoicesService.available(
            r.withdrawnBase,
            holdByUser.get(uid) ?? null,
            cur,
          );
          const bank = banks.get(uid) ?? null;
          const open = openByUser.get(uid) ?? null;
          return {
            userId: uid,
            userLabel: labels.get(uid) ?? null,
            direction,
            bankAccountId: bank ? bank.id.toString() : null,
            bankLabel: bank
              ? bankLabel(bank.bankName, bank.fields)
              : null,
            amountSrc: available.src.abs().toFixed(2),
            currencyCode: cur.currency,
            amountBase: available.base.abs().toFixed(2),
            balanceBase: available.base.toFixed(2),
            openRequest: open
              ? this.toPaymentRow(
                  open,
                  null,
                  decidedLabels.get(open.decidedBy?.toString() ?? '') ?? null,
                )
              : null,
          };
        });

        return { rows, pageInfo: info };
      },
    );

    // A cache HIT round-trips this page through `JSON.stringify`/`parse`
    // (CacheService.getOrLoad), which turns `openRequest.createdAt`/`decidedAt`
    // from a `Date` into a plain ISO string. The `DateTime` scalar's
    // `serialize()` only accepts `instanceof Date` — anything else silently
    // becomes null on these non-nullable fields and blows up the whole
    // response (same hazard as OrdersMapper.toPage). Normalise unconditionally
    // so a hit and a miss produce the same wire shape.
    return {
      ...page,
      rows: page.rows.map((r) => ({
        ...r,
        openRequest: r.openRequest
          ? {
              ...r.openRequest,
              createdAt: new Date(r.openRequest.createdAt),
              decidedAt: r.openRequest.decidedAt
                ? new Date(r.openRequest.decidedAt)
                : null,
            }
          : null,
      })),
    };
  }

  /** A stored balance in the wallet's currency, after its hold (143). */
  private static available(
    balance: Prisma.Decimal,
    hold: WalletHoldRow | null,
    cur: InvoiceCurrency,
  ): ReturnType<typeof afterHold> {
    const src =
      cur.currency === 'USD'
        ? balance
        : balance.mul(cur.blendedRate).toDecimalPlaces(2);
    return afterHold({ base: balance, src, currency: cur.currency }, hold, cur);
  }

  // ── Merchant: my own invoice ─────────────────────────────────────────────

  async myInvoice(userId: bigint): Promise<MyInvoiceModel | null> {
    return this.myStanding(userId, InvoiceDirectionGql.invoice);
  }

  /**
   * 052 — the caller's own POSITIVE balance, ready to withdraw, or null when
   * he is at zero or in debt. Mirror of {@link myInvoice}; the `/wallet` page's
   * "Withdraw" button reads it.
   */
  async myWithdrawable(userId: bigint): Promise<MyInvoiceModel | null> {
    return this.myStanding(userId, InvoiceDirectionGql.withdrawal);
  }

  private async myStanding(
    userId: bigint,
    want: InvoiceDirectionGql,
  ): Promise<MyInvoiceModel | null> {
    const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
    const balance = rollup?.withdrawnBase ?? ZERO;
    const have = balance.isNegative()
      ? InvoiceDirectionGql.invoice
      : InvoiceDirectionGql.withdrawal;
    if (balance.isZero() || have !== want) return null;

    const [currencies, open, hold] = await Promise.all([
      this.resolveCurrencies([userId]),
      this.db.walletInvoicePayment.findFirst({
        where: { userId, status: 'pending' },
      }),
      this.db.walletHold.findUnique({ where: { userId } }),
    ]);
    const cur = currencies.get(userId.toString()) ?? {
      currency: 'USD',
      blendedRate: new D(1),
    };
    const available = InvoicesService.available(balance, hold, cur);
    const min =
      want === InvoiceDirectionGql.withdrawal ? withdrawMinimum(cur) : null;
    return {
      direction: want,
      amountSrc: available.src.abs().toFixed(2),
      currencyCode: cur.currency,
      amountBase: available.base.abs().toFixed(2),
      blendedRate: cur.currency === 'USD' ? '1' : cur.blendedRate.toString(),
      holdSrc: available.holdSrc?.toFixed(2) ?? null,
      holdNote: hold?.note ?? null,
      minSrc: min?.src.toFixed(2) ?? null,
      minBase: min?.base.toFixed(2) ?? null,
      openRequest: open ? this.toPaymentRow(open, null, null) : null,
    };
  }

  // ── Payment history grid ─────────────────────────────────────────────────

  async paymentHistory(
    args: InvoicePaymentListArgs,
    viewer: { id: bigint; canViewAll: boolean },
  ): Promise<InvoicePaymentPageModel> {
    const where: Prisma.WalletInvoicePaymentWhereInput = {};
    if (!viewer.canViewAll) {
      where.userId = viewer.id; // pinned to self
    } else if (args.userId && /^\d+$/.test(args.userId)) {
      where.userId = BigInt(args.userId);
    }
    if (args.status) where.status = args.status;
    if (args.direction) where.direction = args.direction;

    const total = await this.db.walletInvoicePayment.count({ where });
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.walletInvoicePayment.findMany({
      where,
      orderBy: [
        { createdAt: args.dir === SortDir.asc ? 'asc' : 'desc' },
        { id: 'desc' },
      ],
      skip,
      take,
    });

    const canViewPii =
      viewer.canViewAll &&
      (await this.authz.hasAll(viewer.id, ['users.viewPii']));
    const idSet = new Set<bigint>();
    for (const r of rows) {
      idSet.add(r.userId);
      if (r.decidedBy) idSet.add(r.decidedBy);
    }
    const labels = await this.labelsFor([...idSet], canViewPii);

    return {
      rows: rows.map((r) =>
        this.toPaymentRow(
          r,
          viewer.canViewAll ? (labels.get(r.userId.toString()) ?? null) : null,
          r.decidedBy ? (labels.get(r.decidedBy.toString()) ?? null) : null,
        ),
      ),
      pageInfo: info,
    };
  }

  // ── Bank accounts ────────────────────────────────────────────────────────

  async bankAccounts(
    args: BankAccountListArgs,
    viewer: { id: bigint; canManageAll: boolean; agencyIds?: bigint[] | null },
  ): Promise<BankAccountPageModel> {
    const where: Prisma.MerchantBankAccountWhereInput = { deletedAt: null };
    const inSet = (id: bigint): boolean => viewer.agencyIds?.some((i) => i === id) ?? false;
    if (viewer.canManageAll) {
      if (args.userId && /^\d+$/.test(args.userId)) where.userId = BigInt(args.userId);
    } else if (viewer.agencyIds) {
      // 127 — an agency lists its members' accounts (+ its own).
      const want = args.userId && /^\d+$/.test(args.userId) ? BigInt(args.userId) : null;
      where.userId = want !== null ? (inSet(want) ? want : { in: [] }) : { in: viewer.agencyIds };
    } else {
      where.userId = viewer.id;
    }
    const search = args.search?.trim();
    if (search) {
      if (/^\d+$/.test(search)) {
        const want = BigInt(search);
        if (viewer.canManageAll) where.userId = want;
        else if (viewer.agencyIds) where.userId = inSet(want) ? want : { in: [] };
      } else where.bankName = { contains: search };
    }

    const total = await this.db.merchantBankAccount.count({ where });
    const { skip, take, info } = paginate(args, total);

    const rows = await this.db.merchantBankAccount.findMany({
      where,
      orderBy: [{ isPrimary: 'desc' }, { id: 'desc' }],
      skip,
      take,
    });

    const canViewPii =
      viewer.canManageAll &&
      (await this.authz.hasAll(viewer.id, ['users.viewPii']));
    const showOwner = viewer.canManageAll || !!viewer.agencyIds;
    const labels = await this.labelsFor(
      rows.map((r) => r.userId),
      canViewPii,
    );

    return {
      rows: rows.map((r) =>
        this.toBankRow(
          r,
          showOwner ? (labels.get(r.userId.toString()) ?? null) : null,
        ),
      ),
      pageInfo: info,
    };
  }

  async bankAccountOptions(
    forUserId: bigint,
  ): Promise<BankAccountOptionModel[]> {
    const rows = await this.db.merchantBankAccount.findMany({
      where: { userId: forUserId, deletedAt: null },
      orderBy: [{ isPrimary: 'desc' }, { id: 'desc' }],
    });
    return rows.map((r) => ({
      id: r.id.toString(),
      label: bankLabel(r.bankName, r.fields),
      isPrimary: r.isPrimary,
    }));
  }

  // ── Cache invalidation (called by the write service) ─────────────────────

  async invalidateLists(): Promise<void> {
    // Broad by nature — one payment can change which merchants appear and in
    // what order. Versioned namespace, never a wildcard scan (doctrine §5.1).
    await this.cache.bumpVersion(InvoicesService.NS);
  }

  // ── internals ────────────────────────────────────────────────────────────

  private toPaymentRow(
    r: Prisma.WalletInvoicePaymentGetPayload<Record<string, never>>,
    userLabel: string | null,
    decidedByLabel: string | null,
  ): InvoicePaymentModel {
    return {
      id: r.id.toString(),
      userId: r.userId.toString(),
      userLabel,
      direction: (r.direction ??
        'invoice') as unknown as InvoicePaymentModel['direction'],
      bankAccountId: r.bankAccountId?.toString() ?? null,
      bankLabel: r.bankNameSnap
        ? bankLabel(r.bankNameSnap, r.fieldsSnap)
        : null,
      amountSrc: r.amountSrc.toFixed(2),
      currencyCode: r.currencyCode,
      amountBase: r.amountBase.toFixed(2),
      proofUrl: r.proofPath ?? null,
      status: r.status as unknown as InvoicePaymentStatusGql,
      source: r.source as unknown as InvoicePaymentSourceGql,
      note: r.note ?? null,
      decidedByLabel,
      decidedAt: r.decidedAt ?? null,
      createdAt: r.createdAt,
    };
  }

  private toBankRow(
    r: Prisma.MerchantBankAccountGetPayload<Record<string, never>>,
    userLabel: string | null,
  ): BankAccountModel {
    return {
      id: r.id.toString(),
      userId: r.userId.toString(),
      userLabel,
      bankName: r.bankName,
      fields: bankFields(r.fields),
      holderName: r.holderName ?? null,
      countryName: worldCountryName(r.countryCode),
      countryCode: r.countryCode ?? null,
      isPrimary: r.isPrimary,
      createdAt: r.createdAt,
    };
  }

  private async labelsFor(
    ids: bigint[],
    canViewPii: boolean,
  ): Promise<Map<string, string>> {
    const uniq = [...new Set(ids.map((i) => i.toString()))].map((s) =>
      BigInt(s),
    );
    if (uniq.length === 0) return new Map();
    const users = await this.db.users.findMany({
      where: { id: { in: uniq } },
      select: { id: true, username: true },
    });
    return new Map(
      users.map((u) => [
        u.id.toString(),
        merchantRef(u.id, u.username, canViewPii),
      ]),
    );
  }

  private async primaryBanksFor(
    ids: bigint[],
  ): Promise<
    Map<string, Prisma.MerchantBankAccountGetPayload<Record<string, never>>>
  > {
    if (ids.length === 0) return new Map();
    const banks = await this.db.merchantBankAccount.findMany({
      where: { userId: { in: ids }, isPrimary: true, deletedAt: null },
    });
    return new Map(banks.map((b) => [b.userId.toString(), b]));
  }

  /** Resolve one payment row by id, scope-checked. Used by the write path's return. */
  async paymentById(
    id: bigint,
    viewer: { id: bigint; canViewAll: boolean },
  ): Promise<InvoicePaymentModel> {
    const r = await this.db.walletInvoicePayment.findUnique({ where: { id } });
    if (!r) throw AppException.notFound('That payment no longer exists.');
    if (!viewer.canViewAll && r.userId !== viewer.id) {
      throw AppException.notFound('That payment no longer exists.');
    }
    const canViewPii =
      viewer.canViewAll &&
      (await this.authz.hasAll(viewer.id, ['users.viewPii']));
    const labels = await this.labelsFor(
      [r.userId, ...(r.decidedBy ? [r.decidedBy] : [])],
      canViewPii,
    );
    return this.toPaymentRow(
      r,
      viewer.canViewAll ? (labels.get(r.userId.toString()) ?? null) : null,
      r.decidedBy ? (labels.get(r.decidedBy.toString()) ?? null) : null,
    );
  }
}
