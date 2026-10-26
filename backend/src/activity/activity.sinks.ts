import { Logger } from '@nestjs/common';
import { CompressionTypes, Kafka, logLevel, type Producer } from 'kafkajs';
import type { PrismaService } from '../prisma/prisma.service';
import type { CacheService } from '../cache/cache.service';
import {
  CACHED_FEED_ENTITY_TYPES,
  entityFeedKey,
  type ActivityEvent,
  type ActivitySink,
} from './activity.types';

/**
 * DIRECT sink — batched INSERT straight into `activity_log`.
 *
 * Active whenever KAFKA_BROKERS is unset, which is every developer machine and
 * any deployment that has not provisioned a broker yet. It is not a stub: this
 * is a correct, production-usable path for moderate volume. Kafka's advantage
 * is not that it writes better rows, it is that it moves burst absorption out
 * of the API process — see KafkaActivitySink.
 *
 * ONE multi-row INSERT per batch, never a loop of inserts. That single choice
 * is the difference between 500 statements and 1 when 500 admins act in the
 * same second, and it is why the buffer batches at all.
 */
export class DirectActivitySink implements ActivitySink {
  readonly name = 'direct';
  private static readonly logger = new Logger('DirectActivitySink');

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache?: CacheService,
  ) {}

  healthy(): boolean {
    return true;
  }

  async deliver(batch: ActivityEvent[]): Promise<void> {
    if (batch.length === 0) return;

    // Placeholders are generated, values are bound. The row count varies per
    // batch, so the statement text does too — but no VALUE is ever interpolated.
    const rows = batch
      .map(() => '(?,?,?,?,?,?,?,?,?,?,?,?)')
      .join(',');
    const params: unknown[] = [];
    for (const e of batch) {
      params.push(
        e.eventId,
        e.occurredAt,
        e.actorId,
        e.actorLabel,
        e.action,
        e.entityType,
        e.entityId,
        e.entityLabel,
        e.summary,
        e.diffJson,
        e.ip,
        e.requestId,
      );
    }

    await this.prisma.$executeRawUnsafe(
      `INSERT INTO activity_log
         (event_id, occurred_at, actor_id, actor_label, action,
          entity_type, entity_id, entity_label, summary, diff_json, ip, request_id)
       VALUES ${rows}`,
      ...params,
    );

    // The rows are in MySQL now — drop the cached timelines they extend. One
    // variadic DEL for the whole batch, and only for entity types that have a
    // cached feed. Best-effort: the feed's TTL bounds a missed drop.
    if (this.cache) {
      const keys = new Set<string>();
      for (const e of batch) {
        if (e.entityId != null && CACHED_FEED_ENTITY_TYPES.has(e.entityType)) {
          keys.add(entityFeedKey(e.entityType, e.entityId));
        }
      }
      if (keys.size > 0) await this.cache.del(...keys).catch(() => undefined);
    }

    DirectActivitySink.logger.debug?.(`wrote ${batch.length} activity row(s)`);
  }
}

/**
 * KAFKA sink — publish and return; a consumer performs the MySQL write.
 *
 * WHY IT EXISTS given the direct sink already works:
 *   At ~402k dashboard users the write burst is the problem, not the write. A
 *   direct sink absorbs a spike in the API process's RAM and in MySQL's write
 *   path — the two resources a small VPS has least of. Kafka moves that
 *   absorption to the broker's log, so the API stays flat under load and the
 *   consumer drains at whatever rate MySQL can sustain. Back-pressure becomes
 *   consumer lag, which is a metric, instead of memory growth, which is an
 *   outage.
 *
 * PARTITION KEY = `entityType:entityId`, deliberately not the actor.
 *   Kafka orders within a partition only. Keying by entity guarantees one
 *   product's `moderator → callcenter → admin` sequence lands in order, which is
 *   exactly what the approval timeline renders. Keying by actor would scatter a
 *   single product's history across partitions and let it display out of order.
 *
 * acks=1, not all: an audit line is not money. Waiting for full ISR replication
 * would put broker replication latency into the user's request path to defend
 * against a failure that costs one log row.
 *
 * The topic (`activity.v1`) is created on connect if absent, so a fresh broker
 * needs no manual setup step that someone can forget during a deploy.
 */
export const ACTIVITY_TOPIC = 'activity.v1';

/**
 * Create `activity.v1` if it is missing. Safe to call concurrently.
 *
 * Both the producer and the consumer call this, and neither may assume the
 * other ran first — Nest starts them in the same tick, so on a fresh broker the
 * consumer would otherwise subscribe to a topic that does not exist yet and die
 * with "This server does not host this topic-partition". Making topic creation
 * a precondition of BOTH removes the ordering dependency instead of papering
 * over it with a startup delay.
 *
 * `TOPIC_ALREADY_EXISTS` is success, not failure: it is the expected outcome
 * when both callers race, which is the normal case.
 */
export async function ensureActivityTopic(kafka: Kafka): Promise<void> {
  const admin = kafka.admin();
  await admin.connect();
  try {
    const topics = await admin.listTopics();
    if (!topics.includes(ACTIVITY_TOPIC)) {
      await admin.createTopics({
        topics: [
          {
            // 3 partitions: room to run three consumers in parallel later
            // without a repartition, cheap enough for a small broker now.
            // Per-entity ordering holds at any partition count because the
            // message KEY decides the partition.
            topic: ACTIVITY_TOPIC,
            numPartitions: 3,
            replicationFactor: 1,
          },
        ],
        waitForLeaders: true,
      });
    }
  } catch (e) {
    const msg = (e as Error).message ?? '';
    if (!/already exists/i.test(msg)) throw e;
  } finally {
    await admin.disconnect();
  }
}

export class KafkaActivitySink implements ActivitySink {
  readonly name = 'kafka';
  private static readonly logger = new Logger('KafkaActivitySink');
  private connected = false;
  private producer: Producer | null = null;
  private kafka: Kafka | null = null;

  constructor(private readonly brokers: string) {}

  /**
   * Ordering key. `entityType:entityId` — see the class comment for why this is
   * the entity and not the actor.
   */
  static partitionKey(e: ActivityEvent): string {
    return `${e.entityType}:${e.entityId ?? '-'}`;
  }

  healthy(): boolean {
    return this.connected;
  }

  async connect(): Promise<void> {
    if (!this.brokers) return;
    try {
      this.kafka = new Kafka({
        clientId: 'clickshare-activity',
        brokers: this.brokers.split(',').map((b) => b.trim()).filter(Boolean),
        // Short, bounded retry. This client sits behind a bounded buffer that
        // falls back to direct MySQL writes, so a long retry storm here would
        // delay that fallback rather than protect anything.
        retry: { retries: 3, initialRetryTime: 200, maxRetryTime: 2_000 },
        connectionTimeout: 3_000,
        requestTimeout: 10_000,
        logLevel: logLevel.ERROR,
      });

      await ensureActivityTopic(this.kafka);

      this.producer = this.kafka.producer({
        allowAutoTopicCreation: false,
        // Batch on the client too: linger lets several buffer flushes coalesce
        // into one broker request under load.
        idempotent: false,
      });
      await this.producer.connect();

      // A broker that goes away must flip this sink unhealthy so the buffer
      // routes to `direct` on the very next flush — not on the next failed
      // send. Recovery is automatic: reconnecting flips it back.
      this.producer.on('producer.disconnect', () => {
        this.connected = false;
        KafkaActivitySink.logger.error(
          'Kafka producer disconnected — activity falling back to direct writes',
        );
      });
      this.producer.on('producer.connect', () => {
        this.connected = true;
        KafkaActivitySink.logger.log('Kafka producer connected');
      });

      this.connected = true;
      KafkaActivitySink.logger.log(
        `activity producing to ${ACTIVITY_TOPIC} on ${this.brokers}`,
      );
    } catch (e) {
      // Never throw out of connect: a broker that is down at boot must degrade
      // to direct writes, not stop the API from starting.
      this.connected = false;
      KafkaActivitySink.logger.error(
        `Kafka unavailable (${(e as Error).message}) — using direct sink`,
      );
    }
  }

  async deliver(batch: ActivityEvent[]): Promise<void> {
    if (!this.producer || !this.connected) {
      throw new Error('Kafka sink is not connected — caller must fall back.');
    }
    await this.producer.send({
      topic: ACTIVITY_TOPIC,
      // acks=1: the leader has it. An audit line is not money — waiting for
      // full ISR replication would add broker replication latency to protect
      // against a failure that costs one log row. (On a single-node broker
      // acks=all is identical anyway; this states the intent for when it grows.)
      acks: 1,
      compression: CompressionTypes.GZIP,
      messages: batch.map((e) => ({
        key: KafkaActivitySink.partitionKey(e),
        value: JSON.stringify(e),
        timestamp: String(e.occurredAt.getTime()),
      })),
    });
  }

  async close(): Promise<void> {
    this.connected = false;
    await this.producer?.disconnect();
  }
}
