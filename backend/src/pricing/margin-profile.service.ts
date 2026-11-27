/**
 * MARGIN PROFILES — the CRUD side (037).
 *
 * The READ side that pricing depends on is `SellRulesService`, which pulls the
 * profile per country into one cached document. This service owns the list
 * page: add / edit / delete.
 *
 * ONE ROW PER COUNTRY (`uq_margin_country`). The country is the whole identity —
 * no name, no active flag — so `save()` is an upsert keyed by `countryId`:
 * "add a profile for Egypt" and "edit Egypt's profile" are the same write.
 *
 * COLD PATH, shaped like one: no cache on this service (the read cache lives in
 * SellRulesService), one small query per call, a hard delete like `ProfileFee`
 * (013 — configuration, not history).
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { SellRulesService } from './sell-rules.service';
import { readPrimaryMargin, validatePrimaryMargin } from './primary-margin';
import type {
  MarginProfileModel,
  SaveMarginProfileInput,
} from './margin-profile.models';

type Row = Prisma.MarginProfileGetPayload<{
  include: {
    country: {
      select: {
        nameEn: true;
        code: true;
        flagSvg: true;
        currencyCode: true;
        currencySymbol: true;
      };
    };
  };
}>;

@Injectable()
export class MarginProfileService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly rules: SellRulesService,
    private readonly activity: ActivityService,
  ) {}

  private static readonly COUNTRY_SELECT = {
    nameEn: true,
    code: true,
    flagSvg: true,
    currencyCode: true,
    currencySymbol: true,
  } as const;

  // ── Read ───────────────────────────────────────────────────────────────────

  async list(filter?: {
    countryId?: number | null;
    search?: string | null;
  }): Promise<MarginProfileModel[]> {
    const [rows, feeMap] = await Promise.all([
      this.db.marginProfile.findMany({
        orderBy: { country: { nameEn: 'asc' } },
        include: { country: { select: MarginProfileService.COUNTRY_SELECT } },
      }),
      this.rules.all(),
    ]);
    const needle = filter?.search?.trim().toLowerCase();
    const labels = await this.labels(rows.flatMap((r) => [r.merchantId, r.agencyId]));
    return rows
      .filter(
        (r) =>
          (filter?.countryId == null || r.countryId === filter.countryId) &&
          (!needle || r.country.nameEn.toLowerCase().includes(needle)),
      )
      .map((r) =>
        MarginProfileService.toModel(
          r,
          feeMap[r.countryId]?.operationFee ?? null,
          r.merchantId ? labels.get(r.merchantId) : undefined,
          r.agencyId ? labels.get(r.agencyId) : undefined,
        ),
      );
  }

  /** 128 — an agency's own (read-only) rows. Cold-ish list: a few rows per agency. */
  async listForAgency(agencyId: bigint): Promise<MarginProfileModel[]> {
    const [rows, feeMap] = await Promise.all([
      this.db.marginProfile.findMany({
        where: { agencyId },
        orderBy: { country: { nameEn: 'asc' } },
        include: { country: { select: MarginProfileService.COUNTRY_SELECT } },
      }),
      this.rules.all(),
    ]);
    return rows.map((r) =>
      MarginProfileService.toModel(r, feeMap[r.countryId]?.operationFee ?? null, undefined, undefined),
    );
  }

  async byId(id: number): Promise<MarginProfileModel> {
    const row = await this.db.marginProfile.findUnique({
      where: { id },
      include: { country: { select: MarginProfileService.COUNTRY_SELECT } },
    });
    if (!row) throw AppException.notFound('That margin profile no longer exists.');
    const feeMap = await this.rules.all();
    const labels = await this.labels([row.merchantId, row.agencyId]);
    return MarginProfileService.toModel(
      row,
      feeMap[row.countryId]?.operationFee ?? null,
      row.merchantId ? labels.get(row.merchantId) : undefined,
      row.agencyId ? labels.get(row.agencyId) : undefined,
    );
  }

  /** `#<id> <username>` for the private profiles' merchants — one query. */
  private async labels(
    ids: (bigint | null)[],
  ): Promise<Map<bigint, string>> {
    const uniq = [...new Set(ids.filter((i): i is bigint => i !== null))];
    if (uniq.length === 0) return new Map();
    const users = await this.db.users.findMany({
      where: { id: { in: uniq } },
      select: { id: true, username: true },
    });
    return new Map(
      users.map((u) => [u.id, u.username ? `#${u.id} ${u.username}` : `#${u.id}`]),
    );
  }

  private static toModel(
    r: Row,
    operationFee: string | null,
    merchantLabel?: string,
    agencyLabel?: string,
  ): MarginProfileModel {
    const mp = r.merchantProfit;
    const sf = r.systemFee;
    const floor =
      mp !== null && sf !== null ? mp.plus(sf).toFixed(2) : undefined;

    // Re-emit through `readPrimaryMargin` so the client always gets the
    // canonical `{kind, ...}` shape (the column stores it without `kind`), and a
    // legacy-malformed blob comes back as "no policy" rather than as garbage.
    const rule = readPrimaryMargin(r.primaryMargin);

    return {
      id: String(r.id),
      countryId: r.countryId,
      merchantId: r.merchantId ? String(r.merchantId) : undefined,
      merchantLabel,
      agencyId: r.agencyId ? String(r.agencyId) : undefined,
      agencyLabel,
      countryName: r.country.nameEn,
      countryCode: r.country.code,
      flagSvg: r.country.flagSvg ?? undefined,
      currencyCode: r.country.currencyCode,
      currencySymbol: r.country.currencySymbol ?? undefined,
      merchantProfit: mp?.toFixed(2),
      systemFee: sf?.toFixed(2),
      autoUplift: r.autoUplift?.toFixed(2),
      floor,
      primaryMargin: rule ? JSON.stringify(rule) : undefined,
      operationFee: operationFee ?? undefined,
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  /** `''` / null → NULL (clear). Anything else → a 2dp Decimal. */
  private static amount(
    raw: string | null | undefined,
    label: string,
  ): Prisma.Decimal | null {
    if (raw == null || raw.trim() === '') return null;
    let d: Prisma.Decimal;
    try {
      d = new Prisma.Decimal(raw.trim());
    } catch {
      throw AppException.validation(`${label} is not a number.`);
    }
    if (!d.isFinite() || d.isNegative()) {
      throw AppException.validation(`${label} cannot be negative.`);
    }
    return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  }

  /**
   * The primary policy for the write path.
   *   undefined  → the field was not sent; leave the column as it is
   *   ''         → clear to SQL NULL
   *   JSON       → parsed, structure/overlap-validated, normalised for storage;
   *                a `{"kind":"none"}` payload also clears
   */
  private static primaryMargin(
    raw: string | null | undefined,
  ): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
    if (raw === undefined) return undefined;
    const s = (raw ?? '').trim();
    if (s === '') return Prisma.DbNull;

    let parsed: unknown;
    try {
      parsed = JSON.parse(s);
    } catch {
      throw AppException.validation('Primary margin is not valid JSON.');
    }
    const rule = validatePrimaryMargin(parsed as Record<string, unknown>);
    return rule ?? Prisma.DbNull;
  }

  async save(
    input: SaveMarginProfileInput,
    actorId: bigint | null,
  ): Promise<string> {
    const country = await this.db.country.findFirst({
      where: { id: input.countryId, deletedAt: null },
      select: { id: true, nameEn: true },
    });
    if (!country) throw AppException.validation('Pick a country that still exists.');

    const merchantProfit = MarginProfileService.amount(
      input.merchantProfit,
      'Merchant profit',
    );
    const systemFee = MarginProfileService.amount(input.systemFee, 'System fee');
    const autoUplift = MarginProfileService.amount(input.autoUplift, 'Auto uplift');

    const amounts = { merchantProfit, systemFee, autoUplift };

    // PRIMARY policy (043). `undefined` (field absent) ⇒ leave the stored policy
    // untouched. `''` / `{"kind":"none"}` ⇒ clear to SQL NULL. Anything else is
    // structure- and overlap-validated by `validatePrimaryMargin`, which throws
    // a human sentence on a bad shape or crossing bands.
    const primaryMargin = MarginProfileService.primaryMargin(input.primaryMargin);

    // Keyed by country, not id — one profile per country. `upsert` on the
    // `uq_margin_country` unique key makes "add" and "edit" the same write and
    // makes a double-submit harmless.
    // 116: PUBLIC (no merchant) vs PRIVATE (one specific Services merchant).
    // The pair (country, merchant) is the identity.
    const merchantId = input.merchantId ? BigInt(input.merchantId) : null;
    if (merchantId !== null) {
      const m = await this.db.users.findFirst({
        where: { id: merchantId },
        select: { id: true },
      });
      if (!m) throw AppException.validation('Pick a merchant that still exists.');
    }
    const merchantKey = merchantId ?? 0n;
    // 128 — a third owner kind: an AGENCY (exclusive with a merchant, mirrors
    // ck_margin_owner). The agency must be a real agencies row.
    const agencyId = input.agencyId ? BigInt(input.agencyId) : null;
    if (agencyId !== null) {
      if (merchantId !== null) {
        throw AppException.validation('A margin profile belongs to a merchant OR an agency, not both.');
      }
      const ag = await this.db.$queryRaw<{ user_id: bigint }[]>`SELECT user_id FROM agencies WHERE user_id = ${agencyId} LIMIT 1`;
      if (ag.length === 0) throw AppException.validation('Pick an agency that still exists.');
    }
    const agencyKey = agencyId ?? 0n;
    const idKey = {
      countryId_merchantKey_agencyKey: { countryId: input.countryId, merchantKey, agencyKey },
    };

    const before = await this.db.marginProfile.findUnique({ where: idKey });
    const row = await this.db.marginProfile.upsert({
      where: idKey,
      create: {
        countryId: input.countryId,
        merchantId,
        merchantKey,
        agencyId,
        agencyKey,
        ...amounts,
        // On create, "clear" and "not provided" are the same as omitting it
        // (column defaults to NULL); only a real policy is written.
        ...(primaryMargin && primaryMargin !== Prisma.DbNull
          ? { primaryMargin }
          : {}),
      },
      update: {
        ...amounts,
        ...(primaryMargin !== undefined ? { primaryMargin } : {}),
      },
    });

    await this.rules.invalidate();
    this.activity.record({
      action: before ? 'margin-profile.updated' : 'margin-profile.created',
      entityType: 'margin-profile',
      entityId: row.id,
      entityLabel: country.nameEn,
      summary: `${before ? 'Updated' : 'Created'} ${agencyId ? `agency (#${agencyId})` : merchantId ? `private (merchant #${merchantId})` : 'public'} margin profile for ${country.nameEn}`,
      actorId,
    });
    return String(row.id);
  }

  /** Hard delete — configuration, not history (013), same as ProfileFee. */
  async remove(id: number, actorId: bigint | null): Promise<boolean> {
    const before = await this.db.marginProfile.findUnique({
      where: { id },
      include: { country: { select: { nameEn: true } } },
    });
    if (!before) {
      throw AppException.notFound('That margin profile no longer exists.');
    }

    await this.db.marginProfile.delete({ where: { id } });
    await this.rules.invalidate();

    this.activity.record({
      action: 'margin-profile.purged',
      entityType: 'margin-profile',
      entityId: id,
      entityLabel: before.country.nameEn,
      summary:
        `Deleted margin profile for ${before.country.nameEn}` +
        ' — that country now has no margin policy and its add-on lines cannot be auto-priced',
      actorId,
    });
    return true;
  }
}
