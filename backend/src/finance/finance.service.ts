import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ORDER_FIN_NS } from '../orders/orders.cache';
import { normalizePrefix, prefixProblem, normalizeSuffix, suffixProblem } from '../orders/order-prefix';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import {
  FEE_OPTIONS,
  findFeeOption,
  GROUPS_FOR_OPERATION,
  isValidFeeAmount,
  type FeeGroup,
} from './fee-options';
import {
  ProfileFeeLineModel,
  ProfileFeeModel,
  ProfileOperation,
  SaveProfileFeeInput,
} from './finance.models';

/** The stored document: group → { feeKey → decimal string }. */
type FeeDetails = Partial<Record<FeeGroup, Record<string, string>>>;

/**
 * Fee profiles — the price lists we charge clients from.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   key   `finance:pfees:all:v2` — THE WHOLE TABLE, one document.
 *   TTL   30 days (reference tier — freshness comes from the flush below,
 *         never from expiry).
 *   flush explicit `del` at the end of every write in this file.
 *
 * The whole table, not a key per profile, and that is a deliberate exception to
 * the usual per-entity keying. This table is a few hundred rows at its largest
 * and is CONFIGURATION: the fee engine does not want one profile, it wants "the
 * public profile for country X, operation Y", which is a lookup, not a query.
 * Holding all of it means that lookup is a Map read against an already-resident
 * object — zero Redis round trips per order line, instead of one per profile
 * touched while pricing a basket.
 *
 * Same shape and same reasoning as `CatalogProductService.fees()`, which caches
 * `country_fees` whole for exactly this reason.
 *
 * The admin list is served from the same cached array and filtered in memory.
 * At this row count, paginating in SQL would be more round trips for less
 * responsiveness — and it is the ONLY table in the dashboard where that is
 * true, so it is stated here rather than assumed.
 */
@Injectable()
export class FinanceService {
  private static readonly logger = new Logger(FinanceService.name);
  // v2 (117): rows gained `deductCost`. A document cached under the old key lacks
  // it, and a non-null GraphQL field returning undefined fails the whole list.
  // v3 (119): rows gained `idPrefix`.
  // v4 (120): rows gained `idSuffix`.
  // v5 (128): rows gained `agencyId` / `agencyLabel`.
  private static readonly KEY = 'finance:pfees:all:v5';
  /**
   * 30d. Reference tier: fee price lists change monthly at most, every write
   * in this file deletes the key explicitly, and it is a SINGLE key holding
   * the whole table. An hourly expiry re-read the entire table 24 times a day
   * to produce the identical document.
   */
  private static readonly TTL_SEC = 2_592_000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
  ) {}

  // ── Read ───────────────────────────────────────────────────────────────────

  /**
   * Every profile, resolved and ready to render.
   *
   * One query, no joins beyond the country each row already points at, and it
   * runs at most once an hour per process thanks to the single-flight in
   * `getOrLoad` — a thousand concurrent dashboard loads on a cold key produce
   * ONE of these, not a thousand.
   */
  async all(): Promise<ProfileFeeModel[]> {
    return this.cache.getOrLoad(
      FinanceService.KEY,
      FinanceService.TTL_SEC,
      () => this.load(),
    );
  }

  async list(filter?: {
    countryId?: number | null;
    operation?: ProfileOperation | null;
    /** The "Services" group — any of these. Unioned with `operation`. */
    operations?: ProfileOperation[] | null;
    public?: boolean | null;
    search?: string | null;
    /** 128 — agency profiles are HIDDEN unless the caller (the staff list page) asks. */
    includeAgency?: boolean | null;
  }): Promise<ProfileFeeModel[]> {
    const all = await this.all();
    const rows = filter?.includeAgency ? all : all.filter((r) => !r.agencyId);
    if (!filter) return rows;
    const needle = filter.search?.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (filter.countryId == null || r.countryId === filter.countryId) &&
        (filter.operation == null || r.operation === filter.operation) &&
        (!filter.operations?.length ||
          filter.operations.includes(r.operation as ProfileOperation)) &&
        (filter.public == null || r.public === filter.public) &&
        (!needle ||
          r.name.toLowerCase().includes(needle) ||
          r.countryName.toLowerCase().includes(needle)),
    );
  }

  /**
   * 128 — an agency's OWN profiles, for its read-only "View" modal: the four
   * flags as booleans and only fee lines whose amount is > 0. Served from the
   * whole-table document, filtered in memory (a few rows per agency).
   */
  async listForAgency(agencyId: bigint): Promise<ProfileFeeModel[]> {
    const want = agencyId.toString();
    return (await this.all())
      .filter((r) => r.agencyId === want)
      .map((r) => {
        const lines = r.lines.filter((l) => Number(l.amount) > 0);
        return { ...r, lines, lineCount: lines.length };
      });
  }

  async byId(id: number): Promise<ProfileFeeModel> {
    const row = (await this.all()).find((r) => Number(r.id) === id);
    if (!row) throw AppException.notFound('That fee profile no longer exists.');
    return row;
  }

  private async load(): Promise<ProfileFeeModel[]> {
    const rows = await this.db.profileFee.findMany({
      orderBy: [{ countryId: 'asc' }, { public: 'desc' }, { name: 'asc' }],
      include: {
        country: {
          select: {
            nameEn: true,
            code: true,
            flagSvg: true,
            currencyCode: true,
          },
        },
      },
    });

    const agencyIds = [...new Set(rows.flatMap((r) => (r.agencyId ? [r.agencyId] : [])))];
    const agencyUsers = agencyIds.length
      ? await this.db.users.findMany({
          where: { id: { in: agencyIds } },
          select: { id: true, username: true },
        })
      : [];
    const agencyLabel = new Map(
      agencyUsers.map((u) => [u.id.toString(), u.username ? `#${u.id} ${u.username}` : `#${u.id}`]),
    );

    return rows.map((r) => ({
      id: String(r.id),
      agencyId: r.agencyId ? String(r.agencyId) : undefined,
      agencyLabel: r.agencyId ? agencyLabel.get(r.agencyId.toString()) : undefined,
      name: r.name,
      countryId: r.countryId,
      countryName: r.country.nameEn,
      countryCode: r.country.code,
      flagSvg: r.country.flagSvg ?? undefined,
      currencyCode: r.country.currencyCode,
      operation: r.operation as ProfileOperation,
      payment: r.payment,
      deductCost: r.deductCost,
      idPrefix: r.idPrefix,
      idSuffix: r.idSuffix,
      inventory: r.inventory,
      public: r.public,
      callCenterOn: r.callCenterOn,
      logisticOn: r.logisticOn,
      lines: this.readLines(r.details),
      lineCount: this.readLines(r.details).length,
    }));
  }

  /**
   * Stored document → typed lines.
   *
   * TOLERANT ON READ, STRICT ON WRITE. A key that is no longer in the registry
   * (retired, or written by an older deploy) is SKIPPED rather than thrown on:
   * one stale key must not take out the whole Profile Fees page, and it will
   * disappear the next time somebody saves the profile. A malformed document —
   * which the DB's json_valid should already have refused — degrades to an
   * empty list and is logged, for the same reason.
   */
  private readLines(details: Prisma.JsonValue): ProfileFeeLineModel[] {
    if (!details || typeof details !== 'object' || Array.isArray(details)) {
      FinanceService.logger.warn(
        'profile_fees.details is not an object; ignoring',
      );
      return [];
    }
    const out: ProfileFeeLineModel[] = [];
    // Registry order, not document order: the form and the list must show the
    // fees in the same sequence every time, and JSON key order is an
    // implementation detail of whoever last serialized it.
    for (const opt of FEE_OPTIONS) {
      const group = (details as FeeDetails)[opt.group];
      const amount = group?.[opt.key];
      if (typeof amount !== 'string') continue;
      out.push({
        key: opt.key,
        group: opt.group,
        label: opt.label,
        labelKey: opt.labelKey,
        amount,
      });
    }
    return out;
  }

  /** The options the form renders. Retired ones are not offered. */
  options(): typeof FEE_OPTIONS {
    return FEE_OPTIONS.filter((o) => !o.retired);
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  /**
   * Create or update one profile.
   *
   * The whole row, including its document, in a single statement — so there is
   * no window in which a profile exists with half its price list. That is the
   * payoff for storing the lines as JSON rather than as child rows, where the
   * same guarantee would need an explicit transaction and a delete-then-insert.
   */
  async save(
    input: SaveProfileFeeInput,
    actorId: bigint | null,
  ): Promise<string> {
    const operation = input.operation;
    const allowed = GROUPS_FOR_OPERATION[operation];

    // A call-center profile collects no payment and holds no stock. FORCED, not
    // validated: the form disables both boxes, so a `true` arriving here is a
    // stale client or a hand-rolled request, and in both cases the right answer
    // is the business rule, not an error dialog. The DB's ck_pfees_callcenter
    // is the same rule for anything that bypasses this service entirely.
    const callCenterOnly = operation === ProfileOperation.call_center;
    const payment = callCenterOnly ? false : (input.payment ?? false);
    const inventory = callCenterOnly ? false : (input.inventory ?? false);
    // 117 — the switch only has a profit to act on while Payment is ON. With
    // Payment off it is stored as the default (true) so flipping Payment back
    // on later never resurrects a stale "off".
    const deductCost = payment ? (input.deductCost ?? true) : true;

    // 119 — blank clears it. Same rules as the form (order-prefix.ts); a stale
    // client or hand-rolled request gets the friendly message, not a DB error.
    const idPrefix = normalizePrefix(input.idPrefix);
    if (idPrefix !== null) {
      const problem = prefixProblem(idPrefix);
      if (problem) throw AppException.validation(problem);
    }

    // 120 — same treatment as idPrefix but for the suffix.
    const idSuffix = normalizeSuffix(input.idSuffix);
    if (idSuffix !== null) {
      const problem = suffixProblem(idSuffix);
      if (problem) throw AppException.validation(problem);
    }

    const details = this.buildDetails(input.lines, allowed);

    const country = await this.db.country.findFirst({
      where: { id: input.countryId, deletedAt: null },
      select: { id: true, nameEn: true },
    });
    if (!country) {
      throw AppException.validation('Pick a country that still exists.');
    }

    // 098 — the phase switches exist ONLY on a PRIVATE drop-shipping profile.
    // Everywhere else they are forced on (ck_pfees_phases is the same rule for
    // anything that bypasses this service).
    // 128 — an AGENCY profile: forced private, owned by that agency, and the
    // owner can never change after creation (same rule as a margin profile).
    const agencyId = input.agencyId ? BigInt(input.agencyId) : null;
    if (agencyId !== null) {
      const ag = await this.db.$queryRaw<{ user_id: bigint }[]>`SELECT user_id FROM agencies WHERE user_id = ${agencyId} LIMIT 1`;
      if (ag.length === 0) throw AppException.validation('Pick an agency that still exists.');
    }
    const isPublic = agencyId !== null ? false : (input.public ?? true);
    const switchable = operation === ProfileOperation.dropshipping && !isPublic;
    const callCenterOn = switchable ? (input.callCenterOn ?? true) : true;
    const logisticOn = switchable ? (input.logisticOn ?? true) : true;
    if (!callCenterOn && !logisticOn) {
      throw AppException.validation(
        'Switch at least one phase on — a profile with neither does nothing.',
      );
    }

    const data = {
      name: input.name.trim(),
      countryId: input.countryId,
      operation,
      payment,
      deductCost,
      idPrefix,
      idSuffix,
      inventory,
      callCenterOn,
      logisticOn,
      public: isPublic,
      details: details as Prisma.InputJsonValue,
    };
    const ownerData = agencyId !== null ? { agencyId } : {};

    const id = input.id ? Number(input.id) : null;
    const before = id
      ? await this.db.profileFee.findUnique({ where: { id } })
      : null;
    if (id && !before) {
      throw AppException.notFound('That fee profile no longer exists.');
    }
    // The owner is identity: it cannot be added, changed or removed on an edit.
    if (before && (before.agencyId ?? null) !== agencyId) {
      throw AppException.validation('The agency of a profile cannot be changed.');
    }

    let row: { id: number };
    try {
      row = id
        ? await this.db.profileFee.update({ where: { id }, data })
        : await this.db.profileFee.create({ data: { ...data, ...ownerData } });
    } catch (e) {
      // uq_pfees_public — the unique key is on the GENERATED column, so Prisma
      // reports a field name the operator has never seen. Translated here into
      // the rule it actually encodes, because "Unique constraint failed on
      // public_key" is a support ticket.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw AppException.conflict(
          agencyId !== null
            ? `This agency already has a ${this.operationLabel(operation)} profile for ${country.nameEn}. Edit that one.`
            : `${country.nameEn} already has a public ${this.operationLabel(operation)} profile. ` +
                'Edit that one, or make this profile private.',
        );
      }
      throw e;
    }

    await this.invalidate();
    this.activity.record({
      action: before ? 'profile-fee.updated' : 'profile-fee.created',
      entityType: 'profile-fee',
      entityId: row.id,
      entityLabel: data.name,
      summary: `${before ? 'Updated' : 'Created'} fee profile "${data.name}" (${country.nameEn})`,
      actorId,
      diff: this.diff(before, data),
    });
    return String(row.id);
  }

  /**
   * Hard delete. There is no Archive for this table (013) — it holds no
   * business history, only configuration, so a tombstone would be a row that
   * can never be meaningfully restored into a world where the price list has
   * since changed. The activity record is the surviving evidence, which is why
   * it captures the deleted document rather than just the name.
   */
  async remove(id: number, actorId: bigint | null): Promise<boolean> {
    const before = await this.db.profileFee.findUnique({ where: { id } });
    if (!before)
      throw AppException.notFound('That fee profile no longer exists.');

    await this.db.profileFee.delete({ where: { id } });
    await this.invalidate();

    this.activity.record({
      action: 'profile-fee.purged',
      entityType: 'profile-fee',
      entityId: id,
      entityLabel: before.name,
      summary: `Deleted fee profile "${before.name}"`,
      actorId,
      diff: { details: [before.details, null] },
    });
    return true;
  }

  /**
   * Input lines → the stored document, with every key checked.
   *
   * THIS IS THE VALIDATION BOUNDARY for `details`. The column is JSON so the
   * fee list can grow without a migration (013), and the price of that is that
   * nothing in the database constrains WHICH keys appear — so this function
   * must, or the column becomes the usual write-anything swamp.
   *
   * Four refusals, each a real failure mode rather than a formality:
   *   • unknown key      → a typo that would silently never be billed
   *   • wrong group      → a logistics fee on a call-center-only profile, which
   *                        would be charged by the engine and disputed later
   *   • bad amount       → "12,00", "1e3", "-5" — see isValidFeeAmount
   *   • duplicate key    → two amounts for one fee; last-write-wins is not a
   *                        decision anybody made
   */
  private buildDetails(
    lines: SaveProfileFeeInput['lines'],
    allowed: readonly FeeGroup[],
  ): FeeDetails {
    const details: FeeDetails = {};
    const seen = new Set<string>();

    for (const line of lines) {
      const opt = findFeeOption(line.key);
      if (!opt) {
        throw AppException.validation(`Unknown fee "${line.key}".`);
      }
      if (!allowed.includes(opt.group)) {
        throw AppException.validation(
          `"${opt.label}" cannot be charged on this kind of profile.`,
        );
      }
      if (seen.has(opt.key)) {
        throw AppException.validation(`"${opt.label}" is listed twice.`);
      }
      if (!isValidFeeAmount(line.amount)) {
        throw AppException.validation(
          `"${opt.label}" needs an amount like 12.00 (up to 4 decimals).`,
        );
      }
      seen.add(opt.key);
      (details[opt.group] ??= {})[opt.key] = line.amount;
    }

    // Every group this operation may price is PRESENT, even when empty. An
    // absent group and an empty one mean the same thing, and a consumer that
    // has to handle both is a consumer that will one day handle only one.
    for (const g of allowed) details[g] ??= {};
    return details;
  }

  private operationLabel(op: ProfileOperation): string {
    switch (op) {
      case ProfileOperation.call_center:
        return 'call center';
      case ProfileOperation.logistic:
        return 'logistics';
      case ProfileOperation.dropshipping:
        return 'drop-shipping';
      default:
        return 'full operation';
    }
  }

  private async invalidate(): Promise<void> {
    // `cat:lp:fees` is the landing builder's own copy of the same profiles
    // (LandingService) — two caches, one table. Saving here must clear both.
    await this.cache.del(FinanceService.KEY, 'cat:lp:fees');
    // Queue badges / pop-up estimates are built from a profile's Payment flag
    // and rates — rebuild them all.
    await this.cache.bumpVersion(ORDER_FIN_NS);
  }

  /** Changed fields only, for the activity feed. */
  private diff(
    before: Record<string, unknown> | null,
    after: Record<string, unknown>,
  ): Record<string, [unknown, unknown]> | null {
    if (!before) return null;
    const out: Record<string, [unknown, unknown]> = {};
    for (const [k, v] of Object.entries(after)) {
      const prev = before[k];
      // JSON-compare rather than `!==`: `details` is an object, and reference
      // inequality would report it changed on every save.
      if (JSON.stringify(prev) !== JSON.stringify(v)) out[k] = [prev, v];
    }
    return Object.keys(out).length ? out : null;
  }
}
