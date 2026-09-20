import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';

/**
 * Cities, areas and dial codes.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * REFERENCE TIER, AND IT MEANS 30 DAYS
 * ─────────────────────────────────────────────────────────────────────────────
 * These three lists change when an operator adds a city — a handful of times a
 * year. Doctrine §5.1: the TTL is sized by how often the data ACTUALLY changes,
 * never by how often it is read, and freshness comes from invalidation on write
 * (`invalidateCity`/`invalidateArea` below), not from a short window. A 5-minute
 * TTL here would rebuild an identical document 8,000 times a month and hit MySQL
 * for every one of them.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * KEYED PER PARENT, NEVER "ALL"
 * ─────────────────────────────────────────────────────────────────────────────
 * `areas` is ~5.2k rows. One `geo:areas:all` document would be loaded in full to
 * answer "the areas of city 42" — the question the picker actually asks, and
 * the one idx_areas_city answers as a range scan. Per-city keys keep each
 * document in the tens of rows and mean a city edit invalidates one key.
 */
@Injectable()
export class GeoService {
  /** Reference tier. §5.1. */
  private static readonly TTL = 30 * 24 * 60 * 60;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private static cityKey = (countryId: number) => `geo:cities:${countryId}`;
  private static areaKey = (cityId: bigint | string) => `geo:areas:${cityId}`;
  private static readonly DIAL_KEY = 'geo:dialcodes';
  private static readonly COUNTRIES_KEY = 'geo:countries';
  private static readonly ALL_COUNTRIES_KEY = 'geo:countries:all';

  /**
   * The cities of one country, for the client form's picker.
   *
   * Sorted by `sortOrder` then name so the operator can float the three cities
   * that carry 80% of the volume to the top without renaming anything.
   */
  async cities(countryId: number) {
    return this.cache.getOrLoad(GeoService.cityKey(countryId), GeoService.TTL, () =>
      this.db.city.findMany({
        where: { countryId, active: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
        select: { id: true, countryId: true, nameEn: true, nameAr: true },
      }),
    );
  }

  /** The areas of one city. Loaded only after a city is chosen. */
  async areas(cityId: bigint) {
    return this.cache.getOrLoad(GeoService.areaKey(cityId), GeoService.TTL, () =>
      this.db.area.findMany({
        where: { cityId, active: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
        select: { id: true, cityId: true, nameEn: true, nameAr: true },
      }),
    );
  }

  /**
   * Every country we operate in — the market picker for any dashboard form
   * that scopes a thing to a country (integrations, landing pages, and future
   * warehouse / delivery-company screens).
   *
   * Deliberately NOT `adminCountries`: that query is
   * `@Permissions('countries.view')`, a staff grant a merchant does not hold,
   * so a merchant form pointed at it renders an empty dropdown. The list of
   * markets we ship to is no more sensitive than the city list above —
   * signed-in is the only bar (see the resolver header).
   *
   * Unlike `dialCodes` this does NOT require `phoneCode`: a market with no
   * dial prefix is still a market you can build an integration for.
   */
  async countries() {
    return this.cache.getOrLoad(
      GeoService.COUNTRIES_KEY,
      GeoService.TTL,
      () =>
        this.db.country.findMany({
          where: { active: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
          select: {
            id: true,
            code: true,
            nameEn: true,
            nameAr: true,
            flagSvg: true,
          },
        }),
    );
  }

  /**
   * Every country that exists, active market or not — for pickers that are
   * genuinely global rather than scoped to where we ship (e.g. a merchant's
   * bank account country, which has nothing to do with which markets we
   * currently operate in). Unlike `countries()` above, this intentionally
   * does NOT filter on `active`; it only excludes soft-deleted rows.
   *
   * Same bar as `countries()`: signed-in only, no staff permission, so a
   * merchant form can use it directly.
   */
  async allCountries() {
    return this.cache.getOrLoad(
      GeoService.ALL_COUNTRIES_KEY,
      GeoService.TTL,
      () =>
        this.db.country.findMany({
          where: { deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
          select: {
            id: true,
            code: true,
            nameEn: true,
            nameAr: true,
            flagSvg: true,
          },
        }),
    );
  }

  /**
   * The dial-code picker.
   *
   * Only countries that HAVE a prefix: a row without one cannot produce a valid
   * number, and offering it would let an agent save a phone with an empty code
   * — which is exactly the malformed identity `phone_e164` exists to prevent.
   */
  async dialCodes() {
    return this.cache.getOrLoad(GeoService.DIAL_KEY, GeoService.TTL, () =>
      this.db.country.findMany({
        where: { active: true, deletedAt: null, phoneCode: { not: null } },
        orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
        select: {
          id: true,
          code: true,
          phoneCode: true,
          nameEn: true,
          nameAr: true,
          flagSvg: true,
        },
      }),
    );
  }

  /**
   * Every dial code we operate, as bare strings — the input the phone
   * normaliser needs to detect a pasted prefix.
   *
   * Rides the same cached document as the picker rather than issuing its own
   * query: this runs on every client save and every webhook intake, and a
   * second round trip to MySQL for nine strings would be pure waste.
   */
  async knownDialCodes(): Promise<string[]> {
    const rows = await this.dialCodes();
    return rows.map((r) => r.phoneCode!).filter(Boolean);
  }

  /** The dial code of one country — the form's default when it opens. */
  async dialCodeFor(countryId: number): Promise<string> {
    const rows = await this.dialCodes();
    return rows.find((r) => r.id === countryId)?.phoneCode ?? '';
  }

  // ── Invalidation ───────────────────────────────────────────────────────────
  //
  // Explicit `del`, not a versioned namespace: these writes are rare and each
  // touches exactly one parent, so bumping a namespace would throw away all
  // nine countries' documents to publish one new city (§5.1).

  async invalidateCity(countryId: number): Promise<void> {
    await this.cache.del(GeoService.cityKey(countryId));
  }

  async invalidateArea(cityId: bigint): Promise<void> {
    await this.cache.del(GeoService.areaKey(cityId));
  }

  async invalidateDialCodes(): Promise<void> {
    await this.cache.del(GeoService.DIAL_KEY);
  }

  async invalidateCountries(): Promise<void> {
    await this.cache.del(GeoService.COUNTRIES_KEY);
    await this.cache.del(GeoService.ALL_COUNTRIES_KEY);
  }
}
