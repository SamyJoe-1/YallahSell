import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ActivityService } from '../activity/activity.service';
import type { ActivityAction } from '../activity/activity.types';
import { TokenService } from '../auth/token.service';
import { GeoService } from '../geo/geo.service';
import { ConfigService } from '@nestjs/config';
import { AppException } from '../common/errors/app.exception';
import { timezoneForCountry } from '../common/datetime/country-timezone';
import { assertActorOutranksTarget } from '../authz/rank';
import { USER_SCOPE_ALLOWED_PERMISSIONS } from '../authz/user-scope-permissions';
import { AGENCY_SCOPE_ALLOWED_PERMISSIONS } from '../authz/agency-scope-permissions';
import { resolvePhoneForSave } from '../common/phone/phone.guard';
import {
  ACCESS_LINK_TTL_SEC,
  accessLinkRedisKey,
  buildAccessLinkUrl,
  hashAccessToken,
  newAccessToken,
} from '../auth/access-link';
import type {
  AreaInput,
  CityInput,
  BannerInput,
  CategoryInput,
  CollectionInput,
  CountryInput,
  LaneInput,
  PermissionInput,
  RoleInput,
  UserInput,
} from './admin.args';

/**
 * Create / update for every dashboard section.
 *
 * DELETE IS NOT HERE, on purpose. Nothing in this application hard-deletes an
 * admin-managed record; "delete" means archive, which is
 * `SoftDeleteService.archive` and goes through the cascade plans. Putting a
 * `deleteX` beside each `saveX` here would invite exactly the per-row DELETE
 * that the batch design exists to prevent.
 *
 * Three rules every method below obeys:
 *
 *  1. UPSERT, not create-or-update duplicated. `id` absent means create. One
 *     code path means the validation, the cache invalidation and the audit
 *     event cannot drift between the two operations — the usual way an edit
 *     ends up not invalidating something a create does.
 *
 *  2. INVALIDATE IN THE SAME FLOW (doctrine §5.1). Every write ends by bumping
 *     the namespaces its data is cached under. A missing bump is a defect, not
 *     a style note: the write succeeds and the storefront serves the old value
 *     until a TTL happens to expire.
 *
 *  3. EMIT AN ACTIVITY EVENT with a real diff. `record()` returns void and
 *     never throws, so the audit cannot slow down or fail the write.
 */
@Injectable()
export class AdminCrudService {
  private readonly logger = new Logger(AdminCrudService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly activity: ActivityService,
    private readonly storefront: StorefrontPublisherService,
    private readonly notifications: NotificationsService,
    private readonly tokens: TokenService,
    private readonly geo: GeoService,
    // LAST param on purpose — the focused unit spec constructs this service
    // positionally; anything appended stays undefined there and its paths
    // (mintAccessLink) are not exercised by that spec.
    private readonly config: ConfigService,
  ) {}

  private async invalidateCatalog(): Promise<void> {
    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      this.cache.bumpVersion('export'),
      this.cache.bumpVersion('lp'),
      this.cache.bumpVersion('sellcfg'),
    ]);
    // See AdminMutationsService.invalidateCatalog — the storefront is a second
    // cache tier and does not observe our version bumps.
    this.storefront.publish(['catalog']);
  }

  /**
   * Field-level diff, for the audit row.
   *
   * Only CHANGED fields, and only fields the caller actually sent — otherwise
   * every edit records every column and the trail becomes unreadable at exactly
   * the moment someone needs to find one change in it.
   */
  private diff(
    before: Record<string, unknown> | null,
    after: Record<string, unknown>,
  ): Record<string, [unknown, unknown]> {
    const out: Record<string, [unknown, unknown]> = {};
    for (const [k, v] of Object.entries(after)) {
      const prev = before?.[k];
      const norm = (x: unknown): unknown =>
        x instanceof Date ? x.toISOString() : (x?.toString?.() ?? x);
      if (before === null || norm(prev) !== norm(v)) out[k] = [prev ?? null, v ?? null];
    }
    return out;
  }

  /**
   * URL-safe slug, uniqued against the table.
   *
   * The suffix loop is bounded and the check is a real query rather than a
   * hope: `slug` carries a UNIQUE index, so a collision here is a 500 at insert
   * time instead of a field message. Concurrent creates of the same name are
   * still possible — the UNIQUE index is the actual guarantee, and the caller
   * surfaces that as a field error.
   */
  private async uniqueSlug(
    table: 'category' | 'collection',
    desired: string,
    excludeId?: number,
  ): Promise<string> {
    const base =
      desired
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 140) || 'item';

    for (let n = 0; n < 50; n++) {
      const candidate = n === 0 ? base : `${base}-${n}`;
      const clash =
        table === 'category'
          ? await this.db.category.findFirst({
              where: { slug: candidate },
              select: { id: true },
            })
          : await this.db.collection.findFirst({
              where: { slug: candidate },
              select: { id: true },
            });
      if (!clash || clash.id === excludeId) return candidate;
    }
    throw AppException.validation('Could not derive a unique slug.');
  }

  // ── Countries ──────────────────────────────────────────────────────────────

  /**
   * IDENTITY ONLY — name, code, artwork, ordering. Currency/exchange and fees
   * are written by `AdminMutationsService.updateCountryCurrency` /
   * `updateCountryFees` on their own screens; see `CountryInput`'s docblock for
   * why they were split out of this one.
   *
   * A brand-new row still ends up fully usable without this method touching
   * currency at all: `currencyCode`/`exchangeRate` carry schema defaults
   * (`USD`, `1.000000`) the moment the columns are simply absent from `data`,
   * and `country_fees` has no row until the Fees screen creates one — read
   * paths already treat a missing fee row as "unconfigured", not as an error.
   */
  async saveCountry(input: CountryInput, actorId: bigint | null): Promise<number> {
    const code = input.code.toUpperCase();

    const clash = await this.db.country.findFirst({
      where: { code, ...(input.id ? { id: { not: input.id } } : {}) },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict(`Country code ${code} is already used.`,
      );
    }

    const before = input.id
      ? await this.db.country.findUnique({ where: { id: input.id } })
      : null;

    const data = {
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      nameRu: input.nameRu,
      code,
      flagSvg: input.flagSvg,
      image: input.image ?? null,
      active: input.active,
      sortOrder: input.sortOrder,
    };

    const row = input.id
      ? await this.db.country.update({ where: { id: input.id }, data })
      : await this.db.country.create({ data });
    const id = row.id;

    await this.invalidateCatalog();
    // The dial-code / flag list read by every phone picker (order intake, the
    // order view, the customer directory) is cached under GeoService's own flat
    // `geo:dialcodes` key — no `v{N}` segment, so the catalog/admin version
    // bumps above do not touch it. Without this, a flag_svg or phone_code edit
    // stays invisible on those screens for up to the 30-day reference TTL.
    await this.geo.invalidateDialCodes();
    // Same reasoning for the non-gated `countries` picker (integrations /
    // landing-page market pickers) — its own flat `geo:countries` key, also
    // outside the versioned catalog namespace, so `invalidateCatalog` above
    // does not reach it.
    await this.geo.invalidateCountries();
    // LandingService keeps its OWN copy of the country list (`cat:lp:countries`,
    // 30d) — a second cache of the same table that `geo:countries` never reached.
    await this.cache.del('cat:lp:countries');
    this.activity.record({
      action: input.id ? 'country.updated' : 'country.created',
      entityType: 'country',
      entityId: id,
      entityLabel: input.nameEn,
      summary: `${input.id ? 'Updated' : 'Created'} country ${input.nameEn} (${code})`,
      actorId,
      diff: this.diff(before, data),
    });
    return id;
  }

  // ── Cities / Areas ─────────────────────────────────────────────────────────

  async saveCity(input: CityInput, actorId: bigint | null): Promise<string> {
    const id = input.id ? BigInt(input.id) : null;
    const nameEn = input.nameEn.trim();

    const country = await this.db.country.findFirst({
      where: { id: input.countryId, deletedAt: null },
      select: { id: true },
    });
    if (!country) throw AppException.notFound('Country not found.');

    // uq_cities_scope is (country, name_en) and archived rows still hold it, so
    // the check must see them too — otherwise the write dies on the index.
    const clash = await this.db.city.findFirst({
      where: { countryId: input.countryId, nameEn, ...(id ? { id: { not: id } } : {}) },
      select: { id: true, deletedAt: true },
    });
    if (clash) {
      throw AppException.conflict(
        clash.deletedAt
          ? `City ${nameEn} exists in the Archive for this country — restore it instead.`
          : `City ${nameEn} already exists in this country.`,
      );
    }

    const before = id ? await this.db.city.findUnique({ where: { id } }) : null;
    const data = {
      countryId: input.countryId,
      nameEn,
      nameAr: input.nameAr.trim(),
      active: input.active,
      sortOrder: input.sortOrder,
    };
    const row = id
      ? await this.db.city.update({ where: { id }, data })
      : await this.db.city.create({ data });

    await this.invalidateCatalog();
    // The client forms' city picker reads its own flat `geo:cities:{country}`
    // key — outside the versioned namespace, so it needs an explicit del. A city
    // moved between countries dirties both lists.
    await this.geo.invalidateCity(input.countryId);
    if (before && before.countryId !== input.countryId) {
      await this.geo.invalidateCity(before.countryId);
    }
    this.activity.record({
      action: id ? 'city.updated' : 'city.created',
      entityType: 'city',
      entityId: row.id,
      entityLabel: nameEn,
      summary: `${id ? 'Updated' : 'Created'} city ${nameEn}`,
      actorId,
      diff: this.diff(before, data),
    });
    return String(row.id);
  }

  async saveArea(input: AreaInput, actorId: bigint | null): Promise<string> {
    const id = input.id ? BigInt(input.id) : null;
    const cityId = BigInt(input.cityId);
    const nameEn = input.nameEn.trim();

    const city = await this.db.city.findFirst({
      where: { id: cityId, deletedAt: null },
      select: { id: true },
    });
    if (!city) throw AppException.notFound('City not found.');

    const clash = await this.db.area.findFirst({
      where: { cityId, nameEn, ...(id ? { id: { not: id } } : {}) },
      select: { id: true, deletedAt: true },
    });
    if (clash) {
      throw AppException.conflict(
        clash.deletedAt
          ? `Area ${nameEn} exists in the Archive for this city — restore it instead.`
          : `Area ${nameEn} already exists in this city.`,
      );
    }

    const before = id ? await this.db.area.findUnique({ where: { id } }) : null;
    const data = {
      cityId,
      nameEn,
      nameAr: input.nameAr.trim(),
      active: input.active,
      sortOrder: input.sortOrder,
    };
    const row = id
      ? await this.db.area.update({ where: { id }, data })
      : await this.db.area.create({ data });

    await this.invalidateCatalog();
    await this.geo.invalidateArea(cityId);
    if (before && before.cityId !== cityId) await this.geo.invalidateArea(before.cityId);
    this.activity.record({
      action: id ? 'area.updated' : 'area.created',
      entityType: 'area',
      entityId: row.id,
      entityLabel: nameEn,
      summary: `${id ? 'Updated' : 'Created'} area ${nameEn}`,
      actorId,
      diff: this.diff(before, data),
    });
    return String(row.id);
  }

  // ── Categories ─────────────────────────────────────────────────────────────

  async saveCategory(input: CategoryInput, actorId: bigint | null): Promise<number> {
    const slug = await this.uniqueSlug(
      'category',
      input.slug?.trim() || input.nameEn,
      input.id,
    );
    const before = input.id
      ? await this.db.category.findUnique({ where: { id: input.id } })
      : null;

    const data = {
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      nameRu: input.nameRu,
      slug,
      descriptionAr: input.descriptionAr ?? null,
      descriptionEn: input.descriptionEn ?? null,
      descriptionRu: input.descriptionRu ?? null,
      image: input.image ?? null,
      icon: input.icon ?? null,
      active: input.active,
      sortOrder: input.sortOrder,
    };

    const row = input.id
      ? await this.db.category.update({ where: { id: input.id }, data })
      : await this.db.category.create({ data });

    await this.invalidateCatalog();
    this.activity.record({
      action: input.id ? 'category.updated' : 'category.created',
      entityType: 'category',
      entityId: row.id,
      entityLabel: input.nameEn,
      summary: `${input.id ? 'Updated' : 'Created'} category ${input.nameEn}`,
      actorId,
      diff: this.diff(before, data),
    });
    return row.id;
  }

  // ── Collections ────────────────────────────────────────────────────────────

  async saveCollection(input: CollectionInput, actorId: bigint | null): Promise<number> {
    const slug = await this.uniqueSlug(
      'collection',
      input.slug?.trim() || input.nameEn,
      input.id,
    );
    const before = input.id
      ? await this.db.collection.findUnique({ where: { id: input.id } })
      : null;

    const data = {
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      nameRu: input.nameRu,
      slug,
      image: input.image ?? null,
      active: input.active,
      sortOrder: input.sortOrder,
    };

    const row = input.id
      ? await this.db.collection.update({ where: { id: input.id }, data })
      : await this.db.collection.create({ data });

    await this.invalidateCatalog();
    this.activity.record({
      action: input.id ? 'collection.updated' : 'collection.created',
      entityType: 'collection',
      entityId: row.id,
      entityLabel: input.nameEn,
      summary: `${input.id ? 'Updated' : 'Created'} collection ${input.nameEn}`,
      actorId,
      diff: this.diff(before, data),
    });

    // Create only — an edit to sort order or an image is not news. Same rule as
    // product.created.
    if (!input.id) {
      void this.notifications.emit({
        type: 'collection.created',
        entityType: 'collection',
        entityId: row.id,
        title: `New collection · ${input.nameEn}`,
        // Tightened — single truncated line, no dedicated page. "not on the
        // storefront yet" said the same thing in twice the space.
        body: input.active ? 'Live on the storefront.' : 'Created inactive — not live yet.',
        data: { collectionId: row.id, slug, active: input.active },
        actorId,
      });
    }
    return row.id;
  }

  // ── Banners ────────────────────────────────────────────────────────────────

  async saveBanner(input: BannerInput, actorId: bigint | null): Promise<number> {
    const before = input.id
      ? await this.db.banner.findUnique({ where: { id: input.id } })
      : null;

    // Parsed here rather than trusted: an unparseable date silently becomes
    // `Invalid Date`, which MySQL stores as a zero date and which then makes the
    // banner's display window permanently false.
    const when = (v?: string): Date | null => {
      if (!v) return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) {
        throw AppException.validation(`Invalid date: ${v}`);
      }
      return d;
    };
    const startsAt = when(input.startsAt);
    const endsAt = when(input.endsAt);
    if (startsAt && endsAt && endsAt < startsAt) {
      throw AppException.validation('The banner end date is before its start date.',
      );
    }

    const data = {
      altAr: input.altAr ?? null,
      altEn: input.altEn ?? null,
      altRu: input.altRu ?? null,
      imageAr: input.imageAr ?? null,
      imageEn: input.imageEn ?? null,
      imageRu: input.imageRu ?? null,
      imageMobileAr: input.imageMobileAr ?? null,
      imageMobileEn: input.imageMobileEn ?? null,
      imageMobileRu: input.imageMobileRu ?? null,
      href: input.href ?? null,
      isExternal: input.isExternal,
      active: input.active,
      sortOrder: input.sortOrder,
      startsAt,
      endsAt,
    };

    const row = input.id
      ? await this.db.banner.update({ where: { id: input.id }, data })
      : await this.db.banner.create({ data });

    await this.invalidateCatalog();
    this.activity.record({
      action: input.id ? 'banner.updated' : 'banner.created',
      entityType: 'banner',
      entityId: row.id,
      entityLabel: input.altEn ?? `Banner ${row.id}`,
      summary: `${input.id ? 'Updated' : 'Created'} banner ${input.altEn ?? row.id}`,
      actorId,
      diff: this.diff(before, data),
    });

    if (!input.id) {
      void this.notifications.emit({
        type: 'banner.created',
        entityType: 'banner',
        entityId: row.id,
        title: `New banner · ${input.altEn ?? `#${row.id}`}`,
        // The window is stated because it is the thing that decides whether
        // anybody will ever SEE this banner, and it is the field most often
        // filled in wrong. "Created" without it invites nobody to check.
        // Dates joined with an en dash and no "from"/"to" — the single
        // truncated line has to fit two ISO dates AND a title with no
        // dedicated page to fall back on if it doesn't.
        body: startsAt
          ? `Scheduled ${startsAt.toISOString().slice(0, 10)}${
              endsAt ? `–${endsAt.toISOString().slice(0, 10)}` : ''
            }`
          : input.active
            ? 'Live now, no schedule.'
            : 'Created inactive.',
        data: {
          bannerId: row.id,
          active: input.active,
          startsAt: startsAt?.toISOString() ?? null,
          endsAt: endsAt?.toISOString() ?? null,
        },
        actorId,
      });
    }
    return row.id;
  }

  // ── Shipping lanes ─────────────────────────────────────────────────────────

  async saveLane(input: LaneInput, actorId: bigint | null): Promise<number> {
    if (input.fromCountryId === input.toCountryId) {
      // A domestic "lane" is represented by the offer's shipsFrom equalling its
      // destination, not by a self-referencing row.
      throw AppException.validation('A lane must connect two different countries.',
      );
    }
    if (
      input.dispatchMinDays > input.dispatchMaxDays ||
      input.deliveryMinDays > input.deliveryMaxDays
    ) {
      throw AppException.validation('Minimum days cannot exceed maximum days.',
      );
    }

    const before = input.id
      ? await this.db.shippingLane.findUnique({ where: { id: input.id } })
      : null;

    const data = {
      fromCountryId: input.fromCountryId,
      toCountryId: input.toCountryId,
      dispatchMinDays: input.dispatchMinDays,
      dispatchMaxDays: input.dispatchMaxDays,
      deliveryMinDays: input.deliveryMinDays,
      deliveryMaxDays: input.deliveryMaxDays,
      active: input.active,
    };

    // uq_lane_route makes (from,to) the natural key, so an "update" that would
    // collide with an existing route must merge into it rather than fail.
    const row = await this.db.shippingLane.upsert({
      where: {
        fromCountryId_toCountryId: {
          fromCountryId: input.fromCountryId,
          toCountryId: input.toCountryId,
        },
      },
      create: data,
      update: data,
    });

    await this.invalidateCatalog();
    this.activity.record({
      action: before ? 'lane.updated' : 'lane.created',
      entityType: 'lane',
      entityId: row.id,
      entityLabel: `${input.fromCountryId} → ${input.toCountryId}`,
      summary: `${before ? 'Updated' : 'Created'} shipping lane #${row.id}`,
      actorId,
      diff: this.diff(before, data),
    });
    return row.id;
  }

  // ── Roles ──────────────────────────────────────────────────────────────────

  /**
   * Role + its permission set.
   *
   * `key` is IMMUTABLE after create. Code checks permissions through role keys
   * and seeds reference them; renaming one silently detaches every such
   * reference, and the symptom is a role that looks correct in the UI while
   * granting nothing. The display `name` is freely editable — that is the field
   * people actually want to change.
   */
  async saveRole(input: RoleInput, actorId: bigint | null): Promise<string> {
    const before = input.id
      ? await this.prisma.role.findUnique({
          where: { id: BigInt(input.id) },
          include: { permissions: { select: { permissionId: true } } },
        })
      : null;

    if (before && before.key !== input.key) {
      throw AppException.validation('A role key cannot be changed after creation — create a new role instead.',
      );
    }

    const clash = await this.prisma.role.findFirst({
      where: {
        key: input.key,
        ...(input.id ? { id: { not: BigInt(input.id) } } : {}),
      },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict(`Role key "${input.key}" is taken.`);
    }

    const data = {
      name: input.name,
      key: input.key,
      scope: input.scope as 'admin' | 'user' | 'agency',
      description: input.description ?? null,
    };

    // A user-scope role (merchant, and whatever joins it) may only ever hold
    // the permissions merchants are meant to have. Without this, a role edit
    // — through the UI or a direct DB write — can attach a staff-exclusive
    // key like `users.view` to `merchant` with nothing to catch it, and every
    // holder of that role gets it instantly on the next cache miss. See
    // USER_SCOPE_ALLOWED_PERMISSIONS for the incident this closes.
    if ((data.scope === 'user' || data.scope === 'agency') && input.permissionIds && input.permissionIds.length > 0) {
      const allowedSet = data.scope === 'agency' ? AGENCY_SCOPE_ALLOWED_PERMISSIONS : USER_SCOPE_ALLOWED_PERMISSIONS;
      const requested = await this.prisma.permission.findMany({
        where: { id: { in: input.permissionIds.map((p) => BigInt(p)) } },
        select: { key: true },
      });
      const disallowed = requested
        .map((p) => p.key)
        .filter((key) => !allowedSet.has(key));
      if (disallowed.length > 0) {
        throw AppException.validation(
          `A ${data.scope}-scope role cannot hold staff-only permission${disallowed.length === 1 ? '' : 's'}: ${disallowed.join(', ')}.`,
        );
      }
    }

    const roleId = await this.prisma.$transaction(async (tx) => {
      const role = input.id
        ? await tx.role.update({ where: { id: BigInt(input.id) }, data })
        : await tx.role.create({ data });

      if (input.permissionIds) {
        // FULL REPLACEMENT, computed as a delta so unchanged grants keep their
        // rows. Delete-all-then-insert would be simpler and would mean every
        // role edit briefly revokes every permission — a window in which a
        // concurrent request can be denied for no reason.
        const want = new Set(input.permissionIds.map((p) => BigInt(p)));
        const have = new Set(
          (
            await tx.rolePermission.findMany({
              where: { roleId: role.id },
              select: { permissionId: true },
            })
          ).map((r) => r.permissionId),
        );
        const toAdd = [...want].filter((p) => !have.has(p));
        const toRemove = [...have].filter((p) => !want.has(p));

        if (toRemove.length) {
          await tx.rolePermission.deleteMany({
            where: { roleId: role.id, permissionId: { in: toRemove } },
          });
        }
        if (toAdd.length) {
          await tx.rolePermission.createMany({
            data: toAdd.map((permissionId) => ({ roleId: role.id, permissionId })),
            skipDuplicates: true,
          });
        }
      }
      return role.id;
    });

    // A role's permissions changing affects EVERY holder, so this is a version
    // bump rather than a per-user delete — no wildcard scan, and it cannot miss
    // a user who was mid-request.
    await this.authz.invalidateAllPerms();
    await this.cache.bumpVersion('admincount');

    // recordCritical, not record: a role's permission set is a security
    // boundary, not a banner's copy. See ActivityService.recordCritical for
    // why this specific action cannot ride the batched/Kafka path — this is
    // the audit trail for exactly the class of incident that closing this
    // path exists to make traceable next time.
    // A permission-list edit gets its OWN verb, not `.updated`: it existed
    // unused in the vocabulary (see activity.types.ts) — nothing ever called
    // this specific line, which is exactly why the trail had nothing to show
    // for the incident that motivated this file. Name/description-only edits
    // still file as the generic lifecycle verb.
    const action: ActivityAction = input.permissionIds
      ? 'role.permissions_changed'
      : input.id
        ? 'role.updated'
        : 'role.created';
    await this.activity.recordCritical({
      action,
      entityType: 'role',
      entityId: String(roleId),
      entityLabel: input.name,
      summary: `${input.id ? 'Updated' : 'Created'} role ${input.name}`,
      actorId,
      diff: {
        ...this.diff(before, data),
        ...(input.permissionIds
          ? {
              permissions: [
                before?.permissions.map((p) => String(p.permissionId)) ?? [],
                input.permissionIds,
              ] as [unknown, unknown],
            }
          : {}),
      },
    });
    return String(roleId);
  }

  // ── Permissions ────────────────────────────────────────────────────────────

  async savePermission(
    input: PermissionInput,
    actorId: bigint | null,
  ): Promise<string> {
    const before = input.id
      ? await this.prisma.permission.findUnique({ where: { id: BigInt(input.id) } })
      : null;

    const clash = await this.prisma.permission.findFirst({
      where: {
        key: input.key,
        ...(input.id ? { id: { not: BigInt(input.id) } } : {}),
      },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict(`Permission "${input.key}" already exists.`,
      );
    }

    const data = {
      key: input.key,
      group: input.group,
      description: input.description ?? null,
    };

    const row = input.id
      ? await this.prisma.permission.update({ where: { id: BigInt(input.id) }, data })
      : await this.prisma.permission.create({ data });

    await this.authz.invalidateAllPerms();
    await this.cache.bumpVersion('admincount');

    // recordCritical — see the note on saveRole; the permission vocabulary
    // itself is the same security boundary a role's grants are.
    await this.activity.recordCritical({
      action: input.id ? 'permission.updated' : 'permission.created',
      entityType: 'permission',
      entityId: String(row.id),
      entityLabel: input.key,
      summary: `${input.id ? 'Updated' : 'Created'} permission ${input.key}`,
      actorId,
      diff: this.diff(before, data),
    });
    return String(row.id);
  }

  // ── Users ──────────────────────────────────────────────────────────────────

  /**
   * User identity + role membership.
   *
   * No password is ever set here — see UserInput for why. A created user lands
   * in whatever status the admin chose and completes their own credentials
   * through the existing verification flow.
   */
  async saveUser(input: UserInput, actorId: bigint | null): Promise<string> {
    const email = input.email.trim().toLowerCase();
    const clash = await this.prisma.user.findFirst({
      where: {
        email,
        ...(input.id ? { id: { not: BigInt(input.id) } } : {}),
      },
      select: { id: true },
    });
    if (clash) {
      throw AppException.conflict(`${email} is already registered.`);
    }

    const before = input.id
      ? await this.prisma.user.findUnique({
          where: { id: BigInt(input.id) },
          include: { roles: { select: { roleId: true } } },
        })
      : null;

    // The handle. Kept as-is when the form did not send one, derived from the
    // email when creating — so this dialog never has to ask for it, while the
    // NOT NULL column is always satisfied.
    const username = input.username?.trim()
      ? this.normalizeUsername(input.username)
      : (before?.username ?? (await this.deriveUsername(email)));

    const phone = resolvePhoneForSave({
      raw: input.phone,
      dialCode: input.phoneDialCode,
      country: input.countryCode,
      current: before?.phone,
    });

    const data = {
      firstName: input.firstName,
      lastName: input.lastName,
      username,
      email,
      phone,
      countryCode: input.countryCode?.toUpperCase() ?? null,
      status: input.status as 'draft' | 'active' | 'suspended' | 'banned',
      twoFactorEmail: input.twoFactorEmail,
      roleId: input.primaryRoleId ? BigInt(input.primaryRoleId) : null,
    };

    const userId = await this.withUniqueHandle(username, async () =>
      this.prisma.$transaction(async (tx) => {
        const user = input.id
          ? await tx.user.update({ where: { id: BigInt(input.id) }, data })
          : await tx.user.create({
              data: {
                ...data,
                // Country's zone on creation only — an EDIT must never overwrite a
                // zone the user (or the profile form) already chose.
                timezone: timezoneForCountry(data.countryCode),
              },
            });

        if (input.roleIds) {
          const want = new Set(input.roleIds.map((r) => BigInt(r)));
          // The primary role is a DISTINGUISHED MEMBER of the set, never a
          // second source of truth. Adding it here keeps the invariant the auth
          // spec relies on: every non-null roleId also exists as a UserRole row.
          if (data.roleId) want.add(data.roleId);

          const have = new Set(
            (
              await tx.userRole.findMany({
                where: { userId: user.id },
                select: { roleId: true },
              })
            ).map((r) => r.roleId),
          );
          const toAdd = [...want].filter((r) => !have.has(r));
          const toRemove = [...have].filter((r) => !want.has(r));

          // The agency role only works together with an `agencies` row: keep the
          // two in step so assigning it from here just works.
          const touched = [...toAdd, ...toRemove];
          const agencyIds = touched.length
            ? (await tx.role.findMany({ where: { id: { in: touched }, scope: 'agency' }, select: { id: true } })).map((r) => r.id)
            : [];
          const grantsAgency = toAdd.some((r) => agencyIds.includes(r));
          const dropsAgency = toRemove.some((r) => agencyIds.includes(r));

          if (toRemove.length) {
            await tx.userRole.deleteMany({
              where: { userId: user.id, roleId: { in: toRemove } },
            });
          }
          if (toAdd.length) {
            await tx.userRole.createMany({
              data: toAdd.map((roleId) => ({ userId: user.id, roleId })),
              skipDuplicates: true,
            });
          }
          if (grantsAgency) {
            await tx.agency.upsert({
              where: { userId: user.id },
              create: { userId: user.id, active: true, createdBy: actorId ?? user.id },
              update: { active: true },
            });
          } else if (dropsAgency) {
            await tx.agency.updateMany({ where: { userId: user.id }, data: { active: false } });
          }
        }
        return user.id;
      }),
    );

    // This user's permission set only — not a global bump. A single user's role
    // change must not cost every other session a cache miss.
    await this.authz.invalidateUserPerms(userId);
    // …and the two SNAPSHOTS that embed the columns just written. `me()` holds
    // firstName/lastName/avatar/status and the profile page holds all of them;
    // without this an admin's edit appears not to have taken for up to five
    // minutes, which reliably produces a second edit on top of the first.
    const v = await this.cache.version('authz');
    await this.cache.del(
      `auth:v${v}:me:u${userId}`,
      `auth:v${v}:profile:u${userId}`,
      `user:label:${userId}`,
      `user:uname:${userId}`,
    );
    await this.cache.bumpVersion('admincount');
    // The Orders "Assign" picker caches its operator directory for 24h under
    // this key (orders.cache.ts ORDER_AGENTS_KEY). Creating or editing a user
    // can add someone to that list (new agent) or drop them (role/status
    // changed), so clear it here — otherwise a newly created agent is
    // un-assignable until the TTL lapses. User saves are rare; an
    // unconditional DEL of one key is cheaper than deciding whether the write
    // touched an operator role. Bare literal on purpose — not worth importing
    // the orders module into admin for one string. Mirrors the same DEL in
    // AdminMutationsService.setUserRoles.
    await this.cache.del('ord:agents:all');
    // Same story for the Users list's account-manager picker (adm:acctmgr:all).
    await this.cache.del('adm:acctmgr:all');

    this.activity.record({
      action: input.id ? 'user.updated' : 'user.created',
      entityType: 'user',
      entityId: String(userId),
      entityLabel: email,
      summary: `${input.id ? 'Updated' : 'Created'} user ${email}`,
      actorId,
      diff: {
        ...this.diff(before, { ...data, roleId: data.roleId?.toString() ?? null }),
        ...(input.roleIds
          ? {
              roles: [
                before?.roles.map((r) => String(r.roleId)) ?? [],
                input.roleIds,
              ] as [unknown, unknown],
            }
          : {}),
      },
    });
    return String(userId);
  }

  /**
   * Extra permissions granted to ONE user on top of their roles — the ABAC
   * half of `AuthzService.getEffectivePermissions`. FULL REPLACEMENT, same
   * contract `roleIds` uses on `saveUser` above: the caller sends the
   * complete desired set and this diffs it against what exists, rather than
   * an add/remove pair that can drift out of sync with what the picker is
   * actually showing.
   *
   * ALLOW ONLY — see `AdminUsersService.permissionOverrides` for why a `deny`
   * row (a role permission revoked for one user) is never touched here; this
   * mutation only ever grants.
   */
  async setUserPermissionOverrides(
    userId: string,
    permissionIds: string[],
    actorId: bigint | null,
  ): Promise<boolean> {
    const uid = BigInt(userId);
    const user = await this.prisma.user.findFirst({
      where: { id: uid, deletedAt: null },
      select: { id: true, email: true },
    });
    if (!user) throw AppException.notFound('That user does not exist.');

    const want = new Set(permissionIds.map((p) => BigInt(p)));
    const have = new Set(
      (
        await this.prisma.userPermission.findMany({
          where: { userId: uid, effect: 'allow' },
          select: { permissionId: true },
        })
      ).map((r) => r.permissionId),
    );
    const toAdd = [...want].filter((p) => !have.has(p));
    const toRemove = [...have].filter((p) => !want.has(p));

    if (toAdd.length || toRemove.length) {
      await this.prisma.$transaction(async (tx) => {
        if (toRemove.length) {
          await tx.userPermission.deleteMany({
            where: { userId: uid, effect: 'allow', permissionId: { in: toRemove } },
          });
        }
        if (toAdd.length) {
          await tx.userPermission.createMany({
            data: toAdd.map((permissionId) => ({
              userId: uid,
              permissionId,
              effect: 'allow' as const,
            })),
            skipDuplicates: true,
          });
        }
      });

      // Same pair `saveUser` bumps on a role change: this user's resolved
      // permission set, and the admin reads (`overrideCount` on the row and
      // list) that embed the count just written.
      await this.authz.invalidateUserPerms(uid);
      await this.cache.bumpVersion('admincount');

      this.activity.record({
        action: 'user.permissionOverrides.updated',
        entityType: 'user',
        entityId: userId,
        entityLabel: user.email,
        summary: `Updated permission overrides for ${user.email}`,
        actorId,
        diff: {
          permissionOverrides: [
            [...have].map(String),
            [...want].map(String),
          ] as [unknown, unknown],
        },
      });
    }

    return true;
  }

  /**
   * The account kill-switch — `users.active` true/false.
   *
   * `active: false` means the target cannot sign in AND every request from a
   * session they already hold is refused. This method makes that immediate
   * rather than "within 15 minutes":
   *
   *   1. flip the column,
   *   2. revoke EVERY refresh session — a stolen or open session cannot rotate,
   *   3. write-through the cache flag the auth guards read, so the very next
   *      request from an already-issued (still-unexpired) access token is
   *      turned away too.
   *
   * The ~15-minute access-token lifetime is the only remaining window, and only
   * if steps 2–3 are somehow both missed (Redis down at exactly this moment) —
   * `TokenService.rotate` and `AuthService.finalizeLogin` re-check the column
   * from MySQL regardless.
   *
   * GUARDS (server-authoritative; the UI hides the button but never decides):
   *   • cannot disable your own account,
   *   • cannot act on an account whose role outranks yours — a non-super-admin
   *     cannot touch a super-admin, and someone with no admin-scoped role
   *     cannot touch anyone who has one.
   *
   * Idempotent: setting the state it is already in is a no-op, no audit row.
   */
  async setUserActive(
    userId: string,
    active: boolean,
    actorId: bigint | null,
  ): Promise<boolean> {
    const uid = BigInt(userId);

    if (actorId !== null && uid === actorId) {
      throw AppException.forbidden(
        'You cannot change access for your own account.',
      );
    }

    const target = await this.prisma.user.findFirst({
      where: { id: uid, deletedAt: null },
      select: {
        id: true,
        email: true,
        username: true,
        active: true,
        roles: { select: { role: { select: { key: true, scope: true } } } },
      },
    });
    if (!target) throw AppException.notFound('That user does not exist.');

    await this.assertOutranks(actorId, target.roles);

    if (target.active === active) return true;

    await this.prisma.user.update({
      where: { id: uid },
      data: { active },
    });

    // Disabling: kill every session NOW so a held refresh token is dead before
    // the access token even expires. Re-enabling does NOT restore sessions —
    // the user signs in fresh, which is the safe default.
    if (!active) await this.tokens.revokeAllForUser(uid);

    // The guards read this flag on every request; write it through so the
    // change lands on the next request, not on the next cache miss.
    await this.tokens.setAccountActiveFlag(uid, active);

    // The same snapshots `saveUser` drops on a user-row write: this user's
    // resolved permissions, their `me()` / profile snapshots, and the admin
    // counts that will now bucket them differently.
    await this.authz.invalidateUserPerms(uid);
    const v = await this.cache.version('authz');
    await this.cache.del(
      `auth:v${v}:me:u${uid}`,
      `auth:v${v}:profile:u${uid}`,
    );
    await this.cache.bumpVersion('admincount');
    // Disabling / re-enabling moves the user in or out of the pickers that only
    // list active staff.
    await this.cache.del('ord:agents:all', 'adm:acctmgr:all');

    this.activity.record({
      action: active ? 'user.enabled' : 'user.disabled',
      entityType: 'user',
      entityId: String(uid),
      entityLabel: target.email,
      summary: `${active ? 'Enabled' : 'Disabled'} account ${target.email}`,
      actorId,
      diff: { active: [!active, active] },
    });

    void this.notifications.emit({
      type: active ? 'user.enabled' : 'user.disabled',
      entityType: 'user',
      entityId: uid,
      title: `Account ${active ? 'enabled' : 'disabled'} · @${target.username}`,
      // No PII in the body — same rule as `AuthService.announceNewUser`. The
      // audience is `users.view`, which does not imply `users.viewPii`.
      body: active
        ? 'Sign-in restored.'
        : 'Signed out everywhere; new logins blocked.',
      data: { userId: String(uid), username: target.username, active },
      actorId,
    });

    return true;
  }

  /**
   * Bulk "Assign / Unassign account manager" from the Users list.
   *
   * Mirror of `OrderMutationsService.assign`: one `updateMany`, no transaction,
   * last-writer-wins — a re-assign is a legitimate correction and there is no
   * per-row precondition to race on. `managerId` null clears it.
   *
   * Guards (server-authoritative; the UI hides the action but never decides):
   *   • the manager must be an eligible account manager (active, role
   *     "moderation or above" — the `users.assignManager` holders);
   *   • only MERCHANT rows may receive one — an admin account has no account
   *     manager. Non-merchant ids in the selection are silently skipped, and
   *     the returned count is how many actually changed.
   */
  async assignAccountManager(
    actorId: bigint | null,
    userIds: bigint[],
    managerId: bigint | null,
  ): Promise<number> {
    if (managerId !== null) {
      const mgr = await this.prisma.user.findFirst({
        where: {
          id: managerId,
          deletedAt: null,
          active: true,
          roles: {
            some: {
              role: {
                key: { in: ['moderation', 'admin', 'super-admin', 'developer'] },
              },
            },
          },
        },
        select: { id: true },
      });
      if (!mgr) {
        throw AppException.validation(
          'That user is not an eligible account manager.',
        );
      }
      // A user cannot be their own account manager.
      userIds = userIds.filter((id) => id !== managerId);
    }

    // Resolve the selection down to the rows this actually changes — live
    // MERCHANT rows only (merchant is the one `scope: 'user'` role) — so the
    // audit trail and the returned count reflect reality, never the raw
    // selection.
    const targets = await this.prisma.user.findMany({
      where: {
        id: { in: userIds },
        deletedAt: null,
        roles: { some: { role: { scope: 'user' } } },
      },
      select: { id: true },
    });
    const targetIds = targets.map((t) => t.id);
    if (targetIds.length === 0) return 0;

    const affected = await this.prisma.user.updateMany({
      where: { id: { in: targetIds } },
      data: { accountManagerId: managerId },
    });

    if (affected.count > 0) {
      await this.cache.bumpVersion('admincount');
      const label =
        managerId === null
          ? null
          : (
              await this.prisma.user.findUnique({
                where: { id: managerId },
                select: { firstName: true, lastName: true, username: true },
              })
            );
      const targetLabel = label
        ? `${label.firstName} ${label.lastName}`.trim() || label.username
        : null;

      for (const id of targetIds) {
        this.activity.record({
          action:
            managerId === null
              ? 'user.account_manager_cleared'
              : 'user.account_manager_assigned',
          entityType: 'user',
          entityId: String(id),
          entityLabel: String(id),
          summary:
            managerId === null
              ? 'Account manager cleared'
              : `Account manager set to ${targetLabel ?? `user ${managerId}`}`,
          diff: {
            accountManagerId: [
              null,
              managerId === null ? null : managerId.toString(),
            ],
          },
          actorId,
        });
      }
    }

    return affected.count;
  }

  /** Admin sets any user's password — no old password required. */
  async setUserPassword(
    userId: string,
    newPassword: string,
    actorId: bigint | null,
  ): Promise<void> {
    const argon2 = await import('argon2');
    const uid = BigInt(userId);
    const hash = await argon2.hash(newPassword);
    const user = await this.prisma.user.findFirst({
      where: { id: uid, deletedAt: null },
      select: { email: true },
    });
    if (!user) throw AppException.notFound('User not found.');

    await this.prisma.user.update({ where: { id: uid }, data: { password: hash } });

    const v = await this.cache.version('authz');
    await this.cache.del(`auth:v${v}:me:u${uid}`);

    this.activity.record({
      action: 'user.password_changed',
      entityType: 'user',
      entityId: userId,
      entityLabel: user.email,
      summary: `Admin set password for ${user.email}`,
      actorId,
    });
  }

  /**
   * "You cannot act on someone more privileged than you."
   *
   * There is no numeric role rank in the schema, so privilege is read off role
   * SCOPE plus the `super-admin` key:
   *   • a `super-admin` target may only be touched by a `super-admin` actor;
   *   • any admin-scoped target may only be touched by an actor who themselves
   *     hold at least one admin-scoped role.
   * A `null` actor (system / CLI) bypasses the check.
   */
  private async assertOutranks(
    actorId: bigint | null,
    targetRoles: Array<{ role: { key: string; scope: string } }>,
  ): Promise<void> {
    if (actorId === null) return;
    const actorRoles = await this.prisma.userRole.findMany({
      where: { userId: actorId },
      select: { role: { select: { key: true, scope: true } } },
    });
    // The rule lives in authz/rank.ts — one home, shared with the Access Link
    // mint. It keys "top tier" on `developer` AND `super-admin` (the rename
    // made `developer` the holds-everything role).
    assertActorOutranksTarget(actorId, actorRoles, targetRoles);
  }

  /**
   * "Access Link" — mint a 5-minute, single-use URL that logs its holder
   * straight into `userId`'s account. Guarded resolver-side by
   * `users.accessLink` (seeded onto `developer` + `super-admin` only).
   *
   * Refuses: your own account; a target whose role outranks yours
   * (`assertOutranks`); a target that is disabled / suspended / banned — the
   * kill-switch still wins, re-enable the account first. Fails closed when
   * Redis is down (the redeem needs the fast-path key).
   *
   * One live link per target: any prior unconsumed row (and its Redis key) is
   * dropped first, so a second click invalidates the first URL.
   *
   * Returns the full clipboard URL. The raw token is in it and is NEVER stored
   * — only its sha-256 goes to `access_links.token_hash`.
   */
  async mintAccessLink(userId: string, actorId: bigint): Promise<string> {
    const uid = BigInt(userId);
    if (uid === actorId) {
      throw AppException.forbidden(
        'You cannot mint an access link for your own account.',
      );
    }

    const target = await this.prisma.user.findFirst({
      where: { id: uid, deletedAt: null },
      select: {
        id: true,
        email: true,
        username: true,
        active: true,
        status: true,
        roles: { select: { role: { select: { key: true, scope: true } } } },
      },
    });
    if (!target) throw AppException.notFound('That user does not exist.');

    await this.assertOutranks(actorId, target.roles);

    if (
      !target.active ||
      target.status === 'suspended' ||
      target.status === 'banned'
    ) {
      throw AppException.forbidden(
        'That account is disabled or banned. Re-enable it before issuing an access link.',
      );
    }

    const raw = newAccessToken();
    const tokenHash = hashAccessToken(raw);
    const expiresAt = new Date(Date.now() + ACCESS_LINK_TTL_SEC * 1000);

    const stale = await this.prisma.accessLink.findMany({
      where: { targetUserId: uid, consumedAt: null },
      select: { id: true, tokenHash: true },
    });
    if (stale.length) {
      await this.prisma.accessLink.deleteMany({
        where: { id: { in: stale.map((s) => s.id) } },
      });
      await this.cache.del(
        ...stale.map((s) => `access:link:${s.tokenHash}`),
      );
    }

    const link = await this.prisma.accessLink.create({
      data: { targetUserId: uid, createdBy: actorId, tokenHash, expiresAt },
      select: { id: true },
    });

    await this.cache.set(
      accessLinkRedisKey(raw),
      {
        linkId: link.id.toString(),
        targetUserId: uid.toString(),
        createdBy: actorId.toString(),
      },
      ACCESS_LINK_TTL_SEC,
    );

    this.activity.record({
      action: 'user.access_link_minted',
      entityType: 'user',
      entityId: String(uid),
      entityLabel: target.email,
      summary: `Minted a 5-minute access link for ${target.email}`,
      actorId,
    });

    const base =
      this.config.get<string[]>('frontendOrigins')?.[0] ??
      'http://localhost:3000';
    return buildAccessLinkUrl(base, raw);
  }

  /**
   * Same rules as ProfileService.normalizeUsername — the handle reaches a URL
   * path and an activity-log label from both entry points, so both apply the
   * same allow-list.
   */
  normalizeUsername(raw: string): string {
    const v = raw.trim().toLowerCase();
    if (v.length < 3) {
      throw AppException.validation('A handle needs at least 3 characters.');
    }
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(v)) {
      throw AppException.validation(
        'A handle may use letters, numbers, dots, underscores and hyphens, and must start with a letter or number.',
      );
    }
    return v;
  }

  /**
   * A handle for a user the form did not give one, from the email's local part
   * — the same derivation the migration applied to every existing row, so a
   * user created today looks like one created before the column existed.
   *
   * The SELECT here is a HINT, not a guarantee: two admins creating
   * `sam@a.com` and `sam@b.com` in the same millisecond both see the base free.
   * `withUniqueHandle` below is what actually settles it.
   */
  async deriveUsername(email: string): Promise<string> {
    const base =
      email
        .split('@')[0]
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '')
        .replace(/^[^a-z0-9]+/, '')
        .slice(0, 40) || 'user';

    const taken = await this.prisma.user.findUnique({
      where: { username: base },
      select: { id: true },
    });
    if (!taken) return base;
    // Suffix from the sequence, not a random number: it stays short and it is
    // still deterministic enough to recognise.
    return `${base}${Date.now().toString(36).slice(-4)}`;
  }

  /**
   * Run a write, and turn a handle collision into a message rather than a
   * driver error.
   *
   * The unique index is the authority (doctrine §5): a pre-flight SELECT cannot
   * hold across the INSERT, so the only place "is this handle free" is truly
   * decided is inside the database. This translates its answer.
   */
  async withUniqueHandle<T>(
    username: string,
    run: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const target = String(e.meta?.target ?? '');
        if (target.includes('username')) {
          throw AppException.conflict(`The handle “${username}” is taken.`);
        }
      }
      throw e;
    }
  }
}
