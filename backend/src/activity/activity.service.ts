import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { appLog } from '../logging/app-log';
import { DirectActivitySink, KafkaActivitySink } from './activity.sinks';
import {
  truncateDiff,
  type ActivityEvent,
  type ActivityInput,
  type ActivitySink,
} from './activity.types';

/**
 * Dashboard activity tracking — the producer side.
 *
 * ONE table for every section (`activity_log`), ONE emit call, ONE vocabulary.
 * See activity.types.ts for the event shape and the migration for why the table
 * is partitioned.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE GOVERNING RULE
 * ─────────────────────────────────────────────────────────────────────────────
 * At ~402k dashboard users on a small VPS, the audit trail is a system that can
 * take production down. Two rules follow, and every line below serves them:
 *
 *   A. A user's request NEVER waits on the audit write.
 *      `record()` returns void, not a Promise. It appends to an in-memory array
 *      and returns — no I/O, no await, nothing for a caller to accidentally
 *      block on. If it returned a Promise, someone would await it inside a
 *      transaction within a month, and audit latency would become checkout
 *      latency.
 *
 *   B. The audit NEVER takes the dashboard down.
 *      The buffer is BOUNDED. When the sink is slow or dead, events are dropped
 *      after spilling to the on-disk JSONL log — loudly, with a counter. The
 *      tempting alternative, an unbounded queue, converts a broker outage into
 *      an OOM kill of the API. A degraded audit is survivable; an API killed by
 *      its own logging is not.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY BATCH AT ALL
 * ─────────────────────────────────────────────────────────────────────────────
 * 500 admins acting in the same second is 500 rows. Written one at a time that
 * is 500 round trips and 500 fsyncs; written as one multi-row INSERT it is one.
 * The buffer exists to turn concurrency into batch size, which is the only
 * property that makes this affordable on a small VPS.
 */
@Injectable()
export class ActivityService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(ActivityService.name);

  /**
   * Hard ceiling on buffered events ≈ a few MB at the truncated row size. This
   * is the number that makes rule B true: memory use has a maximum that does
   * not depend on how long the sink stays down.
   */
  private static readonly MAX_BUFFER = 10_000;
  /** Flush when the batch reaches this size — the throughput trigger. */
  private static readonly BATCH_SIZE = 500;
  /** …or this often, so a quiet system still persists promptly. */
  private static readonly FLUSH_MS = 1_000;

  private buffer: ActivityEvent[] = [];
  private timer: NodeJS.Timeout | null = null;
  private flushing = false;
  private dropped = 0;
  private lastDropWarn = 0;

  private sinks: ActivitySink[] = [];
  /**
   * Kept separately from `sinks` for `recordCritical` — see there for why a
   * security-relevant change cannot go through the batched/Kafka path at all.
   */
  private direct!: DirectActivitySink;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly cache: CacheService,
  ) {}

  async onModuleInit(): Promise<void> {
    const direct = new DirectActivitySink(this.prisma, this.cache);
    this.direct = direct;
    const brokers = this.config.get<string>('kafkaBrokers') ?? '';

    if (brokers) {
      const kafka = new KafkaActivitySink(brokers);
      // Awaited: the topic must exist and the producer must be connected before
      // the first flush, or the opening seconds of every boot silently take the
      // fallback path.
      await kafka.connect();
      // Order is preference order. `deliver` walks it and uses the first
      // healthy sink, so a broker outage degrades to direct writes instead of
      // losing events — and recovers by itself when the broker returns.
      this.sinks = [kafka, direct];
    } else {
      this.sinks = [direct];
    }

    this.timer = setInterval(() => void this.flush(), ActivityService.FLUSH_MS);
    // Do not hold the event loop open on shutdown for a logging timer.
    this.timer.unref();

    ActivityService.logger.log(
      `activity sinks: ${this.sinks.map((s) => s.name).join(' → ')}`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    // Last flush on shutdown: a clean restart must not silently lose the
    // actions of the seconds before it.
    await this.flush();
    for (const s of this.sinks) await s.close?.();
  }

  // ── Emit ───────────────────────────────────────────────────────────────────

  /**
   * Record one action. Returns void — see rule A.
   *
   * Never throws. A failure here must not fail the business operation that was
   * being audited: an admin's country edit succeeding or failing cannot depend
   * on whether we managed to write a log line about it.
   */
  record(input: ActivityInput, ctx?: { ip?: string; requestId?: string }): void {
    try {
      const event: ActivityEvent = {
        eventId: randomUUID(),
        occurredAt: new Date(),
        actorId: input.actorId ?? null,
        actorLabel: input.actorLabel ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId == null ? null : String(input.entityId),
        entityLabel: input.entityLabel ?? null,
        summary: input.summary ?? null,
        diffJson: truncateDiff(input.diff),
        ip: ctx?.ip ?? null,
        requestId: ctx?.requestId ?? null,
      };

      if (this.buffer.length >= ActivityService.MAX_BUFFER) {
        this.drop(event);
        return;
      }
      this.buffer.push(event);

      // Size trigger. Fire-and-forget: the caller is already gone.
      if (this.buffer.length >= ActivityService.BATCH_SIZE) void this.flush();
    } catch (e) {
      ActivityService.logger.error(
        `activity record failed (swallowed): ${(e as Error).message}`,
      );
    }
  }

  /**
   * Buffer is full — the sink cannot keep up.
   *
   * Spill to the existing on-disk JSONL pipeline rather than vanishing: an
   * event that could not be batched is still recoverable from disk, and disk is
   * the one resource that degrades gracefully. The warning is rate-limited to
   * once every 10s because the condition that triggers it fires thousands of
   * times a second, and a log storm during an incident is its own outage.
   */
  private drop(event: ActivityEvent): void {
    this.dropped++;
    try {
      appLog.write({
        t: new Date().toISOString(),
        level: 'error',
        section: 'activity',
        origin: 'server',
        code: 'ACTIVITY_SPILLED',
        // The whole event goes in the message payload so a spilled row is
        // RECOVERABLE from disk, not merely counted.
        message: `activity event spilled: ${JSON.stringify(event)}`,
        traceId: event.requestId ?? undefined,
      });
    } catch {
      // Disk spill failed too. Nothing left to do but count it; throwing here
      // would violate rule B on the way to reporting a violation of rule B.
    }
    const now = Date.now();
    if (now - this.lastDropWarn > 10_000) {
      this.lastDropWarn = now;
      ActivityService.logger.error(
        `activity buffer saturated — ${this.dropped} event(s) spilled. ` +
          'The sink is not keeping up; check broker/database health.',
      );
    }
  }

  // ── Flush ──────────────────────────────────────────────────────────────────

  /**
   * Drain the buffer into the first healthy sink.
   *
   * `flushing` is a plain boolean rather than a lock because Node is
   * single-threaded: only one flush can be between awaits at a time, and the
   * guard prevents the interval timer from starting a second drain while the
   * first is still in flight. Two concurrent drains would double-insert the
   * same events.
   */
  private async flush(): Promise<void> {
    if (this.flushing || this.buffer.length === 0) return;
    this.flushing = true;

    // Swap the buffer out before any await. Events recorded DURING the flush
    // land in the fresh array and are picked up next round — they are never
    // lost to the swap and never included twice in this one.
    const batch = this.buffer;
    this.buffer = [];

    try {
      for (const sink of this.sinks) {
        if (!sink.healthy()) continue;
        try {
          await sink.deliver(batch);
          return;
        } catch (e) {
          ActivityService.logger.error(
            `activity sink "${sink.name}" failed, trying next: ${(e as Error).message}`,
          );
        }
      }
      // Every sink refused. Spill rather than discard.
      ActivityService.logger.error(
        `no activity sink accepted ${batch.length} event(s) — spilling to disk`,
      );
      for (const e of batch) this.drop(e);
    } finally {
      this.flushing = false;
    }
  }

  /** Test/CLI hook: force a synchronous drain. Never call on a request path. */
  async flushNow(): Promise<void> {
    await this.flush();
  }

  /**
   * For the handful of actions where losing the audit row is itself the
   * incident — role and permission grants. `record()` is fire-and-forget by
   * design (rule A above) and, under load, `deliver()`'s preferred sink is
   * Kafka: a message can leave the API successfully and still never reach
   * `activity_log`, because a separate consumer drains it into MySQL on its
   * own schedule and that pipeline is deliberately allowed to fall behind or
   * drop under saturation (see activity.consumer.ts) — an acceptable trade for
   * "who edited this banner", not for "who can now see every user's data".
   *
   * This writes straight to MySQL, awaited, bypassing the buffer and Kafka
   * both. It is slower and it is called on maybe a few requests a day
   * platform-wide (role edits are not a hot path — doctrine §5, cold paths
   * may be slow), so paying one extra round trip here to make the write
   * durable before the mutation returns is the correct trade, not a
   * performance regression.
   */
  async recordCritical(
    input: ActivityInput,
    ctx?: { ip?: string; requestId?: string },
  ): Promise<void> {
    const event: ActivityEvent = {
      eventId: randomUUID(),
      occurredAt: new Date(),
      actorId: input.actorId ?? null,
      actorLabel: input.actorLabel ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId == null ? null : String(input.entityId),
      entityLabel: input.entityLabel ?? null,
      summary: input.summary ?? null,
      diffJson: truncateDiff(input.diff),
      ip: ctx?.ip ?? null,
      requestId: ctx?.requestId ?? null,
    };
    try {
      await this.direct.deliver([event]);
    } catch (e) {
      // Even the direct write failed (MySQL down). Spill to disk like a
      // dropped batched event would — recoverable, at least, rather than
      // silently gone — and surface it loudly: this is the audit trail for
      // "who can see what," so a failure here should page somebody.
      this.drop(event);
      ActivityService.logger.error(
        `CRITICAL activity write failed for action "${input.action}" — spilled to disk: ${(e as Error).message}`,
      );
    }
  }

  /** Producer health for the admin diagnostics page. */
  stats(): { buffered: number; dropped: number; sinks: string[] } {
    return {
      buffered: this.buffer.length,
      dropped: this.dropped,
      sinks: this.sinks.map((s) => `${s.name}${s.healthy() ? '' : ' (down)'}`),
    };
  }
}
