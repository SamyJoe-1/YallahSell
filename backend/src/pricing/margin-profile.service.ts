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
    const rows = await this.db.marginProfile.findMany({
      orderBy: { country: { nameEn: 'asc' } },
      include: { country: { select: MarginProfileService.COUNTRY_SELECT } },
    });
    const needle = filter?.search?.trim().toLowerCase();
    return rows
      .filter(
        (r) =>
          (filter?.countryId == null || r.countryId === filter.countryId) &&
          (!needle || r.country.nameEn.toLowerCase().includes(needle)),
      )
      .map((r) => MarginProfileService.toModel(r));
  }

  async byId(id: number): Promise<MarginProfileModel> {
    const row = await this.db.marginProfile.findUnique({
      where: { id },
      include: { country: { select: MarginProfileService.COUNTRY_SELECT } },
    });
    if (!row) throw AppException.notFound('That margin profile no longer exists.');
    return MarginProfileService.toModel(row);
  }

  private static toModel(r: Row): MarginProfileModel {
    const mp = r.merchantProfit;
    const sf = r.systemFee;
    const floor =
      mp !== null && sf !== null ? mp.plus(sf).toFixed(2) : undefined;
    return {
      id: String(r.id),
      countryId: r.countryId,
      countryName: r.country.nameEn,
      countryCode: r.country.code,
      flagSvg: r.country.flagSvg ?? undefined,
      currencyCode: r.country.currencyCode,
      currencySymbol: r.country.currencySymbol ?? undefined,
      merchantProfit: mp?.toFixed(2),
      systemFee: sf?.toFixed(2),
      autoUplift: r.autoUplift?.toFixed(2),
      floor,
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

    // Keyed by country, not id — one profile per country. `upsert` on the
    // `uq_margin_country` unique key makes "add" and "edit" the same write and
    // makes a double-submit harmless.
    const before = await this.db.marginProfile.findUnique({
      where: { countryId: input.countryId },
    });
    const row = await this.db.marginProfile.upsert({
      where: { countryId: input.countryId },
      create: { countryId: input.countryId, ...amounts },
      update: amounts,
    });

    await this.rules.invalidate();
    this.activity.record({
      action: before ? 'margin-profile.updated' : 'margin-profile.created',
      entityType: 'margin-profile',
      entityId: row.id,
      entityLabel: country.nameEn,
      summary: `${before ? 'Updated' : 'Created'} margin profile for ${country.nameEn}`,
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
