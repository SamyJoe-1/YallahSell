import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { ExportJobModel } from '../admin/admin.models';
import { StockReportService } from './stock-report.service';
import { StockReportExportService } from './stock-report-export.service';
import {
  StockExportFormat,
  StockExportTable,
  StockMovementPageModel,
  StockMovementQueryArgs,
  StockProductOptionModel,
  StockReportFilterInput,
  StockSkuOptionModel,
  StockSkuPageModel,
  StockSkuQueryArgs,
} from './stock-report.models';

/**
 * Stock Management (Reports section) — two paginated table queries over one
 * shared filter, plus the export job.
 *
 * TWO grants, resolved HERE (not by the guard, which only proves "may call"):
 *   reports.view     staff — every merchant's stock; `merchantId` is a free filter.
 *   reports.viewOwn  merchant — `merchantId` FORCED to the caller's own id.
 * `.view` wins when a caller holds both.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class StockReportResolver {
  constructor(
    private readonly stock: StockReportService,
    private readonly exports: StockReportExportService,
    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
  ) {}

  private async scopeFilter(
    filter: StockReportFilterInput,
    me: AuthContextUser,
  ): Promise<StockReportFilterInput> {
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('reports.view')) return this.scope.scopeReportFilter(me, filter);
    // 127 — an active agency is AND-scoped to its merchant set.
    if (perms.has('reports.viewAgency')) return this.scope.scopeReportFilter(me, filter);
    if (perms.has('reports.viewOwn')) {
      return { ...filter, merchantId: String(me.id) };
    }
    throw AppException.forbidden();
  }

  /** Staff (`reports.view`) may see the QS account columns; a merchant never does. */
  private async isStaff(me: AuthContextUser): Promise<boolean> {
    return (await this.authz.getEffectivePermissions(me.id)).has('reports.view');
  }

  @Query(() => StockMovementPageModel, {
    description:
      'Per-SKU stock inc/dec ledger, newest first — order-driven moves merged with manual admin corrections. Server-paginated and server-sorted.',
  })
  async stockMovements(
    @Args('filter') filter: StockReportFilterInput,
    @Args('query', { type: () => StockMovementQueryArgs, nullable: true })
    query: StockMovementQueryArgs | undefined,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StockMovementPageModel> {
    return this.stock.movements(
      await this.scopeFilter(filter, me),
      query ?? new StockMovementQueryArgs(),
    );
  }

  @Query(() => StockSkuPageModel, {
    description:
      'SKU roster with live stock and alert band, for the same shared filter. Server-paginated and server-sorted.',
  })
  async stockSkus(
    @Args('filter') filter: StockReportFilterInput,
    @Args('query', { type: () => StockSkuQueryArgs, nullable: true })
    query: StockSkuQueryArgs | undefined,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StockSkuPageModel> {
    return this.stock.skus(
      await this.scopeFilter(filter, me),
      query ?? new StockSkuQueryArgs(),
      await this.isStaff(me),
    );
  }

  @Query(() => [StockSkuOptionModel], {
    description:
      'SKU type-ahead for the Stock Management filter (code / product title).',
  })
  async stockSkuSearch(
    @Args('q') q: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StockSkuOptionModel[]> {
    if (!q || q.trim().length < 2) return [];
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (!perms.has('reports.view') && !perms.has('reports.viewOwn') && !perms.has('reports.viewAgency')) {
      throw AppException.forbidden();
    }
    const f = perms.has('reports.view')
      ? null
      : await this.scope.scopeReportFilter(me, {} as StockReportFilterInput);
    const merchantId = perms.has('reports.view') || f?.agencyScope ? undefined : String(me.id);
    return this.stock.searchSkus(q, merchantId, f?.agencyScope?.ids);
  }

  @Query(() => [StockProductOptionModel], {
    description:
      'Product type-ahead for the Stock Management filter. A `reports.viewOwn` caller is offered only products he owns a SKU on or that ride our pooled marketplace stock; staff see every product.',
  })
  async stockProductSearch(
    @Args('q') q: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<StockProductOptionModel[]> {
    if (!q || q.trim().length < 2) return [];
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (!perms.has('reports.view') && !perms.has('reports.viewOwn') && !perms.has('reports.viewAgency')) {
      throw AppException.forbidden();
    }
    const f = perms.has('reports.view')
      ? null
      : await this.scope.scopeReportFilter(me, {} as StockReportFilterInput);
    const merchantId = perms.has('reports.view') || f?.agencyScope ? undefined : String(me.id);
    return this.stock.searchProducts(q, merchantId, f?.agencyScope?.ids);
  }

  @Mutation(() => ExportJobModel, {
    description:
      'Generate a full-set export (xlsx or PDF) of one Stock Management table for the current filter.',
  })
  async stockReportStartExport(
    @Args('filter') filter: StockReportFilterInput,
    @Args('table', { type: () => StockExportTable }) table: StockExportTable,
    @Args('format', { type: () => StockExportFormat })
    format: StockExportFormat,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.start(
      me.id,
      await this.scopeFilter(filter, me),
      table,
      format,
      await this.isStaff(me),
    );
  }

  @Query(() => ExportJobModel)
  async stockReportExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    return this.exports.job(id, me.id);
  }
}
