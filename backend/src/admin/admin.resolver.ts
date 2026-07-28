import { Args, ID, Int, Query, Resolver, Mutation } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../authz/permissions.decorator';
import { PermissionsGuard } from '../authz/permissions.guard';
import type { AuthContextUser } from '../auth/auth.types';
import {
  AdminCountriesArgs,
  AdminExportArgs,
  AdminLanesArgs,
  AdminListArgs,
  AdminPermissionsArgs,
  AdminProductsArgs,
  AdminRolesArgs,
  AdminUsersArgs,
  SetUserRolesInput,
  UpdateCountryInput,
  UpsertLaneInput,
} from './admin.args';
import {
  AdminCountryPageModel,
  AdminLaneOriginModel,
  AdminLanePageModel,
  AdminPermissionPageModel,
  AdminProductPageModel,
  RoleChipModel,
  AdminRolePageModel,
  AdminUserPageModel,
  ExportJobModel,
} from './admin.models';
import { AdminUsersService } from './admin.users.service';
import { AdminCatalogService } from './admin.catalog.service';
import { AdminAccessService } from './admin.access.service';
import { AdminMutationsService } from './admin.mutations.service';
import {
  AdminExportService,
  type ExportColumn,
  type ExportFetcher,
} from './admin.export.service';

/**
 * Every admin list and its export, behind one guard pair.
 *
 * `@Permissions` is per-query, never per-module: "can see the Users page" and
 * "can see the Roles page" are different grants, and a module-level guard would
 * collapse them into one. The frontend hides what the user cannot reach, but
 * hiding is a courtesy — this is the enforcement.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class AdminResolver {
  constructor(
    private readonly users: AdminUsersService,
    private readonly catalog: AdminCatalogService,
    private readonly access: AdminAccessService,
    private readonly exports: AdminExportService,
    private readonly writes: AdminMutationsService,
  ) {}

  // ── Lists ──────────────────────────────────────────────────────────────────

  @Query(() => AdminUserPageModel)
  @Permissions('users.view')
  adminUsers(
    @Args() args: AdminUsersArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<AdminUserPageModel> {
    return this.users.list(args, me.id);
  }

  @Query(() => AdminProductPageModel)
  @Permissions('products.view')
  adminProducts(@Args() args: AdminProductsArgs): Promise<AdminProductPageModel> {
    return this.catalog.products(args);
  }

  @Query(() => AdminCountryPageModel)
  @Permissions('countries.view')
  adminCountries(
    @Args() args: AdminCountriesArgs,
  ): Promise<AdminCountryPageModel> {
    return this.catalog.countries(args);
  }

  @Query(() => AdminLanePageModel)
  @Permissions('countries.view')
  adminShippingLanes(@Args() args: AdminLanesArgs): Promise<AdminLanePageModel> {
    return this.catalog.lanes(args);
  }

  /**
   * The SKU form's lane dropdown. Separate from the list because it answers a
   * different question — "what may I choose", not "what exists" — and returning
   * inactive lanes to a picker would offer options the FK then rejects.
   */
  @Query(() => [AdminLaneOriginModel])
  @Permissions('products.view')
  adminLanesInto(
    @Args('countryId', { type: () => Number }) countryId: number,
  ): Promise<AdminLaneOriginModel[]> {
    return this.catalog.lanesInto(countryId);
  }

  @Query(() => AdminRolePageModel)
  @Permissions('roles.view')
  adminRoles(@Args() args: AdminRolesArgs): Promise<AdminRolePageModel> {
    return this.access.roles(args);
  }

  @Query(() => AdminPermissionPageModel)
  @Permissions('permissions.view')
  adminPermissions(
    @Args() args: AdminPermissionsArgs,
  ): Promise<AdminPermissionPageModel> {
    return this.access.permissions(args);
  }

  // ── Filter option sources ──────────────────────────────────────────────────

  @Query(() => [RoleChipModel])
  @Permissions('users.view')
  adminRoleOptions(): Promise<RoleChipModel[]> {
    return this.access.roleOptions();
  }

  @Query(() => [String])
  @Permissions('permissions.view')
  adminPermissionGroups(): Promise<string[]> {
    return this.access.permissionGroups();
  }

  // ── Mutations ──────────────────────────────────────────────────────────────
  //
  // Each write is guarded by the `.manage` counterpart of the `.view` grant on
  // its list. Read and write are separate permissions on purpose: "can see the
  // countries table" and "can change an exchange rate" are not the same trust,
  // and collapsing them is how a support agent ends up able to reprice a market.

  @Mutation(() => Boolean)
  @Permissions('countries.manage')
  async adminUpdateCountry(
    @Args('input') input: UpdateCountryInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.updateCountry({ ...input, actorId: me.id });
    return true;
  }

  @Mutation(() => Int)
  @Permissions('countries.manage')
  adminUpsertLane(@Args('input') input: UpsertLaneInput): Promise<number> {
    return this.writes.upsertLane(input);
  }

  @Mutation(() => Boolean)
  @Permissions('countries.manage')
  async adminDeleteLane(
    @Args('id', { type: () => Int }) id: number,
  ): Promise<boolean> {
    await this.writes.deleteLane(id);
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('roles.manage')
  async adminDeleteRole(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    await this.writes.deleteRole(BigInt(id));
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('permissions.manage')
  async adminDeletePermission(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    await this.writes.deletePermission(BigInt(id));
    return true;
  }

  @Mutation(() => Boolean)
  @Permissions('users.manage')
  async adminSetUserRoles(
    @Args('input') input: SetUserRolesInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.writes.setUserRoles({
      userId: BigInt(input.userId),
      roleIds: input.roleIds.map((r) => BigInt(r)),
      primaryRoleId: input.primaryRoleId ? BigInt(input.primaryRoleId) : undefined,
      actorId: me.id,
    });
    return true;
  }

  // ── Export ─────────────────────────────────────────────────────────────────

  /**
   * Column sets live server-side, keyed by list.
   *
   * The alternative — the client posting the columns it wants — makes the
   * export a client-defined projection of the database, which is both a data
   * exposure surface (ask for `email` without `users.viewPii`) and a guarantee
   * that the sheet and the screen drift apart.
   */
  private static readonly COLUMNS: Record<string, ExportColumn[]> = {
    users: [
      { key: 'id', label: 'ID', type: 'number', width: 10 },
      { key: 'username', label: 'Username', width: 24 },
      { key: 'firstName', label: 'First name', width: 18 },
      { key: 'lastName', label: 'Last name', width: 18 },
      { key: 'email', label: 'Email', width: 30 },
      { key: 'phone', label: 'Phone', width: 18 },
      { key: 'roleNames', label: 'Roles', width: 28 },
      { key: 'status', label: 'Status', width: 12 },
      { key: 'countryCode', label: 'Country', width: 10 },
      { key: 'emailVerified', label: 'Email verified', type: 'bool', width: 14 },
      { key: 'overrideCount', label: 'Overrides', type: 'number', width: 11 },
      { key: 'createdAt', label: 'Registered', type: 'date', width: 20 },
    ],
    products: [
      { key: 'id', label: 'ID', type: 'number', width: 10 },
      { key: 'title', label: 'Product', width: 40 },
      { key: 'slug', label: 'Slug', width: 30 },
      { key: 'categoryName', label: 'Category', width: 20 },
      { key: 'supplyModel', label: 'Supply model', width: 16 },
      { key: 'countryCodes', label: 'Countries', width: 20 },
      { key: 'skuCount', label: 'SKUs', type: 'number', width: 8 },
      { key: 'availableUnits', label: 'Units', type: 'number', width: 10 },
      { key: 'fromPrice', label: 'From price', type: 'number', width: 12 },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'availability', label: 'Listed', type: 'bool', width: 10 },
      { key: 'createdAt', label: 'Created', type: 'date', width: 20 },
    ],
    countries: [
      { key: 'code', label: 'Code', width: 8 },
      { key: 'name', label: 'Country', width: 24 },
      { key: 'currencyCode', label: 'Currency', width: 10 },
      { key: 'exchangeRate', label: 'Rate per USD', type: 'number', width: 16 },
      { key: 'usdPerUnit', label: 'USD per unit', type: 'number', width: 16 },
      { key: 'fulfillmentFee', label: 'Fulfillment fee', type: 'number', width: 16 },
      { key: 'productsCount', label: 'Products', type: 'number', width: 11 },
      { key: 'inboundLanes', label: 'Inbound lanes', type: 'number', width: 14 },
      { key: 'active', label: 'Active', type: 'bool', width: 10 },
    ],
    lanes: [
      { key: 'countryCode', label: 'Destination', width: 14 },
      { key: 'countryName', label: 'Country', width: 24 },
      { key: 'originCodes', label: 'Ships from', width: 30 },
      { key: 'originCount', label: 'Origins', type: 'number', width: 10 },
      { key: 'unreachable', label: 'Unreachable', type: 'bool', width: 13 },
      { key: 'domesticMissing', label: 'No domestic lane', type: 'bool', width: 18 },
    ],
    roles: [
      { key: 'id', label: 'ID', type: 'number', width: 8 },
      { key: 'name', label: 'Role', width: 24 },
      { key: 'key', label: 'Key', width: 24 },
      { key: 'scope', label: 'Scope', width: 12 },
      { key: 'userCount', label: 'Users', type: 'number', width: 10 },
      { key: 'permissionCount', label: 'Permissions', type: 'number', width: 13 },
      { key: 'permissionGroups', label: 'Sections', width: 34 },
      { key: 'isSystem', label: 'System', type: 'bool', width: 10 },
      { key: 'createdAt', label: 'Created', type: 'date', width: 20 },
    ],
    permissions: [
      { key: 'key', label: 'Permission', width: 30 },
      { key: 'group', label: 'Section', width: 18 },
      { key: 'description', label: 'Description', width: 44 },
      { key: 'roleCount', label: 'Roles', type: 'number', width: 9 },
      { key: 'allowCount', label: 'User allows', type: 'number', width: 13 },
      { key: 'denyCount', label: 'User denies', type: 'number', width: 13 },
      { key: 'orphaned', label: 'Unused', type: 'bool', width: 10 },
    ],
  };

  /**
   * Start an export of the list the user is looking at.
   *
   * `kind` selects BOTH the fetcher and the column set, and the permission
   * checked is the same one that guards the list — so nothing can be exported
   * that could not be read on screen. Export is not a second, weaker door.
   */
  @Mutation(() => ExportJobModel)
  @Permissions('exports.create')
  async adminStartExport(
    @Args() full: AdminExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    const { kind, ...args } = full;
    const columns = AdminResolver.COLUMNS[kind];
    const fetcher = this.fetcherFor(kind, args, me);
    if (!columns || !fetcher) {
      throw new Error(`Unknown export kind: ${kind}`);
    }
    return this.exports.start({ kind, columns, args, ownerId: me.id }, fetcher);
  }

  @Query(() => ExportJobModel)
  @Permissions('exports.create')
  adminExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.get(id, me.id);
  }

  /**
   * Drains one list, page by page, flattening each row to sheet-friendly
   * scalars. Arrays become comma-joined strings here rather than in the
   * encoder — the encoder takes JSON and knows nothing about roles or flags,
   * which is exactly what keeps it a reusable service.
   */
  private fetcherFor(
    kind: string,
    base: AdminListArgs,
    me: AuthContextUser,
  ): ExportFetcher | undefined {
    const withPage = <T extends AdminListArgs>(a: T, p: number, n: number): T =>
      Object.assign(Object.create(Object.getPrototypeOf(a) as object) as T, a, {
        page: p,
        perPage: n,
      });

    switch (kind) {
      case 'users':
        return async (page, perPage) => {
          const r = await this.users.list(
            withPage(base as AdminUsersArgs, page, perPage),
            me.id,
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((u) => ({
              ...u,
              roleNames: u.roles.map((x) => x.name).join(', '),
            })),
          };
        };
      case 'products':
        return async (page, perPage) => {
          const r = await this.catalog.products(
            withPage(base as AdminProductsArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((p) => ({
              ...p,
              countryCodes: p.countryCodes.join(', '),
            })),
          };
        };
      case 'countries':
        return async (page, perPage) => {
          const r = await this.catalog.countries(
            withPage(base as AdminCountriesArgs, page, perPage),
          );
          return { total: r.pageInfo.total, rows: r.rows };
        };
      case 'lanes':
        return async (page, perPage) => {
          const r = await this.catalog.lanes(
            withPage(base as AdminLanesArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((l) => ({
              ...l,
              originCodes: l.origins.map((o) => o.code).join(', '),
            })),
          };
        };
      case 'roles':
        return async (page, perPage) => {
          const r = await this.access.roles(
            withPage(base as AdminRolesArgs, page, perPage),
          );
          return {
            total: r.pageInfo.total,
            rows: r.rows.map((x) => ({
              ...x,
              permissionGroups: x.permissionGroups.join(', '),
            })),
          };
        };
      case 'permissions':
        return async (page, perPage) => {
          const r = await this.access.permissions(
            withPage(base as AdminPermissionsArgs, page, perPage),
          );
          return { total: r.pageInfo.total, rows: r.rows };
        };
      default:
        return undefined;
    }
  }
}
