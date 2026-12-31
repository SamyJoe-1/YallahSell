/**
 * The intake queue's data layer (047).
 *
 * Everything that reads or writes `integration_intake_job` goes through here:
 * the webhook door enqueues, the consumer claims and records outcomes, the
 * admin page lists and re-queues. No business logic — that is
 * `OrderIngestService`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY A DB TABLE AND NOT KAFKA
 * ─────────────────────────────────────────────────────────────────────────────
 * The requirement is "retry hourly, five times, then park it where an operator
 * can read the log, retry one, or delete in bulk". That is a job TABLE, not a
 * log stream: Kafka has no per-message delay, no per-message delete, and no
 * natural "show me this one's history". `kafkajs` stays where it belongs
 * (activity, notifications). At this volume — thousands of orders a day, not a
 * second — a single-writer interval over an indexed table is correct and
 * boring.
 */

import { IntegrationBlockService } from './integration-block.service';
import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { merchantRef } from '../common/merchant-ref';
import { paginate } from '../admin/admin.util';
import type { PageInfoModel } from '../admin/admin.models';
import type { IntakeSource } from './adapters';
import { IntakeJobSourceGql, IntakeJobStatusGql } from './intake-queue.models';

// `IntakeSource` and Prisma's generated `IntegrationIntakeSource` enum share the
// same identifiers (`easy_order`, `google_sheet`, …); the `@map` in the schema
// is what turns them into the DB's hyphenated strings on the wire. So the two
// are interchangeable here with no translation table.

export interface EnqueueInput {
  integrationId: string;
  /** partner_rest bypasses the queue entirely — never enqueue it. */
  source: Exclude<IntakeSource, 'partner_rest'>;
  /** Stable across a source's retries of one event. */
  eventId: string;
  rawPayload: string;
  headers?: Record<string, string> | null;
  /** 155: store it as `ignored` — seen on Intake, never claimed, retried or counted. */
  ignored?: boolean;
}

/** A row the consumer has claimed and must now process. */
export interface ClaimedJob {
  id: bigint;
  integrationId: string;
  source: IntakeSource;
  rawPayload: string;
  headersJson: unknown;
  attempts: number;
  maxAttempts: number;
  /** Non-null ⇒ this job has failed before (auto retry or manual re-queue). */
  lastError: string | null;
}

interface ErrorLogEntry {
  attempt: number;
  at: string;
  error: string;
}

@Injectable()
export class IntakeQueueService {
  private static readonly logger = new Logger(IntakeQueueService.name);

  /** Hourly, per the owner's spec. */
  static readonly RETRY_INTERVAL_MS = 60 * 60 * 1000;
  /** Kept in the JSON column, trimmed so one pathological job cannot bloat it. */
  private static readonly MAX_LOG_ENTRIES = 20;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly auth: PrismaService,
    private readonly block: IntegrationBlockService,
  ) {}

  /* ══════════════════════════════════════════════════════════════════════
   * ENQUEUE — the only write the webhook door makes
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Idempotent. `uq_intake_event (integration_id, event_id)` is the guard — a
   * retried webhook, or a replay that slipped past the 48h Redis window, lands
   * here as a `duplicate` and nothing is created twice.
   *
   * Bumps the connection's `ordersReceived` counter (and the `int` cache
   * namespace) on a genuine new delivery, so the Integrations dashboard shows
   * the connection working the moment a payload is accepted — not only once it
   * becomes an order.
   */
  async enqueue(input: EnqueueInput): Promise<'queued' | 'duplicate' | 'ignored'> {
    try {
      if (input.ignored) {
        // createMany = ONE insert, no read-back.
        await this.db.integrationIntakeJob.createMany({
          data: [
            {
              integrationId: input.integrationId,
              source: input.source,
              eventId: input.eventId.slice(0, 100),
              rawPayload: input.rawPayload,
              headersJson: input.headers ?? Prisma.JsonNull,
              status: 'ignored',
            },
          ],
        });
        return 'ignored';
      }
      await this.db.integrationIntakeJob.create({
        data: {
          integrationId: input.integrationId,
          source: input.source,
          eventId: input.eventId.slice(0, 100),
          rawPayload: input.rawPayload,
          headersJson: input.headers ?? Prisma.JsonNull,
          status: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        return 'duplicate';
      }
      throw e;
    }

    await this.db.integration
      .update({
        where: { id: input.integrationId },
        data: { ordersReceived: { increment: 1 }, lastReceivedAt: new Date() },
      })
      .catch((e: unknown) =>
        IntakeQueueService.logger.warn(
          `counter bump failed for ${input.integrationId}: ${
            e instanceof Error ? e.message : String(e)
          }`,
        ),
      );
    void this.cache.bumpVersion('int');
    return 'queued';
  }

  /* ══════════════════════════════════════════════════════════════════════
   * CLAIM — flip due rows to `retrying` so a second tick cannot take them
   * ══════════════════════════════════════════════════════════════════════ */

  async claimDue(limit: number): Promise<ClaimedJob[]> {
    const due = await this.db.integrationIntakeJob.findMany({
      where: {
        status: { in: ['pending', 'retrying'] },
        nextAttemptAt: { lte: new Date() },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: {
        id: true,
        integrationId: true,
        source: true,
        rawPayload: true,
        headersJson: true,
        attempts: true,
        maxAttempts: true,
        lastError: true,
        status: true,
      },
    });

    const claimed: ClaimedJob[] = [];
    for (const row of due) {
      // Compare-and-swap on the status we just read. If a concurrent worker (or
      // a manual re-queue) moved it first, `count` is 0 and we skip it.
      const { count } = await this.db.integrationIntakeJob.updateMany({
        where: { id: row.id, status: row.status },
        data: { status: 'retrying' },
      });
      if (count === 1) {
        claimed.push({
          id: row.id,
          integrationId: row.integrationId,
          source: row.source,
          rawPayload: row.rawPayload,
          headersJson: row.headersJson,
          attempts: row.attempts,
          maxAttempts: row.maxAttempts,
          lastError: row.lastError,
        });
      }
    }
    return claimed;
  }

  /* ══════════════════════════════════════════════════════════════════════
   * OUTCOMES
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Record a failed attempt. `terminal` skips the remaining retries and parks
   * the job as `dead` now — a payload that can never succeed should not sit in
   * the queue for five hours first.
   *
   * (Success needs no method here: `OrderIngestService` flips the row to `done`
   * inside the same transaction as the order insert.)
   */
  async markFailed(
    job: ClaimedJob,
    opts: { terminal: boolean; error: string },
  ): Promise<{ dead: boolean; attempts: number; maxAttempts: number }> {
    const current = await this.db.integrationIntakeJob.findUnique({
      where: { id: job.id },
      select: { attempts: true, maxAttempts: true, errorLog: true },
    });
    if (!current) return { dead: false, attempts: 0, maxAttempts: 0 };

    const attempts = current.attempts + 1;
    const dead = opts.terminal || attempts >= current.maxAttempts;

    const log: ErrorLogEntry[] = Array.isArray(current.errorLog)
      ? (current.errorLog as unknown as ErrorLogEntry[])
      : [];
    log.push({
      attempt: attempts,
      at: new Date().toISOString(),
      error: opts.error.slice(0, 500),
    });

    await this.db.integrationIntakeJob.update({
      where: { id: job.id },
      data: {
        status: dead ? 'dead' : 'retrying',
        attempts,
        lastError: opts.error.slice(0, 1000),
        errorLog: log.slice(
          -IntakeQueueService.MAX_LOG_ENTRIES,
        ) as unknown as Prisma.InputJsonValue,
        nextAttemptAt: dead
          ? new Date()
          : new Date(Date.now() + IntakeQueueService.RETRY_INTERVAL_MS),
      },
    });

    IntakeQueueService.logger[dead ? 'error' : 'warn'](
      `job ${job.id} ${
        dead ? 'DEAD' : `retry ${attempts}/${current.maxAttempts}`
      }: ${opts.error}`,
    );
    // 35+ failed intakes in 48h ⇒ the integration is disabled (hard block). Fire-and-forget.
    void this.block.checkFailures(job.integrationId);
    return { dead, attempts, maxAttempts: current.maxAttempts };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * ADMIN — the "secret page": inspect, re-queue, delete (bulk)
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Reset rows to `pending`, due now, attempts back to 0 — from either the live
   * retry pile or the dead pile. A fixed config bug and a re-drive after a
   * deploy are the same gesture. Returns how many rows moved.
   */
  async requeue(ids: bigint[]): Promise<number> {
    if (ids.length === 0) return 0;
    const { count } = await this.db.integrationIntakeJob.updateMany({
      where: { id: { in: ids }, status: { in: ['dead', 'retrying', 'done'] } },
      data: {
        status: 'pending',
        attempts: 0,
        nextAttemptAt: new Date(),
        // lastError is KEPT on purpose: a google_sheet job that has failed
        // before re-reads its sheet row on the next run instead of reusing the
        // stale payload (see IntakeQueueConsumer.process).
      },
    });
    return count;
  }

  /** Replace a job's payload with a fresh re-read (sheet retries). */
  async updatePayload(id: bigint, rawPayload: string): Promise<void> {
    await this.db.integrationIntakeJob.update({
      where: { id },
      data: { rawPayload },
    });
  }

  async remove(ids: bigint[]): Promise<number> {
    if (ids.length === 0) return 0;
    const { count } = await this.db.integrationIntakeJob.deleteMany({
      where: { id: { in: ids } },
    });
    return count;
  }

  /* ── Admin reads ──────────────────────────────────────────────────────── */

  /**
   * One page of the queue, newest first, plus the three live tallies the tab
   * badges need. Uncached and paged in SQL — this is a staff diagnostic screen
   * hit a handful of times a day, not a hot path, so the doctrine's cache-first
   * rule (§5.1) does not apply: there is nothing to invalidate it against and
   * staleness here is a wrong badge on a page nobody keeps open.
   */
  async list(args: {
    page: number;
    perPage: number;
    status?: JobStatus;
    source?: string;
    integrationId?: string;
    userId?: string;
    search?: string;
    canViewPii?: boolean;
  }): Promise<{
    rows: JobRow[];
    pageInfo: PageInfoModel;
    pendingCount: number;
    retryingCount: number;
    deadCount: number;
  }> {
    const where: Prisma.IntegrationIntakeJobWhereInput = {};
    if (args.status) where.status = args.status;
    if (args.source) where.source = args.source as never;
    if (args.integrationId) where.integrationId = args.integrationId;
    if (args.userId && /^\d+$/.test(args.userId)) {
      where.integration = { userId: BigInt(args.userId) };
    }
    if (args.search) {
      const s = args.search.trim();
      where.OR = [
        { eventId: s },
        // `order_id` is numeric — only probe it when the term is one.
        ...(/^\d+$/.test(s) ? [{ orderId: BigInt(s) }] : []),
      ];
    }

    const total = await this.db.integrationIntakeJob.count({ where });
    const { skip, take, info } = paginate(args, total);

    const [rows, grouped] = await Promise.all([
      this.db.integrationIntakeJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        select: {
          id: true,
          integrationId: true,
          source: true,
          status: true,
          eventId: true,
          attempts: true,
          maxAttempts: true,
          nextAttemptAt: true,
          lastError: true,
          orderId: true,
          createdAt: true,
          updatedAt: true,
          integration: { select: INTEGRATION_SOURCE_SELECT },
        },
      }),
      this.db.integrationIntakeJob.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    const tally = (s: JobStatus): number =>
      grouped.find((g) => g.status === s)?._count._all ?? 0;

    // Owner names in ONE query — `userId` is a soft ref into the auth DB.
    const ownerIds = [...new Set(rows.map((r) => r.integration.userId))];
    const owners = ownerIds.length
      ? await this.auth.user.findMany({
          where: { id: { in: ownerIds } },
          select: { id: true, username: true },
        })
      : [];
    const nameById = new Map(owners.map((u) => [u.id.toString(), u.username]));
    const pii = args.canViewPii ?? false;

    return {
      rows: rows.map((r) =>
        this.toRow(
          r,
          merchantRef(
            r.integration.userId,
            nameById.get(r.integration.userId.toString()),
            pii,
          ),
        ),
      ),
      pageInfo: info,
      pendingCount: tally('pending'),
      retryingCount: tally('retrying'),
      deadCount: tally('dead'),
    };
  }

  async getOne(id: bigint): Promise<{
    job: JobRow;
    rawPayload: string;
    attemptLog: Array<{ attempt: number; at: string; error: string }>;
    headers: Array<{ name: string; value: string }>;
  } | null> {
    const r = await this.db.integrationIntakeJob.findUnique({
      where: { id },
      include: { integration: { select: INTEGRATION_SOURCE_SELECT } },
    });
    if (!r) return null;

    let rawPayload = r.rawPayload;
    try {
      rawPayload = JSON.stringify(JSON.parse(r.rawPayload), null, 2);
    } catch {
      /* leave as-is — a non-JSON body is exactly what an operator needs to see */
    }

    const log = Array.isArray(r.errorLog)
      ? (r.errorLog as unknown as Array<{
          attempt?: number;
          at?: string;
          error?: string;
        }>)
      : [];
    const headers =
      r.headersJson && typeof r.headersJson === 'object'
        ? Object.entries(r.headersJson as Record<string, unknown>).map(
            ([name, value]) => ({ name, value: String(value) }),
          )
        : [];

    return {
      job: this.toRow(r),
      rawPayload,
      attemptLog: log.map((e) => ({
        attempt: Number(e.attempt ?? 0),
        at: String(e.at ?? ''),
        error: String(e.error ?? ''),
      })),
      headers,
    };
  }

  private toRow(r: {
    id: bigint;
    integrationId: string;
    source: string;
    status: string;
    eventId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: Date;
    lastError: string | null;
    orderId: bigint | null;
    createdAt: Date;
    updatedAt: Date;
    integration?: IntegrationSource | null;
  }, userName: string | null = null): JobRow {
    return {
      id: r.id.toString(),
      integrationId: r.integrationId,
      integrationLabel: r.integration?.label ?? null,
      userId: r.integration?.userId.toString() ?? null,
      userName,
      sourceUrl: r.integration ? sourceUrlOf(r.integration) : null,
      source: r.source as IntakeJobSourceGql,
      status: r.status as IntakeJobStatusGql,
      eventId: r.eventId,
      attempts: r.attempts,
      maxAttempts: r.maxAttempts,
      nextAttemptAt: r.nextAttemptAt.toISOString(),
      lastError: r.lastError,
      orderId: r.orderId?.toString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}

type JobStatus = 'pending' | 'retrying' | 'dead' | 'done' | 'ignored';

/** Just enough of the connection to name its owner and link its origin. */
const INTEGRATION_SOURCE_SELECT = {
  label: true,
  userId: true,
  shopify: { select: { storefrontUrl: true, shopDomain: true } },
  easyOrder: { select: { storefrontUrl: true, shopDomain: true } },
  salla: { select: { storefrontUrl: true } },
  lightfunnels: { select: { storefrontUrl: true } },
  custom: { select: { platformUrl: true } },
  googleSheet: { select: { spreadsheetId: true } },
} satisfies Prisma.IntegrationSelect;

type IntegrationSource = Prisma.IntegrationGetPayload<{
  select: typeof INTEGRATION_SOURCE_SELECT;
}>;

function sourceUrlOf(i: IntegrationSource): string | null {
  if (i.googleSheet?.spreadsheetId) {
    return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(i.googleSheet.spreadsheetId)}`;
  }
  const raw =
    i.shopify?.storefrontUrl ??
    i.easyOrder?.storefrontUrl ??
    i.salla?.storefrontUrl ??
    i.lightfunnels?.storefrontUrl ??
    i.custom?.platformUrl ??
    i.shopify?.shopDomain ??
    i.easyOrder?.shopDomain ??
    null;
  const v = raw?.trim();
  if (!v) return null;
  // Only ever hand the browser an http(s) link — never `javascript:` & co.
  const url = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export interface JobRow {
  id: string;
  integrationId: string;
  integrationLabel: string | null;
  userId: string | null;
  userName: string | null;
  sourceUrl: string | null;
  source: IntakeJobSourceGql;
  status: IntakeJobStatusGql;
  eventId: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
}
