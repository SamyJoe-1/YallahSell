import { UseGuards } from '@nestjs/common';
import { Args, Context, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import type { Request } from 'express';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { appLog, type LogLevel } from './app-log';
import { logContext } from './log-context';
import {
  AppLogFilterInput,
  ClearAppLogsInput,
  RecordClientErrorInput,
} from './dto/log.inputs';
import {
  AppLogEntryModel,
  AppLogPage,
  LogSectionModel,
  LogStatsModel,
} from './log.models';
import { LogService } from './log.service';

/**
 * Per-IP throttle for the PUBLIC client-error ingest.
 *
 * A public endpoint that appends to disk is a denial-of-service surface: one
 * script looping the mutation would fill the volume that also holds the
 * database. The ingest is still public (see the DTO comment — pre-auth crashes
 * are the ones worth catching), so it is throttled instead: 30 reports per IP
 * per minute, which is far above any honest client's rate and far below
 * anything that matters to a disk.
 *
 * In-process, deliberately: this is a cheap guard against accidents and casual
 * abuse, not a security boundary. A distributed limiter belongs at the edge
 * (rate limiting per §6), and this must never add a Redis round-trip to a path
 * that runs while the app is already broken.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const MAX_TRACKED_IPS = 10_000;
const ipHits = new Map<string, { n: number; resetAt: number }>();

function allowReport(ip: string): boolean {
  const now = Date.now();
  const hit = ipHits.get(ip);
  if (!hit || now >= hit.resetAt) {
    if (ipHits.size >= MAX_TRACKED_IPS) {
      // Bounded memory: drop expired entries, and if they were all live,
      // clear outright rather than grow without limit.
      for (const [k, v] of ipHits) if (now >= v.resetAt) ipHits.delete(k);
      if (ipHits.size >= MAX_TRACKED_IPS) ipHits.clear();
    }
    ipHits.set(ip, { n: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (hit.n >= MAX_PER_WINDOW) return false;
  hit.n++;
  return true;
}

function toModel(entry: {
  t: string;
  level: string;
  section: string;
  code: string;
  message: string;
  origin: string;
  traceId?: string;
  op?: string;
  route?: string;
  userId?: string;
  ms?: number;
  context?: Record<string, unknown>;
  stack?: string[];
}): AppLogEntryModel {
  const { context, ...rest } = entry;
  return {
    ...rest,
    contextJson: context ? JSON.stringify(context) : undefined,
  };
}

@Resolver()
export class LogResolver {
  constructor(private readonly logs: LogService) {}

  // ─────────────────────────────────────────────────────────── public ingest

  /**
   * Browser-side fault ingest. Always returns the traceId so the UI can show
   * the user a reference they can quote to support — the same id an admin
   * pastes into the log filter.
   */
  @Mutation(() => String)
  recordClientError(
    @Args('input') input: RecordClientErrorInput,
    @Context() ctx: { req?: Request },
  ): string {
    const traceId = input.traceId ?? logContext.traceId();
    const ip = ctx.req?.ip ?? 'unknown';
    if (!allowReport(ip)) return traceId;

    appLog.write({
      t: new Date().toISOString(),
      level: (input.level as LogLevel) ?? 'error',
      // Forced: a client must never be able to write into a server section and
      // pollute the bucket an operator trusts.
      section: 'frontend',
      code: input.code,
      message: input.message,
      traceId,
      route: input.route,
      origin: 'client',
      context: {
        source: input.source,
        userAgent: ctx.req?.headers['user-agent']?.slice(0, 200),
      },
      stack: input.stack,
    });
    return traceId;
  }

  // ─────────────────────────────────────────────────────────────── admin read

  @Query(() => [LogSectionModel])
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  appLogSections(): Promise<LogSectionModel[]> {
    return this.logs.listSections();
  }

  @Query(() => [String])
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  appLogDays(
    @Args('section', { nullable: true }) section?: string,
  ): Promise<string[]> {
    return this.logs.listDays(section);
  }

  @Query(() => [String])
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  appLogHours(
    @Args('day') day: string,
    @Args('section', { nullable: true }) section?: string,
  ): Promise<string[]> {
    return this.logs.listHours(day, section);
  }

  @Query(() => AppLogPage)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  async appLogEntries(
    @Args('input') input: AppLogFilterInput,
  ): Promise<AppLogPage> {
    // Flush first: an admin looking at an incident must see the line that
    // landed a second ago, not wait out the writer's 1s timer.
    await appLog.flushNow();
    const { entries, total } = await appLog.readEntries({
      day: input.day,
      hour: input.hour !== undefined ? String(input.hour) : undefined,
      sections: input.sections,
      levels: input.levels as LogLevel[] | undefined,
      search: input.search,
      traceId: input.traceId,
      code: input.code,
      offset: input.offset ?? 0,
      limit: input.limit ?? 100,
    });
    return { entries: entries.map(toModel), total };
  }

  @Query(() => LogStatsModel)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.view')
  appLogStats(@Args('day') day: string): Promise<LogStatsModel> {
    return this.logs.stats(day);
  }

  // ────────────────────────────────────────────────────────────── admin write

  /**
   * Destructive: separate permission from viewing. Reading logs is diagnostic;
   * deleting them destroys the evidence of an incident, so it is not something
   * every operator who can look should be able to do.
   */
  @Mutation(() => Int)
  @UseGuards(GqlAuthGuard, PermissionsGuard)
  @Permissions('logs.manage')
  clearAppLogs(@Args('input') input: ClearAppLogsInput): Promise<number> {
    return this.logs.clear(input);
  }
}
