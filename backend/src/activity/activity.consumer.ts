import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, logLevel, type Consumer } from 'kafkajs';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ACTIVITY_TOPIC, DirectActivitySink, ensureActivityTopic } from './activity.sinks';
import type { ActivityEvent } from './activity.types';

/**
 * The Kafka consumer half: drains `activity.v1` into `activity_log`.
 *
 * Without this, enabling Kafka would publish events that never reach MySQL —
 * the producer would look healthy and the audit trail would be empty. The two
 * halves are meaningless apart.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY `eachBatch` AND NOT `eachMessage`
 * ─────────────────────────────────────────────────────────────────────────────
 * `eachMessage` is the obvious API and it is one INSERT and one offset commit
 * per event. At the volume this exists for, that is the whole problem restated
 * — it moves the per-row write from the API process to the consumer process
 * without ever removing it. `eachBatch` hands over everything the broker
 * fetched at once, so a burst of 500 becomes ONE multi-row INSERT and ONE
 * commit, and the consumer drains faster the busier it gets.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DELIVERY SEMANTICS: at-least-once, deduplicated in Redis
 * ─────────────────────────────────────────────────────────────────────────────
 * Kafka gives at-least-once: a crash between the INSERT and the offset commit
 * replays that batch. The natural defence is a UNIQUE index on `event_id`, but
 * `activity_log` is partitioned and MySQL requires every unique key to contain
 * the partition column — so a unique index on `event_id` alone is not available
 * (see the migration).
 *
 * Redis SET NX is the better answer regardless: it rejects the duplicate BEFORE
 * the write instead of making MySQL absorb and reject it, which matters when the
 * duplicate is an entire replayed batch. 24h TTL comfortably exceeds any
 * realistic replay window, and the key is dropped afterwards rather than growing
 * forever.
 *
 * If Redis is unavailable the batch is written WITHOUT dedupe. That is the right
 * trade for an audit trail: a duplicated row is visible and harmless, a dropped
 * row is invisible and permanent.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * DEPLOYMENT
 * ─────────────────────────────────────────────────────────────────────────────
 * Enabled by ACTIVITY_CONSUMER=1. On a small VPS, run it inside the API process
 * — one JVM-less Node process is cheaper than a second container. When the box
 * grows, set the flag on a dedicated worker instead and clear it on the API;
 * nothing else changes, because the consumer group handles the handover.
 */
@Injectable()
export class ActivityConsumerService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(ActivityConsumerService.name);
  private static readonly GROUP = 'clickshare-activity-writer';
  private static readonly DEDUPE_TTL_SEC = 86_400;

  private consumer: Consumer | null = null;
  private sink: DirectActivitySink;
  private written = 0;
  private duplicates = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly cache: CacheService,
  ) {
    this.sink = new DirectActivitySink(this.prisma, this.cache);
  }

  async onModuleInit(): Promise<void> {
    const brokers = this.config.get<string>('kafkaBrokers') ?? '';
    const enabled = (process.env.ACTIVITY_CONSUMER ?? '') === '1';
    if (!brokers || !enabled) return;

    try {
      const kafka = new Kafka({
        clientId: 'clickshare-activity-consumer',
        brokers: brokers.split(',').map((b) => b.trim()).filter(Boolean),
        logLevel: logLevel.ERROR,
      });
      // Before subscribing. The producer creates this topic too, but the two
      // start in the same tick and neither may depend on the other's ordering.
      await ensureActivityTopic(kafka);

      this.consumer = kafka.consumer({
        groupId: ActivityConsumerService.GROUP,
        // A slow MySQL must not look like a dead consumer and trigger a
        // rebalance storm — which would replay batches and make the problem
        // worse at exactly the moment the system is already struggling.
        sessionTimeout: 30_000,
        heartbeatInterval: 3_000,
      });
      await this.consumer.connect();
      await this.consumer.subscribe({
        topic: ACTIVITY_TOPIC,
        // Start at the beginning on a fresh group so events produced before the
        // consumer first ran are not silently skipped.
        fromBeginning: true,
      });

      await this.consumer.run({
        eachBatchAutoResolve: false,
        eachBatch: async ({
          batch,
          resolveOffset,
          heartbeat,
          isRunning,
          isStale,
        }) => {
          if (!isRunning() || isStale()) return;

          const events: ActivityEvent[] = [];
          for (const m of batch.messages) {
            if (!m.value) continue;
            try {
              const e = JSON.parse(m.value.toString()) as ActivityEvent;
              // JSON has no Date type; the sink binds this straight into a
              // DATETIME(3) column, so it must be revived.
              e.occurredAt = new Date(e.occurredAt);
              events.push(e);
            } catch (err) {
              // A poison message must never block the partition forever. Log it
              // and move the offset past it — an unparseable audit line is not
              // worth halting the entire trail.
              ActivityConsumerService.logger.error(
                `skipping unparseable activity message at offset ${m.offset}: ${(err as Error).message}`,
              );
            }
          }

          const fresh = await this.dedupe(events);
          if (fresh.length > 0) {
            await this.sink.deliver(fresh);
            this.written += fresh.length;
          }

          // Resolve only after the write succeeded. A throw above leaves the
          // offsets unresolved, so the batch is redelivered — which is exactly
          // what at-least-once should do, and why dedupe exists.
          for (const m of batch.messages) resolveOffset(m.offset);
          await heartbeat();
        },
      });

      ActivityConsumerService.logger.log(
        `consuming ${ACTIVITY_TOPIC} → activity_log (group ${ActivityConsumerService.GROUP})`,
      );
    } catch (e) {
      // Same rule as the producer: never take the API down over the audit trail.
      ActivityConsumerService.logger.error(
        `activity consumer failed to start: ${(e as Error).message}`,
      );
    }
  }

  /** Drop events already written by a previous delivery of the same batch. */
  private async dedupe(events: ActivityEvent[]): Promise<ActivityEvent[]> {
    const out: ActivityEvent[] = [];
    for (const e of events) {
      try {
        const key = `activity:seen:${e.eventId}`;
        const claimed = await this.cache.setNx(
          key,
          '1',
          ActivityConsumerService.DEDUPE_TTL_SEC,
        );
        if (claimed) out.push(e);
        else this.duplicates++;
      } catch {
        // Redis down — write it. A duplicate row is visible and harmless; a
        // dropped audit row is invisible and permanent.
        out.push(e);
      }
    }
    return out;
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer?.disconnect();
  }

  stats(): { written: number; duplicates: number; running: boolean } {
    return {
      written: this.written,
      duplicates: this.duplicates,
      running: this.consumer !== null,
    };
  }
}
