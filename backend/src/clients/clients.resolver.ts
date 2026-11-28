import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { AppException } from '../common/errors/app.exception';
import { ClientsService, dateFilters, type Viewer } from './clients.service';
import { AdminExportService, type ExportColumn, type ExportFetcher } from '../admin/admin.export.service';
import { ExportJobModel } from '../admin/admin.models';
import {
  ClientExportArgs,
  ClientListArgs,
  ClientOrderCreatedModel,
  ClientOrderDefaultsModel,
  ClientOrderModel,
  ClientPageModel,
  ClientPartnerModel,
  ClientProfileModel,
  ClientTabCountsModel,
  CreateClientInput,
  CreateClientOrderInput,
  ImportClientsInput,
  ImportClientsResultModel,
} from './clients.models';
import { ClientGroupRefModel } from './client-groups.models';

/**
 * Clients.
 *
 *   clients.view      staff: every client, every merchant, Hidden + Fresh Leads
 *   clients.viewOwn   merchant: only clients who ordered from HIM, own numbers
 *   clients.hide      Hide / Unhide
 *   clients.create    Create client + Import clients
 *
 * Reads resolve the viewer ONCE, here (`viewer`), and hand the service a plain
 * `{ id, all }` — the scope is never re-derived deeper down. Writes carry their
 * own `@Permissions`; Create Order also needs `orders.create`.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class ClientsResolver {
  /** The sheet's columns, in canonical order. A request may drop columns, never add one. */
  private static readonly EXPORT_COLUMNS: ExportColumn[] = [
    { key: 'id', label: 'ID', type: 'int' },
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'phone', label: 'Phone', type: 'text' },
    { key: 'country', label: 'Country', type: 'text' },
    { key: 'groups', label: 'Groups', type: 'text' },
    { key: 'createdAt', label: 'Created', type: 'date' },
    { key: 'orders', label: 'Orders', type: 'int' },
    { key: 'cancelled', label: 'Cancelled', type: 'int' },
    { key: 'confirmed', label: 'Confirmed', type: 'int' },
    { key: 'delivered', label: 'Delivered', type: 'int' },
    { key: 'returned', label: 'Returned', type: 'int' },
    { key: 'cod', label: 'COD', type: 'number' },
    { key: 'sales', label: 'Sales', type: 'number' },
    { key: 'currency', label: 'Currency', type: 'text' },
    { key: 'lastStatus', label: 'Last order status', type: 'text' },
    { key: 'lastOrderAt', label: 'Last order date', type: 'date' },
  ];

  constructor(
    private readonly service: ClientsService,
    private readonly authz: AuthzService,
    private readonly exports: AdminExportService,
  ) {}

  private async viewer(me: AuthContextUser): Promise<Viewer> {
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('clients.view')) return { id: me.id, all: true };
    if (perms.has('clients.viewOwn')) return { id: me.id, all: false };
    if (perms.has('clients.viewGroups')) return { id: me.id, all: false, agent: true };
    throw AppException.forbidden();
  }

  @Query(() => ClientPageModel, {
    description: 'One page of clients for a tab, with their order numbers and latest order.',
  })
  async clients(
    @Args() args: ClientListArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientPageModel> {
    return this.service.list(await this.viewer(me), args);
  }

  @Query(() => [ClientGroupRefModel], {
    description: 'Groups the Clients Group filter can pick (staff: all, agent: his own).',
  })
  async clientGroupFilterOptions(@CurrentUser() me: AuthContextUser): Promise<ClientGroupRefModel[]> {
    return this.service.groupOptions(await this.viewer(me));
  }

  @Query(() => ClientTabCountsModel)
  async clientTabCounts(@CurrentUser() me: AuthContextUser): Promise<ClientTabCountsModel> {
    return this.service.tabCounts(await this.viewer(me));
  }

  @Query(() => ClientProfileModel)
  async clientProfile(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientProfileModel> {
    return this.service.profile(await this.viewer(me), BigInt(id));
  }

  @Query(() => [ClientPartnerModel], {
    description: 'Staff only. The merchants this client ordered from.',
  })
  async clientMerchants(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientPartnerModel[]> {
    return this.service.merchantsOf(await this.viewer(me), BigInt(id));
  }

  @Query(() => [ClientPartnerModel], {
    description: 'Staff only. The agents who handled this client orders.',
  })
  async clientAgents(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientPartnerModel[]> {
    return this.service.agentsOf(await this.viewer(me), BigInt(id));
  }

  @Query(() => [ClientOrderModel], {
    description: 'The latest orders of the client, with their product lines.',
  })
  async clientOrders(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientOrderModel[]> {
    return this.service.ordersOf(await this.viewer(me), BigInt(id));
  }

  @Query(() => ClientOrderDefaultsModel)
  @Permissions('orders.create')
  async clientOrderDefaults(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientOrderDefaultsModel> {
    return this.service.orderDefaults(await this.viewer(me), BigInt(id));
  }

  @Mutation(() => ExportJobModel, {
    description:
      'Start an xlsx export of the Clients table under the current tab / search / ticked rows, in the caller scope. Poll with clientsExportJob.',
  })
  @Permissions('clients.export')
  async clientsStartExport(
    @Args() args: ClientExportArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    const viewer = await this.viewer(me);
    const wanted = new Set(args.columns ?? []);
    const picked = ClientsResolver.EXPORT_COLUMNS.filter((c) => wanted.has(c.key));
    const columns = picked.length ? picked : ClientsResolver.EXPORT_COLUMNS;
    const ids = (args.ids ?? []).filter((i) => /^\d+$/.test(i)).map((i) => BigInt(i));
    const fetcher: ExportFetcher = async (page, perPage) => {
      const r = await this.service.exportPage(
        viewer,
        {
          tab: args.tab,
          search: args.search,
          ids: ids.length ? ids : undefined,
          filters: {
            statuses: args.statuses,
            merchantIds: args.merchantIds,
            productIds: args.productIds,
            groupIds: args.groupIds,
            ...dateFilters(args.datePreset, args.dateFrom, args.dateTo),
          },
        },
        page,
        perPage,
      );
      return { total: r.total, rows: r.rows };
    };
    return this.exports.start({ kind: 'clients', columns, args, ownerId: me.id }, fetcher);
  }

  @Query(() => ExportJobModel, { description: 'Poll a Clients export started with clientsStartExport.' })
  @Permissions('clients.export')
  clientsExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.get(id, me.id);
  }

  @Mutation(() => Number, { description: 'Hide or unhide clients. Returns how many changed.' })
  @Permissions('clients.view', 'clients.hide')
  async setClientsHidden(
    @Args('ids', { type: () => [ID] }) ids: string[],
    @Args('hidden') hidden: boolean,
    @CurrentUser() me: AuthContextUser,
  ): Promise<number> {
    if (ids.length === 0 || ids.length > 500 || ids.some((i) => !/^\d+$/.test(i))) {
      throw AppException.validation('Pick between 1 and 500 clients');
    }
    return this.service.setHidden(ids.map((i) => BigInt(i)), hidden, me.id);
  }

  @Mutation(() => Boolean, { description: 'Soft-delete a client that has no live order (Fresh Leads).' })
  @Permissions('clients.view', 'clients.delete')
  async deleteClient(
    @Args("id", { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<boolean> {
    await this.service.deleteClient(BigInt(id), me.id);
    return true;
  }

  @Mutation(() => ClientOrderCreatedModel, {
    description:
      'Create one order for a client and log the call: Processing (answered), No Answer (no-answer call) or Cancelled (answered + reason).',
  })
  @Permissions('orders.create')
  async createClientOrder(
    @Args('input') input: CreateClientOrderInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientOrderCreatedModel> {
    return this.service.createOrder(await this.viewer(me), input, me.id);
  }

  @Mutation(() => ClientProfileModel)
  @Permissions('clients.view', 'clients.create')
  async createClient(
    @Args('input') input: CreateClientInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ClientProfileModel> {
    return this.service.createClient(input, me.id);
  }

  @Mutation(() => ImportClientsResultModel, {
    description:
      'One chunk (up to 500 rows) of the client importer. Existing phones are skipped as duplicated.',
  })
  @Permissions('clients.view', 'clients.create')
  async importClients(
    @Args('input') input: ImportClientsInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ImportClientsResultModel> {
    return this.service.importChunk(input.rows, me.id);
  }
}
