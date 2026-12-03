import { MerchantScopeService } from '../scope/merchant-scope.service';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthzService } from '../authz/authz.service';
import { isAgentTeamMember } from '../authz/agent-team';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException } from '../common/errors/app.exception';
import { ExportJobModel } from '../admin/admin.models';
import {
  ReportExportFormat,
  ReportFilterInput,
} from '../reports/reports.models';
import { InsightsService } from './insights.service';
import { InsightsExportService } from './insights-export.service';
import { InsightsPayloadModel } from './insights.models';

/**
 * Insights & performance — one read query, plus the PDF export job.
 *
 * SAME THREE GRANTS AS REPORTS, resolved HERE rather than by the guard:
 *   reports.view          staff — platform totals; `merchantId` is a free filter.
 *   reports.viewOwn       merchant — the same page, `merchantId` FORCED to `me.id`.
 *   reports.viewOwnAgent  agent/supervisor — the same page, `agentId` FORCED to `me.id`.
 *
 * One grant for the whole reporting section is deliberate (see
 * prisma/permissions.mjs): these are views of one aggregate, and a role that
 * may read revenue but not the delivery rate behind it is a role nobody has
 * asked for. `.view` wins when a caller somehow holds both.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class InsightsResolver {
  constructor(
    private readonly service: InsightsService,
    private readonly exports: InsightsExportService,
    private readonly authz: AuthzService,
    private readonly prisma: PrismaService,
    private readonly scope: MerchantScopeService,
  ) {}

  private async scopeFilter(
    filter: ReportFilterInput,
    me: AuthContextUser,
  ): Promise<ReportFilterInput> {
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('reports.view')) return this.scope.scopeReportFilter(me, filter);
    // 127 — an active agency is AND-scoped to its merchant set.
    if (perms.has('reports.viewAgency')) return this.scope.scopeReportFilter(me, filter);
    // A team lead opening ONE team member's report (Agents page -> Analytics).
    // Only `agents.viewReports` holders, and only for an account the agent-team
    // scope accepts — an Admin, a Merchant or a dual-role account answers
    // "forbidden" exactly like an unknown id. Without the grant this branch is
    // skipped and the caller stays forced to their OWN agent id below.
    if (
      perms.has('agents.viewReports') &&
      filter.agentId &&
      filter.agentId !== String(me.id)
    ) {
      if (
        !/^[1-9]\d{0,17}$/.test(filter.agentId) ||
        !(await isAgentTeamMember(this.prisma, BigInt(filter.agentId)))
      ) {
        throw AppException.forbidden();
      }
      return filter;
    }
    if (perms.has('reports.viewOwn')) {
      return { ...filter, merchantId: String(me.id) };
    }
    if (perms.has('reports.viewOwnAgent')) {
      return { ...filter, agentId: String(me.id) };
    }
    throw AppException.forbidden();
  }

  /** Merchant names on the leaderboard are PII-gated like everywhere else. */
  private canViewNames(me: AuthContextUser): Promise<boolean> {
    return this.authz.hasAll(me.id, ['users.viewPii']);
  }

  @Query(() => InsightsPayloadModel, {
    description:
      'Operational health for a window and set of filters: the settlement rates, the status breakdown, the call-center leaderboard and the call-load grid. Same filter input and same grants as `report`.',
  })
  async insights(
    @Args('filter') filter: ReportFilterInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<InsightsPayloadModel> {
    const scoped = await this.scopeFilter(filter, me);
    return this.service.insights(scoped, await this.canViewNames(me));
  }

  @Mutation(() => ExportJobModel, {
    description:
      'Generate a structured PDF of the current insights view (every figure, every row). xlsx is produced client-side.',
  })
  async insightsStartExport(
    @Args('filter') filter: ReportFilterInput,
    @Args('format', { type: () => ReportExportFormat })
    format: ReportExportFormat,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    if (format !== ReportExportFormat.PDF) {
      throw AppException.validation(
        'Only PDF is generated server-side; xlsx is built in the browser.',
      );
    }
    const scoped = await this.scopeFilter(filter, me);
    return this.exports.start(me.id, scoped, await this.canViewNames(me));
  }

  @Query(() => ExportJobModel, {
    description: 'Poll an insights export job started with insightsStartExport.',
  })
  insightsExportJob(
    @Args('id', { type: () => ID }) id: string,
    @CurrentUser() me: AuthContextUser,
  ): Promise<ExportJobModel> {
    // No extra grant check: a job id only ever comes from `insightsStartExport`
    // (which enforces the scope), and `exports.job` is owner-scoped — it throws
    // for anyone but the caller who started it.
    return this.exports.job(id, me.id);
  }
}
