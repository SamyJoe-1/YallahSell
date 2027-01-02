import { Injectable } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { numericIds, orderBy, paginate } from '../admin/admin.util';
import { duplicateKeyIndex } from '../common/db/duplicate-key';
import { liveRates } from '../common/db/live-rates';
import { AppException } from '../common/errors/app.exception';
import { intId, searchWhere } from '../common/search-query';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { PurchaseContacts, type ContactHider } from './purchase-contacts';
import {
  HIDDEN,
  maskContact,
  maskCost,
  type PurchaseCaps,
} from './purchases.access';
import { orderRef } from './purchases.calc';
import { PURCHASE_TTL, PurchasesCache } from './purchases.cache';
import { purchaseWindow } from './purchases.time';
import type {
  PurchaseSuppliersArgs,
  SavePurchaseSupplierInput,
} from './purchases.inputs';
import type {
  PurchaseBankModel,
  PurchaseCountryModel,
  PurchaseFormOptionsModel,
  PurchaseSupplierModel,
  PurchaseSupplierPageModel,
  PurchaseSupplierRowModel,
} from './purchases.models';

const D = Prisma.Decimal;

/** What we pay the supplier. The twin of orderOwed. */
export const OWED_SQL = Prisma.sql`(o.buying_total + o.tax_total + o.delivery_fees)`;
/** Orders that count as money. The twin of COUNTED_WHERE. */
export const COUNTED_ORDER_SQL = Prisma.sql`(o.deleted_at IS NULL OR o.finance_kept = 1)
  AND o.status IN ('payment_approval', 'processing', 'finished') AND o.payment_state <> 'unset'`;

type SupplierWithCountries = Prisma.PurchaseSupplierGetPayload<{
  include: { countries: true };
}>;

@Injectable()
export class PurchaseSuppliersService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: PurchasesCache,
    private readonly activity: ActivityService,
    private readonly contacts: PurchaseContacts,
  ) {}

  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.PurchaseSupplierOrderByWithRelationInput
  > = {
    name: (dir) => ({ name: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
  };

  list(
    args: PurchaseSuppliersArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseSupplierPageModel> {
    const window = purchaseWindow(args);
    return this.cache.read(
      'suppliers',
      caps,
      { args, window },
      PURCHASE_TTL.list,
      () => this.load(args, caps),
    );
  }

  private async load(
    args: PurchaseSuppliersArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseSupplierPageModel> {
    const w = purchaseWindow(args);
    const picked = numericIds(args.ids);
    const and: Prisma.PurchaseSupplierWhereInput[] = [
      { archivedAt: args.archived ? { not: null } : null },
    ];
    if (picked) and.push({ id: { in: picked } });
    else if (w.gte || w.lt) and.push({ createdAt: w });
    if (args.countryId)
      and.push({ countries: { some: { countryId: args.countryId } } });
    if (args.currency) and.push({ currencyCode: args.currency });
    if (args.owed && caps.payments) {
      const rows = await this.db.$queryRaw<{ id: number }[]>`
        SELECT DISTINCT o.supplier_id AS id FROM purchase_orders o
         WHERE ${COUNTED_ORDER_SQL} AND o.supplier_id IS NOT NULL
           AND o.paid_total < ${OWED_SQL}`;
      and.push({ id: { in: rows.map((r) => Number(r.id)) } });
    }
    const text = searchWhere<Prisma.PurchaseSupplierWhereInput>(
      args.search,
      (word) => [
        { name: { contains: word } },
        // A match on a hidden phone would tell the searcher the phone.
        ...(caps.contact
          ? [{ phone: { contains: word } }, { email: { contains: word } }]
          : []),
      ],
      (id) => {
        // Longer than any id: -1 matches nothing. A null here would become an
        // empty OR inside the AND, which Prisma drops, and every row matches.
        const n = intId(id) ?? -1;
        return caps.contact
          ? { OR: [{ id: n }, { phone: { contains: String(id) } }] }
          : { id: n };
      },
    );
    if (text) {
      const phone = caps.contact ? await this.byPhone(args.search) : [];
      and.push(phone.length ? { OR: [text, { id: { in: phone } }] } : text);
    }

    const where = { AND: and };
    const total = await this.db.purchaseSupplier.count({ where });
    const { skip, take, info } = paginate(args, total);
    const rows = await this.db.purchaseSupplier.findMany({
      where,
      include: { countries: true },
      orderBy: [
        orderBy(
          PurchaseSuppliersService.SORTS,
          args.sort,
          args.dir,
          'createdAt',
        ),
        { id: 'desc' },
      ],
      skip,
      take,
    });
    const [countries, hide, stats] = await Promise.all([
      this.countries(),
      this.contacts.hider(caps),
      this.stats(rows.map((r) => ({ id: r.id, currency: r.currencyCode }))),
    ]);
    const pay = (v = '0.00'): string | null =>
      caps.payments ? maskCost(v, caps) : null;
    return {
      pageInfo: info,
      rows: rows.map((r): PurchaseSupplierRowModel => {
        const s = stats.get(r.id);
        return {
          ...toSupplier(r, countries, caps, hide),
          productsTotal: s?.products ?? 0,
          productsProcessing: s?.processing ?? 0,
          productsFinished: s?.finished ?? 0,
          ordersCount: s?.orders ?? 0,
          balanceCurrency: s?.currency ?? r.currencyCode,
          total: pay(s?.total),
          credit: pay(s?.credit),
          paid: pay(s?.paid),
        };
      }),
    };
  }

  /** A phone typed any way finds one saved any way: only the digits count. */
  private async byPhone(search?: string | null): Promise<number[]> {
    const q = search?.trim() ?? '';
    const digits = q.replace(/\D/g, '').replace(/^0+/, '');
    if (!/^[+\d\s()-]+$/.test(q) || digits.length < 5) return [];
    const rows = await this.db.$queryRaw<{ id: number }[]>`
      SELECT id FROM purchase_suppliers
       WHERE REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '(', ''), ')', '')
             LIKE ${`%${digits}%`}`;
    return rows.map((r) => Number(r.id));
  }

  /** Product counts and balances of one page of suppliers, two grouped queries. */
  private async stats(
    suppliers: Array<{ id: number; currency: string }>,
  ): Promise<
    Map<
      number,
      {
        products: number;
        processing: number;
        finished: number;
        orders: number;
        currency: string;
        total: string;
        credit: string;
        paid: string;
      }
    >
  > {
    if (suppliers.length === 0) return new Map();
    const ids = Prisma.join(suppliers.map((s) => s.id));
    const [counts, money, rates] = await Promise.all([
      this.db.$queryRaw<
        {
          id: number;
          products: bigint;
          processing: bigint;
          finished: bigint;
          orders: bigint;
        }[]
      >`
        SELECT o.supplier_id AS id, COUNT(DISTINCT i.product_id) AS products,
               COUNT(DISTINCT CASE WHEN o.status = 'processing' THEN i.product_id END) AS processing,
               COUNT(DISTINCT CASE WHEN o.status = 'finished' THEN i.product_id END) AS finished,
               COUNT(DISTINCT o.id) AS orders
          FROM purchase_orders o LEFT JOIN purchase_order_items i ON i.order_id = o.id
         WHERE o.supplier_id IN (${ids}) AND ${COUNTED_ORDER_SQL}
         GROUP BY o.supplier_id`,
      this.db.$queryRaw<MoneyRow[]>`
        SELECT o.supplier_id AS id, ${MONEY_COLUMNS}
          FROM purchase_orders o
         WHERE o.supplier_id IN (${ids}) AND ${COUNTED_ORDER_SQL}
         GROUP BY o.supplier_id, o.currency_code`,
      liveRates(
        this.db,
        suppliers.map((s) => s.currency),
      ),
    ]);
    const byId = new Map(counts.map((c) => [Number(c.id), c]));
    return new Map(
      suppliers.map((s) => {
        const c = byId.get(s.id);
        const m = inOneCurrency(
          money.filter((r) => Number(r.id) === s.id),
          s.currency,
          rates.get(s.currency) ?? new D(1),
        );
        return [
          s.id,
          {
            products: Number(c?.products ?? 0),
            processing: Number(c?.processing ?? 0),
            finished: Number(c?.finished ?? 0),
            orders: Number(c?.orders ?? 0),
            ...m,
          },
        ];
      }),
    );
  }

  async one(id: number, caps: PurchaseCaps): Promise<PurchaseSupplierModel> {
    const row = (await this.many([id], caps)).get(id);
    if (!row) throw AppException.notFound('This supplier does not exist.');
    return row;
  }

  async many(
    ids: number[],
    caps: PurchaseCaps,
  ): Promise<Map<number, PurchaseSupplierModel>> {
    if (ids.length === 0) return new Map();
    const [rows, countries, hide] = await Promise.all([
      this.db.purchaseSupplier.findMany({
        where: { id: { in: [...new Set(ids)] } },
        include: { countries: true },
      }),
      this.countries(),
      this.contacts.hider(caps),
    ]);
    return new Map(
      rows.map((r) => [r.id, toSupplier(r, countries, caps, hide)]),
    );
  }

  /** Suppliers, countries and currencies every form of the section picks from. */
  options(caps: PurchaseCaps): Promise<PurchaseFormOptionsModel> {
    return this.cache.read(
      'options',
      caps,
      {},
      PURCHASE_TTL.reference,
      async () => {
        const [suppliers, countries, rates, hide] = await Promise.all([
          this.db.purchaseSupplier.findMany({
            where: { archivedAt: null },
            select: { id: true, name: true, logo: true, currencyCode: true },
            orderBy: { name: 'asc' },
            take: 5000,
          }),
          this.countries(),
          liveRates(this.db),
          this.contacts.hider(caps),
        ]);
        return {
          suppliers: suppliers.map((s) => ({ ...s, name: hide.name(s.name) })),
          countries: [...countries.values()],
          currencies: [...rates.keys()].sort(),
          rates: [...rates].map(([currency, rate]) => ({
            currency,
            perUsd: rate.toString(),
          })),
        };
      },
    );
  }

  async countries(): Promise<Map<number, PurchaseCountryModel>> {
    const rows = await this.db.country.findMany({
      where: { deletedAt: null },
      select: { id: true, code: true, nameEn: true, nameAr: true },
      orderBy: { nameEn: 'asc' },
    });
    return new Map(rows.map((c) => [c.id, c]));
  }

  // ── Writes ────────────────────────────────────────────────────────────────

  async save(
    input: SavePurchaseSupplierInput,
    actorId: bigint,
    caps: PurchaseCaps,
  ): Promise<number> {
    const [rates, countries] = await Promise.all([
      liveRates(this.db, [input.currencyCode]),
      this.countries(),
    ]);
    if (!rates.has(input.currencyCode)) {
      throw AppException.validation(
        `There is no exchange rate for ${input.currencyCode}.`,
      );
    }
    const countryIds = [...new Set(input.countryIds)];
    if (countryIds.some((id) => !countries.has(id))) {
      throw AppException.validation(
        'One of these countries no longer exists. Reload and try again.',
      );
    }
    if (!caps.contact && sendsContact(input)) {
      throw AppException.forbidden(
        "You can't change contact or bank details. Reload the page.",
      );
    }
    // Never with a number in it: the activity log is read by other people too.
    const clean = await this.contacts.hider({ contact: false });
    const before = input.id
      ? await this.db.purchaseSupplier.findUnique({ where: { id: input.id } })
      : null;
    const name = caps.contact
      ? input.name
      : clean.restore(before?.name ?? null, input.name, 'name');
    if (!input.sameName && plainName(name) !== plainName(before?.name ?? ''))
      await this.refuseSameName(name, input.id ?? 0);
    const base = {
      name,
      logo: input.logo ?? null,
      currencyCode: input.currencyCode,
    };
    // Someone who only sees ****** must never save it over the real number.
    const contact = caps.contact
      ? {
          phone: input.phone ?? null,
          email: input.email ?? null,
          ...(input.bank ? { bankDetails: { ...bankOf(input.bank) } } : {}),
        }
      : {};

    let id: number;
    try {
      id = await this.db.$transaction(async (tx) => {
        if (input.id === undefined || input.id === null) {
          const row = await tx.purchaseSupplier.create({
            data: { ...base, ...contact, createdBy: actorId },
            select: { id: true },
          });
          await tx.purchaseSupplierCountry.createMany({
            data: countryIds.map((countryId) => ({
              supplierId: row.id,
              countryId,
            })),
          });
          return row.id;
        }
        const r = await tx.purchaseSupplier.updateMany({
          where: { id: input.id, archivedAt: null },
          data: { ...base, ...contact },
        });
        if (r.count === 0)
          throw AppException.notFound('This supplier does not exist.');
        await tx.purchaseSupplierCountry.deleteMany({
          where: { supplierId: input.id },
        });
        await tx.purchaseSupplierCountry.createMany({
          data: countryIds.map((countryId) => ({
            supplierId: input.id!,
            countryId,
          })),
        });
        return input.id;
      });
    } catch (e) {
      const index = duplicateKeyIndex(e);
      if (index === null) throw e;
      const field = index.includes('email') ? 'email' : 'phone number';
      const where = index.includes('email')
        ? { email: input.email }
        : { phone: input.phone };
      const other = await this.db.purchaseSupplier.findFirst({
        where,
        select: { name: true, archivedAt: true },
      });
      throw AppException.validation(
        `This ${field} already belongs to ${other?.name ?? 'another supplier'}${other?.archivedAt ? ' (archived)' : ''}.`,
      );
    }
    await this.cache.bump();
    const changed =
      before && caps.contact ? changedContacts(before, input) : [];
    this.record(
      id,
      clean.name(name),
      input.id
        ? `updated${changed.length ? `, changed: ${changed.join(', ')}` : ''}`
        : 'created',
      actorId,
    );
    return id;
  }

  /** A second supplier with the same name is allowed, but never by accident. */
  private async refuseSameName(name: string, id: number): Promise<void> {
    const twin = await this.db.purchaseSupplier.findFirst({
      where: { name, id: { not: id } },
      select: { archivedAt: true },
    });
    if (twin)
      throw AppException.conflict(
        `There is already ${twin.archivedAt ? 'an archived supplier' : 'a supplier'} with this name.`,
        { rule: 'same_name' },
      );
  }

  /**
   * Refused while he has any order: a debt must never lose its supplier. Erased
   * when nothing points at him, archived when only deleted orders still do.
   */
  async remove(
    id: number,
    actorId: bigint,
    caps: PurchaseCaps,
  ): Promise<'deleted' | 'archived'> {
    const row = await this.db.purchaseSupplier.findUnique({ where: { id } });
    if (!row || row.archivedAt)
      throw AppException.notFound('This supplier does not exist.');
    const clean = await this.contacts.hider({ contact: false });
    const outcome = await this.db.$transaction(async (tx) => {
      // Locks him, so an order created right now waits and then sees the result.
      await tx.$queryRaw`SELECT id FROM purchase_suppliers WHERE id = ${id} FOR UPDATE`;
      const orders = await tx.purchaseOrder.findMany({
        where: {
          supplierId: id,
          OR: [{ deletedAt: null }, { financeKept: true }],
        },
        select: { id: true },
        orderBy: { id: 'desc' },
        take: 4,
      });
      if (orders.length > 0) {
        const money = await tx.$queryRaw<MoneyRow[]>`
          SELECT ${MONEY_COLUMNS} FROM purchase_orders o
           WHERE o.supplier_id = ${id} AND ${COUNTED_ORDER_SQL}
           GROUP BY o.currency_code`;
        const owed = money
          .map((m) => [new D(m.owed).sub(m.paid), m.currency] as const)
          .filter(([left]) => left.gt(0))
          .map(([left, currency]) => `${left.toFixed(2)} ${currency}`);
        const refs = orders.slice(0, 3).map((o) => orderRef(o.id));
        if (orders.length > 3) refs.push('more');
        throw AppException.conflict(
          `${clean.name(row.name)} can't be deleted, it has orders: ${refs.join(', ')}.` +
            (caps.payments && caps.costs && owed.length
              ? ` You still owe ${owed.join(' + ')}.`
              : ''),
          { rule: 'has_orders' },
        );
      }
      if ((await tx.purchaseOrder.count({ where: { supplierId: id } })) > 0) {
        await tx.purchaseSupplier.update({
          where: { id },
          data: { archivedAt: new Date() },
        });
        return 'archived' as const;
      }
      await tx.purchaseSupplier.delete({ where: { id } });
      return 'deleted' as const;
    });
    await this.cache.bump();
    this.record(id, clean.name(row.name), outcome, actorId);
    return outcome;
  }

  async restore(id: number, actorId: bigint): Promise<boolean> {
    const row = await this.db.purchaseSupplier.findUnique({ where: { id } });
    if (!row?.archivedAt)
      throw AppException.notFound('This supplier is not archived.');
    await this.db.purchaseSupplier.update({
      where: { id },
      data: { archivedAt: null },
    });
    await this.cache.bump();
    const clean = await this.contacts.hider({ contact: false });
    this.record(id, clean.name(row.name), 'restored', actorId);
    return true;
  }

  private record(
    id: number,
    name: string,
    what: string,
    actorId: bigint,
  ): void {
    this.activity.record({
      action: 'purchase.supplier_changed',
      entityType: 'purchase-supplier',
      entityId: id,
      entityLabel: name,
      summary: `Supplier ${name} ${what}`,
      actorId,
    });
  }
}

// ── Shared money grouping ───────────────────────────────────────────────────

export interface MoneyRow {
  id?: number;
  currency: string;
  orders: bigint;
  owed: Prisma.Decimal;
  paid: Prisma.Decimal;
  owedUsd: Prisma.Decimal;
  paidUsd: Prisma.Decimal;
}

/** Per-currency sums over alias `o`; USD through each order's frozen rate. */
export const MONEY_COLUMNS = Prisma.sql`
  o.currency_code AS currency, COUNT(*) AS orders,
  SUM(${OWED_SQL}) AS owed, SUM(o.paid_total) AS paid,
  SUM(${OWED_SQL} / o.exchange_rate) AS owedUsd,
  SUM(o.paid_total / o.exchange_rate) AS paidUsd`;

/** Exact when every order shares a currency, otherwise converted into `target`. */
export function inOneCurrency(
  rows: readonly MoneyRow[],
  target: string,
  targetRate: Prisma.Decimal,
): {
  currency: string;
  converted: boolean;
  total: string;
  credit: string;
  paid: string;
} {
  const one = rows.length === 1 ? rows[0] : null;
  const sum = (k: 'owedUsd' | 'paidUsd'): Prisma.Decimal =>
    rows.reduce((a, r) => a.add(r[k]), new D(0)).mul(targetRate);
  const owed = (one ? new D(one.owed) : sum('owedUsd')).toDecimalPlaces(2);
  const paid = (one ? new D(one.paid) : sum('paidUsd')).toDecimalPlaces(2);
  return {
    currency: one?.currency ?? target,
    converted: rows.length > 1,
    total: owed.toFixed(2),
    credit: owed.sub(paid).toFixed(2),
    paid: paid.toFixed(2),
  };
}

const BANK_FIELDS = [
  'bankName',
  'accountName',
  'accountNumber',
  'swift',
  'iban',
] as const;

/** The five known fields and nothing else, from the form or from the row. */
function bankOf(v: unknown): PurchaseBankModel {
  const from = (v ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    BANK_FIELDS.map((k) => {
      const x = from[k];
      return [k, typeof x === 'string' && x.trim() ? x.trim() : null];
    }),
  ) as unknown as PurchaseBankModel;
}

const BANK_LABEL: Record<(typeof BANK_FIELDS)[number], string> = {
  bankName: 'bank name',
  accountName: 'account holder',
  accountNumber: 'account number',
  swift: 'SWIFT',
  iban: 'IBAN',
};

/** An emptied box or ****** is what a page without the permission shows. */
const sendsContact = (i: SavePurchaseSupplierInput): boolean => {
  const bank = bankOf(i.bank);
  return [i.phone, i.email, ...BANK_FIELDS.map((k) => bank[k])].some(
    (v) => !!v && v !== HIDDEN,
  );
};

const plainName = (v: string): string => v.trim().toLowerCase();

/** What changed, never the values: this goes to the activity log. */
function changedContacts(
  before: { phone: string | null; email: string | null; bankDetails: unknown },
  input: SavePurchaseSupplierInput,
): string[] {
  const was = bankOf(before.bankDetails);
  const now = input.bank ? bankOf(input.bank) : was;
  return [
    ...(before.phone === (input.phone ?? null) ? [] : ['phone']),
    ...(before.email === (input.email ?? null) ? [] : ['email']),
    ...BANK_FIELDS.filter((k) => was[k] !== now[k]).map((k) => BANK_LABEL[k]),
  ];
}

function maskBank(v: unknown, caps: PurchaseCaps): PurchaseBankModel {
  const bank = bankOf(v);
  for (const k of BANK_FIELDS) bank[k] = maskContact(bank[k], caps);
  return bank;
}

function toSupplier(
  r: SupplierWithCountries,
  countries: Map<number, PurchaseCountryModel>,
  caps: PurchaseCaps,
  hide: ContactHider,
): PurchaseSupplierModel {
  return {
    id: r.id,
    name: hide.name(r.name),
    logo: r.logo,
    phone: maskContact(r.phone, caps),
    email: maskContact(r.email, caps),
    currencyCode: r.currencyCode,
    bank: maskBank(r.bankDetails, caps),
    countries: r.countries.flatMap((c) => countries.get(c.countryId) ?? []),
    archived: r.archivedAt !== null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
