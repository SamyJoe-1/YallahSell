import { MerchantScopeService } from '../scope/merchant-scope.service';
import { ORDER_DOC_NS } from '../orders/orders.cache';
import { refreshPickedSkus } from './picked-skus';
import { WebhookShield } from './webhook.shield';
import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { seal } from '../common/crypto/secret-box';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AuthzService } from '../authz/authz.service';
import { GoogleOAuthService } from './google-oauth.service';
import { AppException } from '../common/errors/app.exception';
import { merchantRef } from '../common/merchant-ref';
import {
  buildMappingDocument,
  MappingError,
  ORDER_KEYS,
  PRODUCT_KEYS,
  readMappingDocument,
  type MappingDocument,
} from './integration-keys';
import {
  IntegrationDetailModel,
  IntegrationMarket,
  IntegrationModel,
  IntegrationPageModel,
  IntegrationSecretModel,
  IntegrationSigningSecretModel,
  IntegrationSkuModel,
  IntegrationState,
  IntegrationTypeGql,
  MappingModel,
  SaveIntegrationInput,
  type IntegrationListArgs,
  type SkuPickerArgs,
} from './integrations.models';

/**
 * The value we persist for a Google Sheet connection: the BARE spreadsheet id,
 * whatever the merchant pasted. Empty input ⇒ null. A non-empty value that is
 * neither a `/spreadsheets/d/<id>/…` URL nor a bare id is rejected here so the
 * form fails loudly instead of saving a row every Fetch will 404 on.
 */
function normalizeSpreadsheetId(
  raw: string | null | undefined,
  google: GoogleOAuthService,
): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const id = google.extractSpreadsheetId(trimmed);
  if (!id) {
    throw AppException.validation(
      'That does not look like a Google Sheets link. Paste the full URL from your browser.',
    );
  }
  return id;
}

/**
 * GraphQL enum value → the URL/wire spelling, which carries HYPHENS.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THIS IS *NOT* THE PRISMA VALUE. Read this before using it.
 * ─────────────────────────────────────────────────────────────────────────────
 * Three spellings of the same concept are in play:
 *
 *   `easy_order`   GraphQL enum value AND Prisma enum MEMBER NAME
 *   `easy-order`   the MySQL column value, and the webhook URL segment
 *
 * Prisma applies the `@map("easy-order")` itself: the client accepts and
 * returns the MEMBER NAME, and translating to the column value before handing
 * it to Prisma is rejected with "Invalid value for argument `type`". Because
 * `shopify` and `custom` spell identically either way, that mistake passes
 * every test that only exercises those two and breaks exactly the other half.
 *
 * So this map is for the WIRE ONLY — the webhook route segment (which must keep
 * the old app's hyphenated paths) and operator-facing text. Anything going into
 * or out of Prisma uses the member name, which is the GraphQL value unchanged.
 */
const TYPE_TO_URL: Record<IntegrationTypeGql, string> = {
  [IntegrationTypeGql.google_sheet]: 'google-sheet',
  [IntegrationTypeGql.shopify]: 'shopify',
  [IntegrationTypeGql.easy_order]: 'easy-order',
  [IntegrationTypeGql.custom]: 'custom',
  [IntegrationTypeGql.salla]: 'salla',
  [IntegrationTypeGql.lightfunnels]: 'lightfunnels',
};
/** URL spelling → GraphQL/Prisma value. Used by the webhook route only. */
export const TYPE_FROM_URL = Object.fromEntries(
  Object.entries(TYPE_TO_URL).map(([k, v]) => [v, k as IntegrationTypeGql]),
) as Record<string, IntegrationTypeGql>;
export { TYPE_TO_URL };

/** The store's webhook signing secret (Settings → Notifications → Webhooks): 64 hex characters. */
export const SHOPIFY_SECRET_RE = /^[0-9a-f]{64}$/i;

/** 137 — what an OAuth install hands `save` so the new Shopify row is born app-managed. */
export interface ShopifyAppTarget {
  shopDomain: string;
  adminTokenEnc: Uint8Array;
  refreshTokenEnc: Uint8Array | null;
  tokenExpiresAt: Date;
  refreshExpiresAt: Date | null;
  scopes: string;
}
const SHOPIFY_SECRET_MESSAGE =
  'That is not a Shopify signing secret. Copy the 64-character value (digits and letters a-f) from Settings → Notifications → Webhooks.';

/** Which types receive an inbound webhook (and therefore hold a secret). */
const PUSH_TYPES = new Set([
  IntegrationTypeGql.shopify,
  IntegrationTypeGql.easy_order,
  IntegrationTypeGql.custom,
  IntegrationTypeGql.salla,
  IntegrationTypeGql.lightfunnels,
]);
/** Which types carry a merchant-authored field mapping. */
const MAPPED_TYPES = new Set([
  IntegrationTypeGql.custom,
  IntegrationTypeGql.google_sheet,
]);

/**
 * Stores → Integrations.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   key   `cat:int:v{N}:user:{userId}` — one merchant's whole list.
 *   TTL   24h — IDENTITY tier. This is the merchant's own configuration: read
 *         every time he opens the Stores section, changed a handful of times a
 *         year. A shorter TTL would rebuild an identical document all day.
 *   flush `bumpVersion('int')` on every write below.
 *
 * ONE KEY PER OWNER, not per row: a merchant has single-digit integrations and
 * the screen wants all of them, so per-row keys would be N round trips to
 * assemble one page. Versioned namespace rather than targeted `del` because a
 * write can move a row between owners (admin reassignment) and a targeted
 * delete would leave the old owner's list stale.
 *
 * THE ADMIN LIST IS NOT CACHED, and that is deliberate. It spans every
 * merchant, so its keyspace is the filter combinations — unbounded — while its
 * readership is a handful of operators. Caching it would trade memory for
 * nothing. It pages in SQL instead.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE WEBHOOK SECRET
 * ─────────────────────────────────────────────────────────────────────────────
 * 256 bits from `randomBytes`, returned to the caller exactly once, stored only
 * as a SHA-256 digest. Consequences, all intended:
 *   • a dump of this table forges nothing
 *   • we cannot show the URL again — the UI says so at the moment it shows it
 *   • rotation is instant and does not disturb the integration's identity
 */
@Injectable()
export class IntegrationsService {
  private static readonly logger = new Logger(IntegrationsService.name);
  static readonly NS = 'int';
  private static readonly TTL_SEC = 86_400;
  /** Collision retries for the 7-digit id. See the migration header. */
  private static readonly ID_ATTEMPTS = 12;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly auth: PrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly authz: AuthzService,
    private readonly config: ConfigService,
    private readonly google: GoogleOAuthService,
    private readonly shield: WebhookShield,
    private readonly scope: MerchantScopeService,
  ) {}

  /**
   * 127 — the merchant set of an ACTIVE agency caller (members + itself), or
   * null for anyone else (including staff, who use `viewAll`). One cached read.
   */
  private async agencyIds(actorId: bigint): Promise<bigint[] | null> {
    const held = await this.authz.getEffectivePermissions(actorId);
    if (held.has('integrations.viewAll') || !held.has('integrations.viewAgency')) return null;
    const sc = await this.scope.resolve(
      actorId,
      { all: 'integrations.viewAll', agency: 'integrations.viewAgency', self: 'integrations.view' },
      held,
    );
    return sc.kind === 'agency' ? sc.ids : null;
  }

  // ── Identity & scope ───────────────────────────────────────────────────────

  /**
   * Whose rows may this caller see or touch?
   *
   * Returns null for an operator holding `integrations.viewAll` (the whole
   * platform), or the caller's own id for everyone else. THE ONLY PLACE this
   * decision is made — every query below takes its owner filter from here, so
   * there is no path where a missing `where` clause silently widens scope.
   */
  private async scopeFor(
    actorId: bigint,
    requestedUserId?: string | null,
  ): Promise<bigint | null> {
    const isOperator = await this.authz.hasAny(actorId, [
      'integrations.viewAll',
    ]);
    if (!isOperator) {
      // 127 — an agency may name one of ITS merchants; anything else is "mine".
      const ag = requestedUserId ? await this.agencyIds(actorId) : null;
      if (ag && /^\d+$/.test(requestedUserId as string)) {
        const want = BigInt(requestedUserId as string);
        if (!ag.some((i) => i === want)) {
          throw AppException.notFound('That merchant no longer exists.');
        }
        return want;
      }
      return actorId;
    }
    // Operator asking for one merchant's rows; otherwise unrestricted.
    if (requestedUserId) {
      try {
        return BigInt(requestedUserId);
      } catch {
        throw AppException.validation('That merchant id is not valid.');
      }
    }
    return null;
  }

  /** Disable / Enable are operator actions: a merchant must never lift a block on his own webhook. */
  async assertOperator(actorId: bigint): Promise<void> {
    if (!(await this.authz.hasAny(actorId, ['integrations.viewAll'])))
      throw AppException.notFound('That integration no longer exists.');
  }

  // ── Read ───────────────────────────────────────────────────────────────────

  async list(
    args: IntegrationListArgs,
    actorId: bigint,
  ): Promise<IntegrationPageModel> {
    const owner = await this.scopeFor(actorId, args.userId);
    const canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);

    // 127 — an agency with no merchant picked sees every row of its set
    // (paged in SQL like the staff list; never the per-owner cached document).
    if (owner === actorId && !args.userId) {
      const ag = await this.agencyIds(actorId);
      if (ag) {
        return this.withFailedCounts(await this.listFromDb(args, ag, canViewPii));
      }
    }

    // A merchant's own list is small, cached whole, and filtered in memory —
    // one Redis GET serves a page change. The cross-merchant list is unbounded
    // and pages in SQL. Same screen, two access patterns, stated rather than
    // blurred.
    if (owner !== null && !args.userId) {
      const all = await this.byOwner(owner, canViewPii);
      return this.withFailedCounts(
        this.paginate(this.sortInMemory(this.filterInMemory(all, args), args), args),
      );
    }
    return this.withFailedCounts(await this.listFromDb(args, owner, canViewPii));
  }

  /**
   * Failed deliveries in the last 48h, per row of THIS page.
   *
   * Overlaid AFTER the cache on purpose: the count is clock-derived (a job
   * ages out of the window with no write), so a cached value would be false
   * the moment it was read. One grouped query over at most `perPage` ids,
   * served by `uq_intake_event` (integration_id leads).
   * "Failed" = the intake job is `dead` (gave up) or `retrying` (failing now).
   */
  private async withFailedCounts(
    page: IntegrationPageModel,
  ): Promise<IntegrationPageModel> {
    if (page.rows.length === 0) return page;
    let counts = new Map<string, number>();
    let created = new Map<string, number>();
    try {
      const since = new Date(Date.now() - 48 * 3_600_000);
      const ids = page.rows.map((r) => r.id);
      const [failed, done] = await Promise.all([
        this.db.integrationIntakeJob.groupBy({
          by: ['integrationId'],
          where: { integrationId: { in: ids }, status: { in: ['dead', 'retrying'] as never }, createdAt: { gte: since } },
          _count: { _all: true },
        }),
        // ORDERS ACTUALLY CREATED: a job that finished (`done`) AND points at its order. A webhook
        // that was received but failed, is retrying, or was dropped never counts.
        this.db.integrationIntakeJob.groupBy({
          by: ['integrationId'],
          where: { integrationId: { in: ids }, status: 'done' as never, orderId: { not: null }, createdAt: { gte: since } },
          _count: { _all: true },
        }),
      ]);
      counts = new Map(failed.map((g) => [g.integrationId, g._count._all]));
      created = new Map(done.map((g) => [g.integrationId, g._count._all]));
    } catch (e) {
      // A broken counter must never take the list down.
      IntegrationsService.logger.error(
        `delivery counts unavailable: ${(e as Error)?.message}`,
      );
    }
    return {
      ...page,
      rows: page.rows.map((r) => ({
        ...r,
        failedCount: counts.get(r.id) ?? 0,
        ordersCreated48h: created.get(r.id) ?? 0,
      })),
    };
  }

  /** One merchant's whole list, cache-first. */
  private async byOwner(
    userId: bigint,
    canViewPii: boolean,
  ): Promise<IntegrationModel[]> {
    const v = await this.cache.version(IntegrationsService.NS);
    return this.cache.getOrLoad(
      // `users.viewPii` in the key: the owner column is `#<id>` or
      // `#<id> <username>` and the two must not share an entry.
      `cat:int:v${v}:user:${userId}:${canViewPii ? 'pii' : 'nopii'}`,
      IntegrationsService.TTL_SEC,
      async () => {
        const rows = await this.db.integration.findMany({
          where: { userId, deletedAt: null, verifyPending: false },
          orderBy: [{ status: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
          include: this.rowInclude(),
        });
        return this.mapRows(rows, canViewPii);
      },
    );
  }

  private filterInMemory(
    rows: IntegrationModel[],
    args: IntegrationListArgs,
  ): IntegrationModel[] {
    const needle = args.search?.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!args.type || r.type === args.type) &&
        (!args.market || r.market === args.market) &&
        (!args.state || r.state === args.state) &&
        (!args.countryId || r.countryId === args.countryId) &&
        (!needle ||
          (r.label ?? '').toLowerCase().includes(needle) ||
          (r.target.storeName ?? '').toLowerCase().includes(needle) ||
          (r.target.shopDomain ?? '').toLowerCase().includes(needle)),
    );
  }

  private paginate(
    rows: IntegrationModel[],
    args: IntegrationListArgs,
  ): IntegrationPageModel {
    const perPage = args.perPage;
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    // Clamp rather than serve an empty page: archiving the last row on page 3
    // must land on page 2 with rows on it, not on a blank table that reads as
    // a broken list.
    const page = Math.min(Math.max(1, args.page), totalPages);
    const slice = rows.slice((page - 1) * perPage, page * perPage);
    const from = total === 0 ? 0 : (page - 1) * perPage + 1;
    return {
      rows: slice,
      pageInfo: {
        page,
        perPage,
        total,
        totalPages,
        from,
        to: total === 0 ? 0 : from + slice.length - 1,
        clamped: page !== args.page,
      },
    };
  }

  /** The cross-merchant list. Pages and counts in SQL — never materialised. */
  private async listFromDb(
    args: IntegrationListArgs,
    owner: bigint | bigint[] | null,
    canViewPii: boolean,
  ): Promise<IntegrationPageModel> {
    const where: Prisma.IntegrationWhereInput = {
      deletedAt: null,
      verifyPending: false,
      ...(owner !== null
        ? { userId: Array.isArray(owner) ? { in: owner } : owner }
        : {}),
      ...(args.type ? { type: args.type as never } : {}),
      ...(args.market ? { market: args.market as never } : {}),
      ...(args.countryId ? { countryId: args.countryId } : {}),
      ...this.stateWhere(args.state),
      ...(args.search?.trim()
        ? {
            OR: [
              { label: { contains: args.search.trim() } },
              { shopify: { storeName: { contains: args.search.trim() } } },
              { easyOrder: { storeName: { contains: args.search.trim() } } },
              { custom: { platformName: { contains: args.search.trim() } } },
              { salla: { storeName: { contains: args.search.trim() } } },
              { lightfunnels: { storeName: { contains: args.search.trim() } } },
            ],
          }
        : {}),
    };

    const total = await this.db.integration.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / args.perPage));
    const page = Math.min(Math.max(1, args.page), totalPages);

    const rows = await this.db.integration.findMany({
      where,
      orderBy: this.orderByFor(args),
      skip: (page - 1) * args.perPage,
      take: args.perPage,
      include: this.rowInclude(),
    });

    const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
    return {
      rows: await this.mapRows(rows, canViewPii),
      pageInfo: {
        page,
        perPage: args.perPage,
        total,
        totalPages,
        from,
        to: total === 0 ? 0 : from + rows.length - 1,
        clamped: page !== args.page,
      },
    };
  }

  /**
   * Whitelisted sorting (never a client column name). Default: live first, then newest.
   * `state` sorts live → paused → pending → disabled (asc) using the columns it is derived from.
   */
  private orderByFor(args: IntegrationListArgs): Prisma.IntegrationOrderByWithRelationInput[] {
    const dir: 'asc' | 'desc' = args.dir === 'asc' ? 'asc' : 'desc';
    const flip = (d: 'asc' | 'desc'): 'asc' | 'desc' => (d === 'asc' ? 'desc' : 'asc');
    switch (args.sort) {
      case 'state':
        return [{ status: flip(dir) }, { blockedAt: dir }, { verifiedAt: flip(dir) }, { createdAt: 'desc' }];
      case 'updatedAt':
        return [{ updatedAt: dir }, { id: 'asc' }];
      case 'createdAt':
        return [{ createdAt: dir }, { id: 'asc' }];
      default:
        // Most recently MODIFIED first — nothing else (status no longer leads).
        return [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }];
    }
  }

  /** The same ordering for the merchant's cached in-memory list. */
  private sortInMemory(rows: IntegrationModel[], args: IntegrationListArgs): IntegrationModel[] {
    // No/unknown sort → default: modified-at, newest first.
    const sort = args.sort && ['state', 'updatedAt', 'createdAt'].includes(args.sort) ? args.sort : 'updatedAt';
    const dir = sort === 'updatedAt' && sort !== args.sort ? -1 : args.dir === 'asc' ? 1 : -1;
    const rank: Record<string, number> = { live: 0, paused: 1, pending: 2, disabled: 3 };
    const key = (r: IntegrationModel): string | number =>
      sort === 'state' ? (rank[r.state] ?? 9) : sort === 'updatedAt' ? (r.updatedAt ?? r.createdAt) : r.createdAt;
    return [...rows].sort((a, b) => (key(a) < key(b) ? -dir : key(a) > key(b) ? dir : 0));
  }

  /** `state` is derived, so filtering on it is a predicate over its inputs. */
  private stateWhere(state?: IntegrationState): Prisma.IntegrationWhereInput {
    switch (state) {
      case IntegrationState.pending:
        return { verifiedAt: null, blockedAt: null };
      case IntegrationState.disabled:
        return { blockedAt: { not: null } };
      case IntegrationState.live:
        return { status: true };
      case IntegrationState.paused:
        return { status: false, verifiedAt: { not: null }, blockedAt: null };
      default:
        return {};
    }
  }

  private rowInclude() {
    return {
      country: {
        select: { nameEn: true, code: true, flagSvg: true },
      },
      shopify: true,
      easyOrder: true,
      salla: {
        select: {
          id: true,
          storeName: true,
          storefrontUrl: true,
          merchantId: true,
          webhookSecretEnc: true,
        },
      },
      lightfunnels: { select: { id: true, storeName: true, storefrontUrl: true } },
      custom: { select: { id: true, platformName: true, platformUrl: true } },
      googleSheet: { include: { oauthAccount: { select: { id: true, email: true } } } },
      _count: { select: { products: true } },
    } satisfies Prisma.IntegrationInclude;
  }

  /**
   * Rows → API models, with the owner names resolved in ONE query.
   *
   * `userId` is a soft reference into the auth database, so it cannot be a
   * Prisma `include`. Batched here rather than per row: the alternative is the
   * N+1 that turns a 25-row page into 26 queries.
   */
  private async mapRows(
    rows: Array<Record<string, unknown>>,
    canViewPii: boolean,
  ): Promise<IntegrationModel[]> {
    const ids = [...new Set(rows.map((r) => r.userId as bigint))];
    const users = ids.length
      ? await this.auth.user.findMany({
          where: { id: { in: ids } },
          // `username` is the platform's display handle — see the note on
          // User.username. There is no `name` column; first/last would be two
          // more columns fetched to render one label.
          select: { id: true, username: true },
        })
      : [];
    const nameById = new Map(users.map((u) => [u.id.toString(), u.username]));
    return rows.map((r) => this.mapRow(r, nameById, canViewPii));
  }

  private mapRow(
    r: Record<string, any>,
    nameById: Map<string, string | null>,
    canViewPii: boolean,
  ): IntegrationModel {
    const type = r.type as IntegrationTypeGql;
    const state = r.blockedAt
      ? IntegrationState.disabled
      : !r.verifiedAt
      ? IntegrationState.pending
      : r.status
        ? IntegrationState.live
        : IntegrationState.paused;

    const target = {
      storeName:
        r.shopify?.storeName ??
        r.easyOrder?.storeName ??
        r.salla?.storeName ??
        r.lightfunnels?.storeName ??
        r.custom?.platformName ??
        r.googleSheet?.sheetName ??
        undefined,
      storefrontUrl:
        r.shopify?.storefrontUrl ??
        r.easyOrder?.storefrontUrl ??
        r.salla?.storefrontUrl ??
        r.lightfunnels?.storefrontUrl ??
        r.custom?.platformUrl ??
        undefined,
      shopDomain: r.shopify?.shopDomain ?? r.easyOrder?.shopDomain ?? undefined,
      sallaMerchantId: r.salla?.merchantId?.toString() ?? undefined,
      hasWebhookSecret: !!r.salla?.webhookSecretEnc,
      hasAppSecret: !!r.shopify?.apiSecretEnc,
      hasSigningSecret: !!r.signingSecretEnc,
      // 048: the linked reusable Google account. `googleAccountEmail` prefers
      // the account's own email over the legacy per-sheet column.
      googleAccountId: r.googleSheet?.oauthAccount?.id?.toString() ?? undefined,
      googleAccountEmail:
        r.googleSheet?.oauthAccount?.email ??
        r.googleSheet?.googleAccountEmail ??
        undefined,
      spreadsheetId: r.googleSheet?.spreadsheetId ?? undefined,
      sheetName: r.googleSheet?.sheetName ?? undefined,
      spreadsheetTitle: (r.googleSheet?.spreadsheetTitle as string | null | undefined) ?? undefined,
      hasRefreshToken: !!r.googleSheet?.refreshTokenEnc,
      lastRowImported: r.googleSheet?.lastRowImported ?? 0,
      lastSyncedAt: r.googleSheet?.lastSyncedAt?.toISOString() ?? undefined,
    };

    return {
      id: r.id as string,
      label: (r.label as string | null) ?? null,
      type,
      market: r.market as IntegrationMarket,
      state,
      status: !!r.status,
      countryId: r.countryId as number,
      feeProfileId: r.feeProfileId as number,
      countryName: r.country?.nameEn ?? '',
      countryCode: r.country?.code ?? '',
      flagSvg: r.country?.flagSvg ?? undefined,
      userId: String(r.userId),
      userName: merchantRef(
        r.userId as bigint,
        nameById.get(String(r.userId)),
        canViewPii,
      ),
      target,
      // Path only — the credential half is never in a list response.
      webhookPath: PUSH_TYPES.has(type)
        ? `${this.webhookBase()}/${TYPE_TO_URL[type]}/${r.id}`
        : undefined,
      secretRotatedAt: r.secretRotatedAt?.toISOString() ?? undefined,
      productCount: r._count?.products ?? 0,
      failedCount: 0, // overlaid per request by withFailedCounts
      ordersCreated48h: 0, // overlaid per request by withFailedCounts
      ordersReceived: r.ordersReceived as number,
      lastReceivedAt: r.lastReceivedAt?.toISOString() ?? undefined,
      verifiedAt: r.verifiedAt?.toISOString() ?? undefined,
      blockedAt: r.blockedAt?.toISOString() ?? undefined,
      blockedReason: (r.blockedReason as string | null) ?? undefined,
      createdAt: (r.createdAt as Date).toISOString(),
      updatedAt: (r.updatedAt as Date | undefined)?.toISOString() ?? undefined,
    };
  }

  private webhookBase(): string {
    const origin =
      this.config.get<string>('publicApiUrl') ??
      process.env.PUBLIC_API_URL ??
      'http://localhost:4000';
    return `${origin.replace(/\/+$/, '')}/webhook`;
  }

  /** One connection, with its mapping and attached SKUs, for the edit screen. */
  async detail(id: string, actorId: bigint): Promise<IntegrationDetailModel> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
      include: {
        ...this.rowInclude(),
        custom: true,
        products: {
          include: {
            sku: {
              include: {
                products: {
                  select: { id: true, titleEn: true, thumbnail: true },
                },
                skuList: { select: { code: true } },
              },
            },
          },
        },
      },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    await this.assertOwner(row.userId, actorId);

    const canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);
    const nameById = new Map<string, string | null>();
    const user = await this.auth.user.findUnique({
      where: { id: row.userId },
      select: { username: true },
    });
    nameById.set(String(row.userId), user?.username ?? null);

    const type = row.type as IntegrationTypeGql;
    const rawDoc =
      type === IntegrationTypeGql.custom
        ? (row.custom?.document as unknown)
        : type === IntegrationTypeGql.google_sheet
          ? (row.googleSheet?.columnMapping as unknown)
          : null;

    return {
      integration: this.mapRow(row as never, nameById, canViewPii),
      mapping: rawDoc ? this.mappingModel(rawDoc) : undefined,
      products: (row.products ?? []).map((p) => this.skuModel(p.sku)),
    };
  }

  /** Stored document → the shape the editor renders (registry order). */
  private mappingModel(raw: unknown): MappingModel {
    const parsed = readMappingDocument(raw);
    const line = (
      k: { key: string; labelKey: string; requirement: string; hint?: string },
      value: string,
    ) => ({
      key: k.key,
      labelKey: k.labelKey,
      requirement: k.requirement,
      hint: k.hint,
      parameter: value,
    });
    return {
      // Registry order, not document order: the form must show the fields in
      // the same sequence every time, and JSON key order is an artefact of
      // whoever last serialized it.
      fields: ORDER_KEYS.map((k) => line(k, parsed.fields[k.key] ?? '')),
      products: PRODUCT_KEYS.map((k) => line(k, parsed.products[k.key] ?? '')),
      extras: Object.entries(parsed.extras ?? {}).map(([k, v]) => ({
        key: k,
        labelKey: 'intKey.custom',
        requirement: 'optional',
        parameter: v,
      })),
    };
  }

  private skuModel(sku: Record<string, any>): IntegrationSkuModel {
    let varietyLabel = '';
    if (sku.varietyJson) {
      try {
        const parsed = JSON.parse(sku.varietyJson as string) as unknown;
        if (Array.isArray(parsed)) {
          varietyLabel = parsed
            .map((v: any) => v?.label ?? v?.value)
            .filter(Boolean)
            .join(' / ');
        }
      } catch {
        // A malformed variety blob degrades to "no label" — it must never take
        // out the picker. Same contract as Product.details elsewhere.
        varietyLabel = '';
      }
    }
    return {
      skuId: String(sku.id),
      code: (sku.skuList as { code: string } | undefined)?.code ?? '',
      productId: sku.productId as number,
      productTitle: sku.products?.titleEn ?? '',
      thumbnail: sku.products?.thumbnail ?? undefined,
      varietyLabel,
      stock: sku.stock as number,
      traderPrice: sku.traderPrice?.toString() ?? undefined,
      active: !!sku.active,
    };
  }

  /**
   * The product picker.
   *
   * THE MARKET IS THE WHOLE QUERY. Drop-shipping offers our platform stock;
   * wholesale offers only that merchant's own rows — which is why `merchantId`
   * is pinned to the owner rather than taken from the request. A merchant
   * cannot attach another merchant's wholesale stock even by editing the
   * variables, because the filter is not built from anything he sends.
   */
  async skuPicker(
    args: SkuPickerArgs,
    actorId: bigint,
  ): Promise<IntegrationSkuModel[]> {
    const owner = (await this.scopeFor(actorId, args.userId)) ?? actorId;
    const needle = args.search?.trim();

    const where: Prisma.ProductSkuWhereInput = {
      deletedAt: null,
      active: true,
      countryId: args.countryId,
      ...(args.market === IntegrationMarket.wholesale
        ? { saleType: 'wholesale' as never, merchantId: owner }
        : // Platform stock only: `ownerKey: 0` excludes sellers' private shares,
          // which are somebody else's units and never sellable through this
          // connection.
          { saleType: 'dropshipping' as never, ownerKey: BigInt(0) }),
      ...(needle
        ? {
            OR: [
              { skuList: { code: { contains: needle } } },
              { products: { titleEn: { contains: needle } } },
              { products: { titleAr: { contains: needle } } },
            ],
          }
        : {}),
    };

    const rows = await this.db.productSku.findMany({
      where,
      take: args.limit,
      orderBy: { skuList: { code: 'asc' } },
      include: {
        products: { select: { id: true, titleEn: true, thumbnail: true } },
        skuList: { select: { code: true } },
      },
    });
    return rows.map((s) => this.skuModel(s));
  }

  private async assertOwner(rowUserId: bigint, actorId: bigint): Promise<void> {
    if (rowUserId === actorId) return;
    if (await this.authz.hasAny(actorId, ['integrations.viewAll'])) return;
    // 127 — a member of the caller's agency.
    const ag = await this.agencyIds(actorId);
    if (ag?.some((i) => i === rowUserId)) return;
    // NOT FOUND, not FORBIDDEN: "forbidden" confirms the row exists, which
    // turns the id space into an oracle for enumerating other merchants'
    // connections. The caller learns exactly what a non-existent id would tell
    // them.
    throw AppException.notFound('That integration no longer exists.');
  }

  /**
   * Load a connection the caller is allowed to act on, or throw the same
   * not-found the id space would give a stranger. Shared by the Fetch action
   * and the per-integration intake log — both need "is this mine / am I staff?"
   * plus the sheet sub-row, and neither should reimplement `assertOwner`.
   */
  async assertVisible(
    id: string,
    actorId: bigint,
  ): Promise<{
    id: string;
    userId: bigint;
    type: string;
    googleSheet: {
      id: number;
      oauthAccountId: bigint | null;
      spreadsheetId: string | null;
      sheetName: string | null;
      lastFetchJson: unknown;
      lastFetchAt: Date | null;
      lastSyncedAt: Date | null;
      lastRowImported: number;
    } | null;
  }> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
      select: {
        id: true,
        userId: true,
        type: true,
        googleSheet: {
          select: {
            id: true,
            oauthAccountId: true,
            spreadsheetId: true,
            sheetName: true,
            lastFetchJson: true,
            lastFetchAt: true,
            lastSyncedAt: true,
            lastRowImported: true,
          },
        },
      },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    await this.assertOwner(row.userId, actorId);
    return row as never;
  }

  /** Does this Google account row belong to the caller (or is the caller staff)? */
  async assertGoogleAccountVisible(
    accountId: bigint,
    actorId: bigint,
  ): Promise<void> {
    const acc = await this.db.googleOAuthAccount.findUnique({
      where: { id: accountId },
      select: { userId: true },
    });
    if (!acc) throw AppException.notFound('That Google account is not connected.');
    await this.assertOwner(acc.userId, actorId);
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  /**
   * A 7-digit id nobody is using yet.
   *
   * Retry-on-collision rather than a sequence, because the id is deliberately
   * unguessable-ish and randomly distributed. At the row counts this table will
   * see, the first attempt succeeds ~99% of the time; the loop exists for the
   * 1%, and the throw exists so that a table which HAS grown past this scheme
   * announces it instead of spinning.
   */
  private async newId(): Promise<string> {
    for (let i = 0; i < IntegrationsService.ID_ATTEMPTS; i++) {
      const id = String(randomInt(1_000_000, 10_000_000));
      const clash = await this.db.integration.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!clash) return id;
    }
    throw AppException.conflict(
      'Could not allocate an integration id. This table has outgrown its 7-digit id scheme.',
    );
  }

  /** 256-bit token + its digest. The token is returned once and never stored. */
  private newSecret(): { token: string; hash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: createHash('sha256').update(token).digest('hex') };
  }

  /**
   * Vet the pinned fee profile (033; MANDATORY since 051).
   *
   * The FK (`fk_int_profile`) only proves the row exists. These are the
   * BUSINESS rules it cannot express:
   *   • a profile is REQUIRED — every inbound order (047) is classified by
   *     operation from it, so a connection with none produces orders of
   *     undeterminable type
   *   • a profile priced for another country prices the wrong lane and currency
   *   • the operation must match the market: a drop-shipping connection bills
   *     against the drop-shipping bundle, a services one against any other
   *     operation. The picker enforces this; this refuses a hand-rolled
   *     request that bypassed it.
   */
  private async resolveFeeProfile(
    id: number | null,
    countryId: number,
    market: IntegrationMarket,
    staff: boolean,
  ): Promise<number> {
    if (id == null) {
      throw AppException.validation('Pick a profile fee for this connection.');
    }
    const profile = await this.db.profileFee.findFirst({
      where: { id, agencyId: null }, // 128: agency profiles are never selectable
      select: {
        id: true,
        countryId: true,
        operation: true,
        public: true,
        logisticOn: true,
        callCenterOn: true,
      },
    });
    if (!profile) {
      throw AppException.validation('That fee profile no longer exists.');
    }
    // A private (per-client negotiated) profile is staff-only. The picker already
    // hides it from a merchant; this refuses a hand-sent id, which the picker
    // alone never did.
    if (!profile.public && !staff) {
      throw AppException.validation('That fee profile no longer exists.');
    }
    // 098: a private drop-shipping profile must be one orders can actually use.
    // Refused HERE, once, instead of failing every inbound order later.
    if (profile.operation === 'dropshipping' && !profile.public) {
      if (!profile.logisticOn) {
        throw AppException.validation(
          'Call-center-only drop-shipping profiles are not supported yet.',
        );
      }
      if (!profile.callCenterOn && !profile.logisticOn) {
        throw AppException.validation(
          'That fee profile has both phases switched off.',
        );
      }
    }
    if (profile.countryId !== countryId) {
      throw AppException.validation(
        'That fee profile belongs to a different country.',
      );
    }
    const wantsDropship = market === IntegrationMarket.dropshipping;
    if (wantsDropship && profile.operation !== 'dropshipping') {
      throw AppException.validation(
        'A drop-shipping connection must use a drop-shipping price list.',
      );
    }
    if (!wantsDropship && profile.operation === 'dropshipping') {
      throw AppException.validation(
        'A services connection cannot use a drop-shipping price list.',
      );
    }
    return profile.id;
  }

  /**
   * The wizard's Profile Fees picker, for one (market, country).
   *
   * Market-filtered the same way `resolveFeeProfile` vets: a drop-shipping
   * connection gets the drop-shipping bundle only, a services one gets every
   * other operation. Ordered public-first.
   *
   * VISIBILITY: a non-staff caller (a merchant setting up his own store) sees
   * only the country's PUBLIC standard price lists. The private, per-client
   * negotiated profiles are staff-only — a merchant has no business seeing
   * another client's terms, and does not need them to bill his own store.
   *
   * NOT cached: one indexed lookup on `idx_pfees_country_op`, single-digit
   * rows, hit only when the wizard opens. (The orders-side twin
   * `orderFeeProfiles` caches 30d but its key is never invalidated on a fee
   * edit — a gap not worth reproducing here.)
   */
  async feeProfileOptions(
    market: IntegrationMarket,
    countryId: number,
    actorId: bigint,
  ): Promise<
    Array<{ id: string; name: string; operation: string; public: boolean }>
  > {
    const staff = await this.authz.hasAny(actorId, ['integrations.viewAll']);
    const wantsDropship = market === IntegrationMarket.dropshipping;
    const rows = await this.db.profileFee.findMany({
      where: {
        countryId,
        agencyId: null, // 128: agency profiles are never selectable
        operation: wantsDropship ? 'dropshipping' : { not: 'dropshipping' },
        ...(staff ? {} : { public: true }),
      },
      select: { id: true, name: true, operation: true, public: true },
      orderBy: [{ public: 'desc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      id: String(r.id),
      name: r.name,
      operation: r.operation,
      public: r.public,
    }));
  }

  /**
   * Create or update one connection, WHOLE.
   *
   * The platform row, the mapping and the product scope move together inside a
   * single transaction. Applying them separately is how a connection ends up
   * live with a half-written mapping — a state that produces leads with missing
   * phone numbers rather than an error anybody would notice.
   */
  async save(
    input: SaveIntegrationInput,
    actorId: bigint,
    /** Server-internal only (never reachable from GraphQL): the Lightfunnels install path. */
    opts?: { lightfunnelsInstall?: boolean; shopifyApp?: ShopifyAppTarget },
  ): Promise<IntegrationSecretModel> {
    const isOperator = await this.authz.hasAny(actorId, [
      'integrations.viewAll',
    ]);
    // A merchant's own id is FORCED. Sending someone else's is not an error to
    // report, it is a value to drop — same treatment as ProfileFee's
    // call-center booleans.
    // 127 — an ACTIVE agency may create for one of ITS merchants (asserted
    // against the scope; an outside id is not-found, never trusted).
    let owner = actorId;
    if (input.userId && /^\d+$/.test(input.userId)) {
      if (isOperator) {
        owner = BigInt(input.userId);
      } else {
        const ag = await this.agencyIds(actorId);
        if (ag) {
          const want = BigInt(input.userId);
          if (!ag.some((i) => i === want)) {
            throw AppException.notFound('That merchant no longer exists.');
          }
          owner = want;
        }
      }
    }

    const country = await this.db.country.findFirst({
      where: { id: input.countryId, deletedAt: null },
      select: { id: true, nameEn: true },
    });
    if (!country) {
      throw AppException.validation('Pick a country that still exists.');
    }

    // 033. The pinned fee profile, if the picker sent one. Same treatment as
    // the country above: the FK guarantees the row EXISTS, these checks
    // guarantee it is the RIGHT row.
    const feeProfileId = await this.resolveFeeProfile(
      input.feeProfileId ?? null,
      input.countryId,
      input.market,
      isOperator,
    );

    const existing = input.id
      ? await this.db.integration.findFirst({
          where: { id: input.id, deletedAt: null },
        })
      : null;
    if (input.id && !existing) {
      throw AppException.notFound('That integration no longer exists.');
    }
    if (existing) await this.assertOwner(existing.userId, actorId);

    // TYPE IS IMMUTABLE. Changing it would orphan the platform row and require
    // re-verification and a new secret — i.e. it is a different connection, and
    // the honest way to say that is "create one".
    const type = existing
      ? (existing.type as unknown as IntegrationTypeGql)
      : input.type;
    if (existing && input.type !== type) {
      throw AppException.validation(
        'An integration’s type cannot be changed. Create a new one instead.',
      );
    }

    // A Lightfunnels connection is born only from the install flow (OAuth proved the store);
    // the wizard mutation can edit one but never create one.
    const isLf = type === IntegrationTypeGql.lightfunnels;
    if (isLf && !existing && !opts?.lightfunnelsInstall) {
      throw AppException.validation(
        'Lightfunnels connects from inside Lightfunnels: install the YallahSell app there.',
      );
    }

    const document = MAPPED_TYPES.has(type)
      ? this.documentFrom(input)
      : undefined;
    const skuIds = await this.validateSkus(input, owner, type);

    const run = async (): Promise<{ id: string; token: string | null }> =>
      this.db.$transaction(async (tx) => {
        const targetId = await this.upsertTarget(
          tx,
          input,
          type,
          owner,
          actorId,
          existing,
          opts?.shopifyApp,
        );

        if (existing) {
          await tx.integration.update({
            where: { id: existing.id },
            data: {
              // 049 — optional note. Blank clears it to NULL.
              label: input.label?.trim() || null,
              countryId: input.countryId,
              // Market change is allowed but re-scopes the products, which is why
              // `validateSkus` re-checks every id against the NEW market above.
              market: input.market as never,
              // 033. Re-pick or clear the price list. Already vetted against the
              // (possibly new) country and market by `resolveFeeProfile`.
              feeProfileId,
              // 102. Staff saves are exempt from the one-per-combo rule.
              ...(isOperator ? { allowMulti: true } : {}),
            },
          });
          await this.writeDocument(tx, type, targetId, document);
          await this.replaceProducts(tx, existing.id, skuIds);
          return { id: existing.id, token: null as string | null };
        }

        // BOTH PATHS write the document. `upsertTarget` creates the platform row
        // with an empty `{}` because the column is NOT NULL and has to hold
        // something before the update lands — so omitting this on the create path
        // (as an earlier revision did) stored a connection whose mapping was
        // silently empty, and every order it received would have resolved every
        // field to null.
        await this.writeDocument(tx, type, targetId, document);

        // 134. A new Shopify connection starts as a hidden draft. An abandoned draft of the same
        // combination is archived first, so it can never block a fresh attempt (uq_int_combo).
        // 137: an app-installed store is NOT a draft — OAuth already proved the shop.
        const draft = type === IntegrationTypeGql.shopify && !opts?.shopifyApp;
        if (draft) {
          await tx.integration.updateMany({
            where: {
              userId: owner,
              type: type as never,
              countryId: input.countryId,
              market: input.market as never,
              feeProfileId,
              verifyPending: true,
              deletedAt: null,
            },
            data: { deletedAt: new Date() },
          });
        }

        const id = await this.newId();
        const secret = PUSH_TYPES.has(type) ? this.newSecret() : null;
        await tx.integration.create({
          data: {
            id,
            userId: owner,
            countryId: input.countryId,
            type: type as never,
            label: input.label?.trim() || null,
            market: input.market as never,
            feeProfileId,
            // 102. Operators may add several per profile; merchants stay at one.
            allowMulti: isOperator,
            // Created off. Only a successful Test Connection may set `verifiedAt`, and
            // `ck_int_verified` refuses `status` without it. EXCEPTION: Lightfunnels — the
            // OAuth install already proved the store, and the order webhook is registered
            // right after this transaction, so it is born verified and live.
            status: isLf || !!opts?.shopifyApp,
            verifiedAt: isLf || opts?.shopifyApp ? new Date() : null,
            verifyPending: draft,
            secretHash: secret?.hash ?? null,
            secretRotatedAt: secret ? new Date() : null,
            ...this.targetColumn(type, targetId),
          },
        });
        await this.replaceProducts(tx, id, skuIds);
        return { id, token: secret?.token ?? null };
      }, { timeout: 30_000, maxWait: 10_000 });

    // THE UNIQUE KEYS ARE BUSINESS RULES, so their violations are business
    // errors, not 500s. Prisma reports `uq_int_combo` as a duplicate on a
    // column list that includes the GENERATED `deleted_key` — a column the
    // merchant has never heard of — so each key is translated into the rule it
    // actually encodes. Left to fall through, these produced "Something went
    // wrong. Please try again." on a request that can never succeed on retry:
    // no diagnosis, plus an invitation to repeat it.
    let result: { id: string; token: string | null };
    try {
      result = await this.runWithRetry(run);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw this.uniqueViolation(e, input);
      }
      // Say what actually failed. A bare 500 with an empty log is how this
      // went undiagnosed: log the Prisma code + meta, and translate the two
      // faults a retry cannot fix into something the user can act on.
      const code = (e as { code?: string })?.code;
      IntegrationsService.logger.error(
        `saveIntegration failed (id=${input.id ?? 'new'} type=${type} skus=${skuIds.length} code=${code ?? 'n/a'}): ${(e as Error)?.message}`,
        (e as Error)?.stack,
      );
      if (code === 'P2003') {
        throw AppException.validation(
          'One of the selected products was just removed. Reload the list and pick again.',
        );
      }
      if (code === 'P2028' || code === 'P2034') {
        throw AppException.validation(
          'The server was busy saving this integration. Please press Save again.',
        );
      }
      throw e;
    }

    await refreshPickedSkus(this.db, this.cache, result.id).catch((e: unknown) =>
      IntegrationsService.logger.error(`picked products not cached for ${result.id}: ${String(e)}`),
    );
    await this.cache.bumpVersion(IntegrationsService.NS);
    // Label / platform edits show in every cached order of this integration.
    await this.cache.bumpVersion(ORDER_DOC_NS);
    this.activity.record({
      action: existing ? 'integration.updated' : 'integration.created',
      entityType: 'integration',
      entityId: result.id,
      entityLabel: input.label?.trim() || input.storeName?.trim() || result.id,
      summary: `${existing ? 'Updated' : 'Created'} ${TYPE_TO_URL[type]} integration "${input.label?.trim() || input.storeName?.trim() || result.id}" (${country.nameEn}, ${input.market})`,
      actorId,
    });

    return {
      id: result.id,
      webhookUrl: result.token
        ? `${this.webhookBase()}/${TYPE_TO_URL[type]}/${result.id}?t=${result.token}`
        : '',
    };
  }

  /**
   * Turn a duplicate-key error into the rule the operator actually broke.
   *
   * The constraint NAME is the discriminator: Prisma's `meta.target` on MySQL
   * is the index name on some driver versions and the column list on others, so
   * both spellings are searched. An unrecognised constraint degrades to a
   * generic-but-honest conflict rather than being confidently mislabelled as
   * one of the three known ones.
   */
  private uniqueViolation(
    e: Prisma.PrismaClientKnownRequestError,
    input: SaveIntegrationInput,
  ): AppException {
    // The WHOLE meta, not just `target`: which field carries the constraint
    // name varies by Prisma/driver version, and matching on a shape that does
    // not exist is how every message silently becomes the generic fallback.
    const target = JSON.stringify(e.meta ?? '');
    IntegrationsService.logger.debug(
      `Integration unique violation — meta=${target}`,
    );

    if (target.includes('uq_int_combo') || target.includes('deleted_key')) {
      return AppException.conflict(
        `You already have a ${TYPE_TO_URL[input.type]} integration for this country, ${input.market} and profile fee. ` +
          'Edit that one, or change the country, market or profile fee.',
      );
    }
    // uq_int_label was dropped in 049 — `label` is an optional note now.
    if (target.includes('shop_domain')) {
      return AppException.conflict(
        'That store is already connected to another account. Disconnect it there first.',
      );
    }
    return AppException.conflict(
      'That integration conflicts with one that already exists.',
    );
  }

  /** Mapping input → validated document. Blank/absent is refused for mapped types. */
  private documentFrom(input: SaveIntegrationInput): MappingDocument {
    if (!input.mapping) {
      throw AppException.validation(
        'This integration type needs its field mapping filled in.',
      );
    }
    const toRecord = (lines: Array<{ key: string; parameter: string }>) =>
      Object.fromEntries(lines.map((l) => [l.key, l.parameter]));
    try {
      return buildMappingDocument({
        fields: toRecord(input.mapping.fields),
        products: toRecord(input.mapping.products),
        extras: toRecord(input.mapping.extras ?? []),
      });
    } catch (e) {
      // MappingError messages are already operator-facing and name the field.
      if (e instanceof MappingError) throw AppException.validation(e.message);
      throw e;
    }
  }

  /**
   * Every submitted SKU must be one this connection may legally sell.
   *
   * RE-QUERIED, never trusted. The picker already filtered by country, market
   * and owner, but the picker runs in the browser and the ids arrive as a plain
   * array — so the same predicate is applied again here, server-side, against
   * the ids actually submitted. This is the check that stops a merchant
   * attaching another merchant's wholesale stock by editing a variable.
   */
  private async validateSkus(
    input: SaveIntegrationInput,
    owner: bigint,
    type: IntegrationTypeGql,
  ): Promise<bigint[]> {
    const raw = input.skuIds ?? [];
    if (raw.length === 0) return [];

    let ids: bigint[];
    try {
      ids = [...new Set(raw)].map((s) => BigInt(s));
    } catch {
      throw AppException.validation('One of the selected products is invalid.');
    }

    const legal = await this.db.productSku.findMany({
      where: {
        id: { in: ids },
        deletedAt: null,
        countryId: input.countryId,
        ...(input.market === IntegrationMarket.wholesale
          ? { saleType: 'wholesale' as never, merchantId: owner }
          : { saleType: 'dropshipping' as never, ownerKey: BigInt(0) }),
      },
      select: { id: true },
    });

    if (legal.length !== ids.length) {
      const found = new Set(legal.map((s) => s.id));
      const rejected = ids.filter((i) => !found.has(i)).length;
      throw AppException.validation(
        `${rejected} of the selected products are not available for ${input.market} in this country.`,
      );
    }
    void type;
    return legal.map((s) => s.id);
  }

  /** Create or update the type-specific row, returning its id. */
  private async upsertTarget(
    tx: Prisma.TransactionClient,
    input: SaveIntegrationInput,
    type: IntegrationTypeGql,
    owner: bigint,
    actorId: bigint,
    existing: {
      shopifyId: number | null;
      easyOrderId: number | null;
      sallaId: number | null;
      lightfunnelsId: number | null;
      customId: number | null;
      googleSheetId: number | null;
    } | null,
    shopifyApp?: ShopifyAppTarget,
  ): Promise<number> {
    const storeName = input.storeName?.trim();

    // 049 — the store/platform name identifies the connection and is REQUIRED
    // for every type that has one, on create AND on edit. google_sheet has no
    // store name (its identity is the spreadsheet) and is exempt.
    if (type !== IntegrationTypeGql.google_sheet && !storeName) {
      throw AppException.validation(
        type === IntegrationTypeGql.custom
          ? 'The platform name is required.'
          : 'The store name is required.',
      );
    }
    // Guaranteed non-empty for every branch below except google_sheet, which
    // never reads it.
    const name = storeName ?? '';

    switch (type) {
      case IntegrationTypeGql.shopify: {
        const shopifySecretIn = input.shopifyAppSecret?.trim();
        if (shopifySecretIn && !SHOPIFY_SECRET_RE.test(shopifySecretIn)) {
          throw AppException.validation(SHOPIFY_SECRET_MESSAGE);
        }
        const shopifySecretPatch = shopifySecretIn
          ? { apiSecretEnc: new Uint8Array(seal(shopifySecretIn)) }
          : {};
        if (existing?.shopifyId) {
          await tx.integrationShopify.update({
            where: { id: existing.shopifyId },
            data: {
              storeName: name,
              storefrontUrl: input.storefrontUrl?.trim() || null,
              ...shopifySecretPatch,
            },
          });
          return existing.shopifyId;
        }
        // 137. Installed through OUR app: the shop domain is OAuth-proven and webhooks are signed with
        // our own client secret, so there is no per-store secret to ask for.
        if (shopifyApp) {
          const row = await tx.integrationShopify.create({
            data: {
              userId: owner,
              storeName: name,
              storefrontUrl: input.storefrontUrl?.trim() || null,
              shopDomain: shopifyApp.shopDomain,
              appManaged: true,
              adminTokenEnc: new Uint8Array(shopifyApp.adminTokenEnc),
              refreshTokenEnc: shopifyApp.refreshTokenEnc ? new Uint8Array(shopifyApp.refreshTokenEnc) : null,
              tokenExpiresAt: shopifyApp.tokenExpiresAt,
              refreshExpiresAt: shopifyApp.refreshExpiresAt,
              scopes: shopifyApp.scopes,
            },
          });
          return row.id;
        }
        // A NEW Shopify integration must carry the store's app secret: it is what makes the webhook
        // exclusive to that store (every request must be HMAC-signed by Shopify with this key).
        if (!shopifySecretIn)
          throw AppException.validation('Enter Shopify app secret first');
        const row = await tx.integrationShopify.create({
          data: {
            userId: owner,
            storeName: name,
            storefrontUrl: input.storefrontUrl?.trim() || null,
            ...shopifySecretPatch,
          },
        });
        return row.id;
      }

      case IntegrationTypeGql.easy_order: {
        if (existing?.easyOrderId) {
          await tx.integrationEasyOrder.update({
            where: { id: existing.easyOrderId },
            data: {
              storeName: name,
              storefrontUrl: input.storefrontUrl?.trim() || null,
            },
          });
          return existing.easyOrderId;
        }
        const row = await tx.integrationEasyOrder.create({
          data: {
            userId: owner,
            storeName: name,
            storefrontUrl: input.storefrontUrl?.trim() || null,
          },
        });
        return row.id;
      }

      case IntegrationTypeGql.salla: {
        // Optional signing secret: undefined = leave as is, '' = clear.
        const secretIn = input.sallaWebhookSecret?.trim();
        const secretPatch =
          input.sallaWebhookSecret === undefined
            ? {}
            : {
                webhookSecretEnc: secretIn
                  ? new Uint8Array(seal(secretIn))
                  : null,
              };
        let merchantPatch: { merchantId?: bigint | null } = {};
        if (input.sallaMerchantId !== undefined) {
          const m = input.sallaMerchantId.trim();
          if (m && !/^\d{1,18}$/.test(m)) {
            throw AppException.validation(
              'The Salla store id must be digits only.',
            );
          }
          merchantPatch = { merchantId: m ? BigInt(m) : null };
        }
        if (existing?.sallaId) {
          await tx.integrationSalla.update({
            where: { id: existing.sallaId },
            data: {
              storeName: name,
              storefrontUrl: input.storefrontUrl?.trim() || null,
              ...secretPatch,
              ...merchantPatch,
            },
          });
          return existing.sallaId;
        }
        const row = await tx.integrationSalla.create({
          data: {
            userId: owner,
            storeName: name,
            storefrontUrl: input.storefrontUrl?.trim() || null,
            ...secretPatch,
            ...merchantPatch,
          },
        });
        return row.id;
      }

      case IntegrationTypeGql.lightfunnels: {
        if (existing?.lightfunnelsId) {
          await tx.integrationLightfunnels.update({
            where: { id: existing.lightfunnelsId },
            data: {
              storeName: name,
              storefrontUrl: input.storefrontUrl?.trim() || null,
            },
          });
          return existing.lightfunnelsId;
        }
        const row = await tx.integrationLightfunnels.create({
          data: {
            userId: owner,
            storeName: name,
            storefrontUrl: input.storefrontUrl?.trim() || null,
          },
        });
        return row.id;
      }

      case IntegrationTypeGql.custom: {
        if (existing?.customId) {
          await tx.integrationCustom.update({
            where: { id: existing.customId },
            data: {
              platformName: name,
              platformUrl: input.storefrontUrl?.trim() || null,
            },
          });
          return existing.customId;
        }
        const row = await tx.integrationCustom.create({
          data: {
            userId: owner,
            platformName: name,
            platformUrl: input.storefrontUrl?.trim() || null,
            // Replaced immediately by writeDocument; a NOT NULL column needs a
            // value to exist before the update lands.
            document: {},
          },
        });
        return row.id;
      }

      case IntegrationTypeGql.google_sheet: {
        const data: {
          spreadsheetId: string | null;
          sheetName: string | null;
          oauthAccountId?: bigint | null;
        } = {
          // Store the BARE spreadsheet id, never the pasted edit URL. The Test
          // path strips it (`extractSpreadsheetId`) so it always worked; the
          // poller/Fetch path used the stored value verbatim and handed Google
          // `https://docs.google.com/…/edit#gid=0`, which 404s as "No
          // spreadsheet was found at the saved link" — a connection that
          // passes Test but fails every Fetch. One canonical form fixes both.
          spreadsheetId: normalizeSpreadsheetId(
            input.spreadsheetId,
            this.google,
          ),
          sheetName: input.sheetName?.trim() || null,
        };
        // The reusable Google account this sheet reads through (048). Only
        // touched when the field is actually present, so a partial edit does
        // not silently unlink the account.
        //
        // Validated against the ACTOR, not the integration owner: the OAuth
        // grant is personal (`google_oauth_account.user_id`), the consent flow
        // signs `state` with the caller's id, and the picker lists
        // `listAccounts(me.id)` — the person running the wizard. When an
        // operator sets a sheet up for a merchant, `owner` is the merchant and
        // checking the grant against it always missed, so the link was written
        // as NULL and the save still "succeeded" — the exact reason a fresh
        // connection failed its first Test with "No Google account is linked".
        // A grant the caller does not own (or is not staff for) is a hard
        // error now, never a silent NULL.
        if (input.googleAccountId !== undefined) {
          const wanted = input.googleAccountId.trim();
          if (wanted) {
            const resolved = await this.resolveOwnedGoogleAccount(
              tx,
              actorId,
              wanted,
            );
            if (!resolved) {
              throw AppException.validation(
                'That Google account is not connected to your user. ' +
                  'Connect it again from the picker and retry.',
              );
            }
            data.oauthAccountId = resolved;
          } else {
            data.oauthAccountId = null;
          }
        }
        if (existing?.googleSheetId) {
          await tx.integrationGoogleSheet.update({
            where: { id: existing.googleSheetId },
            data,
          });
          return existing.googleSheetId;
        }
        // A sheet connection is useless without an account to read it — refuse
        // to create one in that state rather than persist a row that can only
        // ever fail Test.
        if (!data.oauthAccountId) {
          throw AppException.validation(
            'Link a Google account before saving this sheet connection.',
          );
        }
        const row = await tx.integrationGoogleSheet.create({
          data: { userId: owner, ...data, columnMapping: {} },
        });
        return row.id;
      }
    }
  }

  /**
   * A `google_oauth_account` id, but only if the CALLER may use it: their own
   * grant, or any grant when the caller is staff (`integrations.viewAll`) —
   * the same visibility rule as `assertGoogleAccountVisible` and `assertOwner`.
   * Anything else — missing, malformed, another user's — comes back null so the
   * caller cannot bind a sheet to a credential that is not theirs.
   */
  private async resolveOwnedGoogleAccount(
    tx: Prisma.TransactionClient,
    actorId: bigint,
    id: string,
  ): Promise<bigint | null> {
    if (!/^\d+$/.test(id)) return null;
    const row = await tx.googleOAuthAccount.findUnique({
      where: { id: BigInt(id) },
      select: { id: true, userId: true },
    });
    if (!row) return null;
    if (row.userId === actorId) return row.id;
    if (await this.authz.hasAny(actorId, ['integrations.viewAll'])) return row.id;
    const ag = await this.agencyIds(actorId);
    if (ag?.some((i) => i === row.userId)) return row.id;
    return null;
  }

  private async writeDocument(
    tx: Prisma.TransactionClient,
    type: IntegrationTypeGql,
    targetId: number,
    document?: MappingDocument,
  ): Promise<void> {
    if (!document) return;
    if (type === IntegrationTypeGql.custom) {
      await tx.integrationCustom.update({
        where: { id: targetId },
        data: { document: document as Prisma.InputJsonValue },
      });
    } else if (type === IntegrationTypeGql.google_sheet) {
      await tx.integrationGoogleSheet.update({
        where: { id: targetId },
        data: { columnMapping: document as Prisma.InputJsonValue },
      });
    }
  }

  private targetColumn(
    type: IntegrationTypeGql,
    id: number,
  ): Record<string, number> {
    switch (type) {
      case IntegrationTypeGql.shopify:
        return { shopifyId: id };
      case IntegrationTypeGql.easy_order:
        return { easyOrderId: id };
      case IntegrationTypeGql.salla:
        return { sallaId: id };
      case IntegrationTypeGql.lightfunnels:
        return { lightfunnelsId: id };
      case IntegrationTypeGql.custom:
        return { customId: id };
      case IntegrationTypeGql.google_sheet:
        return { googleSheetId: id };
    }
  }

  /** Retry a transaction that lost a deadlock / write-conflict (P2034) once or twice. */
  private async runWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await fn();
      } catch (e) {
        if ((e as { code?: string })?.code === 'P2034' && attempt < 3) {
          await new Promise((r) => setTimeout(r, 50 * attempt));
          continue;
        }
        throw e;
      }
    }
  }

  /**
   * Replace the product scope wholesale.
   *
   * DELETE-ALL + INSERT rather than a diff, and inside the caller's
   * transaction. The set is at most a few thousand rows, the diff would be
   * three queries instead of two, and — the actual reason — a partial diff that
   * fails halfway leaves a scope nobody chose. Whole-set replacement has one
   * outcome or none.
   */
  private async replaceProducts(
    tx: Prisma.TransactionClient,
    integrationId: string,
    skuIds: bigint[],
  ): Promise<void> {
    await tx.integrationProduct.deleteMany({ where: { integrationId } });
    if (skuIds.length === 0) return;
    // Chunked: one giant multi-row INSERT can exceed max_allowed_packet or the
    // transaction's time budget on a big catalogue.
    for (let i = 0; i < skuIds.length; i += 500) {
      await tx.integrationProduct.createMany({
        data: skuIds.slice(i, i + 500).map((skuId) => ({ integrationId, skuId })),
        skipDuplicates: true,
      });
    }
  }

  /**
   * Pause / resume. NOT a re-verification.
   *
   * Turning a connection on requires it to have been verified once — the
   * database refuses otherwise — but does not re-run the test. That matches how
   * it is used: pausing during a stock-out and resuming afterwards should be one
   * click, not a round trip to Shopify.
   */
  async toggle(
    id: string,
    status: boolean,
    actorId: bigint,
  ): Promise<IntegrationModel> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    await this.assertOwner(row.userId, actorId);
    if (row.blockedAt)
      throw AppException.validation('This integration is disabled. An administrator has to enable it first.');

    if (status && !row.verifiedAt) {
      throw AppException.validation(
        'Run Test Connection first — an unverified integration cannot go live.',
      );
    }

    await this.db.integration.update({ where: { id }, data: { status } });
    // Paused: webhooks are answered from Redis, never reaching the body parser or MySQL.
    if (status) await this.shield.clearDead(row.secretHash);
    else if (row.secretHash)
      await this.shield.markDead(row.secretHash, 'ignored', WebhookShield.PAUSED_OR_ROTATED_TTL_SEC);
    await this.cache.bumpVersion(IntegrationsService.NS);
    this.activity.record({
      action: status ? 'integration.enabled' : 'integration.disabled',
      entityType: 'integration',
      entityId: id,
      entityLabel: row.label,
      summary: `${status ? 'Enabled' : 'Disabled'} integration "${row.label}"`,
      actorId,
    });

    const fresh = await this.db.integration.findFirstOrThrow({
      where: { id },
      include: this.rowInclude(),
    });
    return (
      await this.mapRows(
        [fresh as never],
        await this.authz.hasAll(actorId, ['users.viewPii']),
      )
    )[0];
  }

  /**
   * Issue a new webhook token and invalidate the old one immediately.
   *
   * The old digest is overwritten in the same statement, so there is no window
   * in which both work — which is the whole point of a rotation triggered by a
   * suspected leak.
   */
  async rotateSecret(
    id: string,
    actorId: bigint,
  ): Promise<IntegrationSecretModel> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    await this.assertOwner(row.userId, actorId);
    if (row.blockedAt)
      throw AppException.validation('This integration is disabled. An administrator has to enable it first.');

    const type = row.type as IntegrationTypeGql;
    if (!PUSH_TYPES.has(type)) {
      throw AppException.validation(
        'This integration does not receive webhooks, so it has no URL to rotate.',
      );
    }

    const secret = this.newSecret();
    await this.db.integration.update({
      where: { id },
      data: { secretHash: secret.hash, secretRotatedAt: new Date() },
    });
    // The old URL now dies instantly and cheaply.
    if (row.secretHash)
      await this.shield.markDead(row.secretHash, 'rejected', WebhookShield.PAUSED_OR_ROTATED_TTL_SEC);
    await this.cache.bumpVersion(IntegrationsService.NS);
    this.activity.record({
      action: 'integration.secret_rotated',
      entityType: 'integration',
      entityId: id,
      entityLabel: row.label,
      summary: `Rotated the webhook URL for "${row.label}" — the previous URL stopped working immediately`,
      actorId,
    });

    return {
      id,
      webhookUrl: `${this.webhookBase()}/${TYPE_TO_URL[type]}/${id}?t=${secret.token}`,
    };
  }

  /**
   * Issue (or replace) the request-signing secret of a Custom integration.
   *
   * Returned ONCE. Stored sealed, because the server must recompute the HMAC.
   * From this moment a valid X-Signature/X-Timestamp is mandatory for the
   * integration — rotating therefore invalidates the sender's old key at once.
   */
  async rotateSigningSecret(
    id: string,
    actorId: bigint,
  ): Promise<IntegrationSigningSecretModel> {
    const row = await this.db.integration.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw AppException.notFound('That integration no longer exists.');
    await this.assertOwner(row.userId, actorId);
    if ((row.type as IntegrationTypeGql) !== IntegrationTypeGql.custom) {
      throw AppException.validation(
        'Request signing is only available for Custom Platform integrations.',
      );
    }
    const signingSecret = randomBytes(32).toString('hex');
    await this.db.integration.update({
      where: { id },
      data: { signingSecretEnc: new Uint8Array(seal(signingSecret)) },
    });
    await this.cache.bumpVersion(IntegrationsService.NS);
    this.activity.record({
      action: 'integration.signing_secret_rotated',
      entityType: 'integration',
      entityId: id,
      entityLabel: row.label,
      summary: `Rotated the signing secret for "${row.label}" — signed requests are now required`,
      actorId,
    });
    return { id, signingSecret };
  }
}
