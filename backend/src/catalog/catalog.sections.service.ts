import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { Locale } from './catalog.models';
import { pickLocale } from './catalog.mappers';

/**
 * Homepage rail configuration.
 *
 * `badge` is the single column that decides section membership, and it is
 * freely editable content. Hardcoding `'Limited'` in a resolver would mean that
 * renaming a badge in the admin silently empties a homepage section — a content
 * edit causing an invisible production regression, with no error anywhere.
 *
 * So the mapping lives in `AppSetting` under `catalog.sections`. Renaming a
 * badge becomes one admin edit plus a cache bump, never a deploy.
 *
 * NOTE on rail membership: a rail whose badge matches nothing renders as an
 * EMPTY section, and an empty section is indistinguishable from a section that
 * was never built. That is exactly how the homepage came to look like the
 * Limited requirement had been skipped. If you add a rail here, confirm the
 * badge actually exists in `products.badge` first:
 *   SELECT badge, COUNT(*) FROM products GROUP BY badge;
 *
 * Read separately from SettingsService on purpose: that service maintains a
 * whitelist of BOOLEAN runtime flags mirrored into an in-process snapshot.
 * Pushing a structured JSON value through it would widen a deliberately narrow
 * contract that the auth layer depends on.
 */
export interface SectionConfig {
  /** Stable identifier used by the frontend for layout decisions. */
  key: string;
  /** The exact `products.badge` value this rail selects on. */
  badge: string;
  titleAr: string;
  titleEn: string;
  titleRu: string;
  /** How many cards the rail shows before "view more". */
  limit: number;
}

export interface ResolvedSection extends SectionConfig {
  title: string;
}

export const CATALOG_SECTIONS_KEY = 'catalog.sections';

/**
 * Seeded on first boot. `badge` values here MUST match the strings actually
 * stored in products.badge — these are taken from the live catalog
 * (`SELECT badge, COUNT(*) FROM products GROUP BY badge`), not invented.
 *
 * They are DATA, not code: adding a rail or renaming one is an admin edit of
 * the `catalog.sections` setting, and never a deploy.
 */
const DEFAULT_SECTIONS: SectionConfig[] = [
  {
    key: 'top_selling',
    badge: 'top_selling',
    titleAr: 'الأكثر مبيعاً',
    titleEn: 'Top Selling',
    titleRu: 'Хиты продаж',
    limit: 20,
  },
  {
    key: 'limited',
    badge: 'limited',
    titleAr: 'كميات محدودة',
    titleEn: 'Limited',
    titleRu: 'Ограниченная серия',
    // Two full rows of five on the homepage grid. Keep this a multiple of the
    // grid's column count — a remainder leaves an orphan row that reads as a
    // loading failure rather than a design.
    limit: 10,
  },
];

@Injectable()
export class CatalogSectionsService {
  private readonly logger = new Logger(CatalogSectionsService.name);
  /**
   * 30d. One key holding the homepage rail configuration — which sections
   * exist, their order, their titles. Edited from the admin settings screen,
   * which deletes the key in the same flow; between edits it can change only
   * by direct SQL, and the flush dashboard covers that.
   */
  private static readonly TTL = 2_592_000;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /**
   * Cache policy: key `catalog:sections`, TTL 30d, invalidated by
   * `cache.del('catalog:sections')` when the setting is edited.
   */
  async list(): Promise<SectionConfig[]> {
    return this.cache.getOrLoad(
      'catalog:sections',
      CatalogSectionsService.TTL,
      () => this.load(),
    );
  }

  async resolved(locale: Locale): Promise<ResolvedSection[]> {
    const sections = await this.list();
    return sections.map((s) => ({
      ...s,
      title: pickLocale(locale, {
        ar: s.titleAr,
        en: s.titleEn,
        ru: s.titleRu,
      }),
    }));
  }

  private async load(): Promise<SectionConfig[]> {
    const row = await this.prisma.appSetting.findUnique({
      where: { key: CATALOG_SECTIONS_KEY },
      select: { value: true },
    });
    if (!row) return DEFAULT_SECTIONS;

    const parsed = this.validate(row.value);
    if (!parsed) {
      // Degrade to defaults rather than throwing. A malformed setting must not
      // take the homepage down — it should render the known-good rails and make
      // noise in the log so the bad value gets fixed.
      this.logger.error(
        `AppSetting "${CATALOG_SECTIONS_KEY}" is malformed — falling back to defaults`,
      );
      return DEFAULT_SECTIONS;
    }
    return parsed;
  }

  /** Never trust stored JSON: it is edited by humans through an admin form. */
  private validate(value: unknown): SectionConfig[] | null {
    if (!Array.isArray(value)) return null;
    const out: SectionConfig[] = [];
    for (const raw of value) {
      if (typeof raw !== 'object' || raw === null) return null;
      const r = raw as Record<string, unknown>;
      if (
        typeof r.key !== 'string' ||
        typeof r.badge !== 'string' ||
        typeof r.titleAr !== 'string' ||
        typeof r.titleEn !== 'string' ||
        typeof r.titleRu !== 'string'
      ) {
        return null;
      }
      const limit =
        typeof r.limit === 'number' && r.limit > 0 && r.limit <= 40
          ? Math.floor(r.limit)
          : 20;
      out.push({
        key: r.key,
        badge: r.badge,
        titleAr: r.titleAr,
        titleEn: r.titleEn,
        titleRu: r.titleRu,
        limit,
      });
    }
    return out;
  }

  /** Idempotent seed so the homepage has rails on a fresh install. */
  async ensureSeeded(): Promise<void> {
    await this.prisma.appSetting.upsert({
      where: { key: CATALOG_SECTIONS_KEY },
      update: {}, // never clobber a configured value
      create: {
        key: CATALOG_SECTIONS_KEY,
        // Prisma's InputJsonValue does not accept a typed interface array
        // directly (it wants an index signature). The shape is validated on the
        // way back out by `validate()`, which is the boundary that matters —
        // this row is human-editable, so it is never trusted on read regardless
        // of what was written here.
        value: DEFAULT_SECTIONS as unknown as Prisma.InputJsonValue,
        description:
          'Homepage product rails. Each entry maps a products.badge value to a localized section title.',
      },
    });
  }
}
