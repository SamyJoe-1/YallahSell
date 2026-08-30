import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  CompressionTypes,
  Kafka,
  logLevel,
  type Consumer,
  type Producer,
} from 'kafkajs';
import {
  AUDIENCE,
  NOTIFICATIONS_TOPIC,
  type NotificationType,
  type StagedNotification,
} from './notifications.types';

/**
 * One live browser connection.
 *
 * The audience set is resolved ONCE, when the stream opens, and then lives on
 * this object. Delivery is therefore a pure in-memory set lookup — no Redis
 * call, no query — which is what makes a broadcast to a few thousand connected
 * dashboards cheap enough to do on every event. See MAX_STREAM_MS for how
 * staleness is bounded.
 */
export interface Subscriber {
  readonly id: string;
  readonly userId: bigint;
  readonly audienceKeys: ReadonlySet<string>;
  readonly muted: ReadonlySet<string>;
  readonly send: (event: string, payload: unknown) => void;
  readonly close: () => void;
  readonly openedAt: number;
}

/**
 * Delivery for notifications: Kafka between API instances, SSE to browsers.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY KAFKA IS HERE AND NOT IN THE DURABILITY PATH
 * ─────────────────────────────────────────────────────────────────────────────
 * The row is already committed in MySQL by the time anything here runs (see
 * NotificationsService.stage). So the broker is not protecting data — it is
 * solving a routing problem that has no other solution:
 *
 *   An order is confirmed by a request served by instance B. The merchant who
 *   should see it has their dashboard open against instance A. Nothing in
 *   instance B's memory can reach that browser.
 *
 * Kafka is the cross-instance hop. Losing a message costs the live toast and
 * nothing else — the notification is durable, so it appears on the next feed
 * read regardless. That is the correct failure mode for a broker to have, and
 * it is why this pipeline is separate from `activity.v1` (which is allowed to
 * DROP events under saturation, and must be).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY INSTANCE IS ITS OWN CONSUMER GROUP — THIS IS DELIBERATE
 * ─────────────────────────────────────────────────────────────────────────────
 * The default Kafka pattern is one group across all instances, which LOAD
 * BALANCES: each message goes to exactly one member. That is precisely wrong
 * here. This is a BROADCAST — every instance must see every event, because any
 * instance may be holding the connection of a user who should receive it. A
 * shared group would deliver each notification to one instance and silently
 * drop it for every user connected to the others.
 *
 * So the group id carries a per-process uuid, and the consumer starts at the
 * END of the log (`fromBeginning: false`): a restarting instance must not
 * replay yesterday's notifications into every open panel. The cost is that dead
 * groups accumulate in the broker until its retention expires them — cheap, and
 * the alternative silently loses messages, which is not.
 */
@Injectable()
export class NotificationsBus implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(NotificationsBus.name);

  /**
   * Force a reconnect after 30 minutes.
   *
   * A subscriber's audience set is captured at connect time, so a permission
   * revoked mid-session would otherwise keep pushing events to somebody who has
   * just lost the right to see them, for as long as they leave the tab open —
   * which for a dashboard is days. This caps that window at 30 minutes. It is
   * NOT the security boundary: the FEED query re-resolves permissions on every
   * read, so a revoked user cannot fetch or open anything. This bounds the live
   * push only, and the browser's EventSource reconnects on its own.
   */
  private static readonly MAX_STREAM_MS = 30 * 60_000;
  /** Comment/heartbeat interval — keeps proxies from reaping an idle stream. */
  private static readonly HEARTBEAT_MS = 25_000;
  /**
   * Per-user connection ceiling. A dashboard open in eight tabs is eight
   * streams; without a cap, one user leaving tabs open for a week is a slow
   * file-descriptor leak that looks like a memory problem somewhere else.
   */
  private static readonly MAX_STREAMS_PER_USER = 5;

  /** userId → live streams. The only thing broadcast walks. */
  private readonly subscribers = new Map<string, Set<Subscriber>>();
  private heartbeat: NodeJS.Timeout | null = null;

  private kafka: Kafka | null = null;
  private producer: Producer | null = null;
  private consumer: Consumer | null = null;
  private connected = false;
  /**
   * Events this instance published. An instance receives its own messages back
   * from its own consumer group, so without this the originating instance would
   * paint every notification twice for users connected to it.
   */
  private readonly selfPublished = new Set<string>();

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    this.heartbeat = setInterval(
      () => this.tick(),
      NotificationsBus.HEARTBEAT_MS,
    );
    this.heartbeat.unref();

    const brokers = this.config.get<string>('kafkaBrokers') ?? '';
    if (!brokers) {
      // Single instance, no broker: local delivery alone is CORRECT, not a
      // stub. Every connection is on this process, so there is nothing to
      // route. This is the normal developer path and a valid small deployment.
      NotificationsBus.logger.log(
        'no KAFKA_BROKERS — notifications deliver in-process only (single instance)',
      );
      return;
    }
    await this.connectKafka(brokers);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const set of this.subscribers.values()) {
      for (const s of set) s.close();
    }
    this.subscribers.clear();
    await this.consumer?.disconnect().catch(() => undefined);
    await this.producer?.disconnect().catch(() => undefined);
  }

  // ── Kafka ──────────────────────────────────────────────────────────────────

  private async connectKafka(brokers: string): Promise<void> {
    try {
      this.kafka = new Kafka({
        clientId: 'clickshare-notifications',
        brokers: brokers
          .split(',')
          .map((b) => b.trim())
          .filter(Boolean),
        retry: { retries: 3, initialRetryTime: 200, maxRetryTime: 2_000 },
        connectionTimeout: 3_000,
        requestTimeout: 10_000,
        logLevel: logLevel.ERROR,
      });

      await this.ensureTopic();

      this.producer = this.kafka.producer({ allowAutoTopicCreation: false });
      await this.producer.connect();

      // The per-process group id — see the class docblock.
      this.consumer = this.kafka.consumer({
        groupId: `clickshare-notif-${randomUUID()}`,
        allowAutoTopicCreation: false,
      });
      await this.consumer.connect();
      await this.consumer.subscribe({
        topic: NOTIFICATIONS_TOPIC,
        fromBeginning: false,
      });
      await this.consumer.run({
        // Not `async`: nothing in here awaits. Delivery to local subscribers is
        // a synchronous in-memory fan-out, and marking this async purely to
        // satisfy the signature would hand kafkajs a promise that resolves a
        // tick later for no reason.
        eachMessage: ({ message }) => {
          if (!message.value) return Promise.resolve();
          try {
            const staged = JSON.parse(
              message.value.toString(),
            ) as StagedNotification;
            if (this.selfPublished.delete(staged.eventId)) {
              return Promise.resolve();
            }
            this.deliverLocal(staged);
          } catch (e) {
            NotificationsBus.logger.error(
              `undeliverable notification message: ${(e as Error).message}`,
            );
          }
          return Promise.resolve();
        },
      });

      this.producer.on('producer.disconnect', () => {
        this.connected = false;
        NotificationsBus.logger.error(
          'Kafka producer disconnected — live notifications are local-only until it returns',
        );
      });
      this.producer.on('producer.connect', () => {
        this.connected = true;
      });

      this.connected = true;
      NotificationsBus.logger.log(
        `notifications broadcasting on ${NOTIFICATIONS_TOPIC} via ${brokers}`,
      );
    } catch (e) {
      // Never throw out of init. A broker that is down at boot must leave the
      // API serving notifications from MySQL, not stop it from starting.
      this.connected = false;
      NotificationsBus.logger.error(
        `Kafka unavailable (${(e as Error).message}) — live notifications are local-only`,
      );
    }
  }

  private async ensureTopic(): Promise<void> {
    if (!this.kafka) return;
    const admin = this.kafka.admin();
    await admin.connect();
    try {
      const topics = await admin.listTopics();
      if (!topics.includes(NOTIFICATIONS_TOPIC)) {
        await admin.createTopics({
          topics: [
            {
              topic: NOTIFICATIONS_TOPIC,
              numPartitions: 3,
              replicationFactor: 1,
              configEntries: [
                // A notification nobody was connected for is worthless an hour
                // later — the durable copy is in MySQL and the feed will show
                // it. Short retention keeps the log small and makes a restarting
                // instance's catch-up bounded.
                { name: 'retention.ms', value: String(6 * 3600 * 1000) },
              ],
            },
          ],
          waitForLeaders: true,
        });
      }
    } catch (e) {
      if (!/already exists/i.test((e as Error).message ?? '')) throw e;
    } finally {
      await admin.disconnect();
    }
  }

  /**
   * Announce one event. Never throws — see NotificationsService.publish.
   *
   * Local delivery happens FIRST and unconditionally. The users connected to
   * this instance are the ones most likely to care (they are often the actor's
   * colleagues on the same box), and making their toast wait on a broker
   * round-trip trades the common case for the uncommon one.
   */
  broadcast(staged: StagedNotification): void {
    this.deliverLocal(staged);

    if (!this.producer || !this.connected) return;
    this.selfPublished.add(staged.eventId);
    // Bound the dedupe set: if the consumer is lagging or dead, these entries
    // are never claimed, and an unbounded Set here is a memory leak that only
    // shows up in production.
    if (this.selfPublished.size > 10_000) {
      const it = this.selfPublished.values();
      for (let i = 0; i < 5_000; i++) {
        const n = it.next();
        if (n.done) break;
        this.selfPublished.delete(n.value);
      }
    }

    void this.producer
      .send({
        topic: NOTIFICATIONS_TOPIC,
        // acks=1. A live toast is not money; waiting for full ISR replication
        // would add broker latency to protect against losing a courtesy.
        acks: 1,
        compression: CompressionTypes.GZIP,
        messages: [
          {
            // Partition by the event's entity so a single order's events arrive
            // in order at every instance — "confirmed" must not land after
            // "delivered" in somebody's panel.
            key: `${staged.entityType}:${staged.entityId ?? '-'}`,
            value: JSON.stringify(staged),
          },
        ],
      })
      .catch((e: Error) => {
        this.selfPublished.delete(staged.eventId);
        NotificationsBus.logger.error(
          `notification publish failed (row is durable, live push lost): ${e.message}`,
        );
      });
  }

  // ── SSE ────────────────────────────────────────────────────────────────────

  /**
   * Deliver to the streams on THIS instance that should receive it.
   *
   * The audience test is the same one the feed query runs, evaluated against
   * the set captured when the stream opened:
   *   permission arm — the subscriber holds the key, and the event is either
   *                    unscoped or scoped to them
   *   addressed arm  — the subscriber is named on the event
   */
  private deliverLocal(staged: StagedNotification): void {
    if (this.subscribers.size === 0) return;

    const targeted = new Set(staged.targets);
    for (const [userId, set] of this.subscribers) {
      for (const sub of set) {
        if (sub.muted.has(staged.type)) continue;

        const addressed = targeted.has(userId);
        const byPermission =
          staged.audienceKey !== null &&
          sub.audienceKeys.has(staged.audienceKey) &&
          (staged.audienceOwnerId === null ||
            staged.audienceOwnerId === userId);

        if (!addressed && !byPermission) continue;
        try {
          sub.send('notification', staged);
        } catch {
          // A dead socket must not stop the fan-out to everyone else. The
          // heartbeat will reap it on the next tick.
          this.drop(sub);
        }
      }
    }
  }

  /** Register a live stream. Returns the unsubscribe. */
  subscribe(sub: Subscriber): () => void {
    const key = sub.userId.toString();
    let set = this.subscribers.get(key);
    if (!set) {
      set = new Set();
      this.subscribers.set(key, set);
    }
    // Evict the OLDEST when a user is at the cap, not the newest: the stream
    // they just opened is the tab they are looking at.
    if (set.size >= NotificationsBus.MAX_STREAMS_PER_USER) {
      const oldest = [...set].sort((a, b) => a.openedAt - b.openedAt)[0];
      if (oldest) {
        oldest.close();
        set.delete(oldest);
      }
    }
    set.add(sub);
    return () => this.drop(sub);
  }

  private drop(sub: Subscriber): void {
    const key = sub.userId.toString();
    const set = this.subscribers.get(key);
    if (!set) return;
    set.delete(sub);
    if (set.size === 0) this.subscribers.delete(key);
  }

  /**
   * Heartbeat + reaper. One timer for every stream on the instance rather than
   * a timer per connection: at a few thousand streams, per-connection intervals
   * are thousands of timers the event loop walks every tick.
   */
  private tick(): void {
    const now = Date.now();
    for (const set of [...this.subscribers.values()]) {
      for (const sub of [...set]) {
        if (now - sub.openedAt > NotificationsBus.MAX_STREAM_MS) {
          // Closing is how the audience set gets re-resolved: EventSource
          // reconnects by itself and the new stream reads fresh permissions.
          sub.close();
          this.drop(sub);
          continue;
        }
        try {
          sub.send('ping', { t: now });
        } catch {
          this.drop(sub);
        }
      }
    }
  }

  /** Diagnostics for the admin health page. */
  stats(): { streams: number; users: number; kafka: boolean } {
    let streams = 0;
    for (const set of this.subscribers.values()) streams += set.size;
    return { streams, users: this.subscribers.size, kafka: this.connected };
  }

  /** Which of the vocabulary's permission keys matter — used by the controller. */
  static audienceKeyVocabulary(): string[] {
    const keys = new Set<string>();
    for (const t of Object.keys(AUDIENCE) as NotificationType[]) {
      const p = AUDIENCE[t].permission;
      if (p) keys.add(p);
    }
    return [...keys];
  }
}
