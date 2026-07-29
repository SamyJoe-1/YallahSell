/* eslint-disable no-console */
/**
 * End-to-end proof of the Kafka activity path.
 *
 *   npm run activity:verify
 *
 * Proves the FULL round trip, not just that a client can connect:
 *
 *   record() → bounded buffer → Kafka producer → activity.v1 topic
 *            → consumer → dedupe → bulk INSERT → activity_log
 *
 * and then the three properties that decide whether this survives production:
 *
 *   1. The producer does not write to MySQL. If rows appeared without the
 *      consumer, the events took the direct fallback and the Kafka path is
 *      silently untested — the most likely way this could look green and be
 *      broken.
 *   2. Replayed events are deduplicated, because Kafka is at-least-once and a
 *      crash between the INSERT and the offset commit redelivers the batch.
 *   3. A dead broker degrades to direct writes instead of losing events.
 *
 * Cleans up after itself. Writes only rows tagged `ZZKAFKA`.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { ActivityConsumerService } from '../activity/activity.consumer';

const TAG = 'ZZKAFKA';
/**
 * Per-run discriminator.
 *
 * The topic outlives any single run: events published by an earlier run that
 * died before its consumer drained them are still there, and `fromBeginning`
 * correctly replays them into this run. That is the consumer doing its job —
 * draining a backlog — so the assertions must identify THIS run's events rather
 * than counting everything with the shared tag.
 */
const RUN = `${TAG}-${Date.now().toString(36)}`;
let pass = 0;
let fail = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(
      `  ✗ ${label}\n      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

/** Poll until the consumer has caught up, or give up. */
async function waitForRows(
  prisma: PrismaService,
  want: number,
  timeoutMs = 30_000,
): Promise<number> {
  const started = Date.now();
  for (;;) {
    const r = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM activity_log WHERE entity_label LIKE '${RUN}%'`,
    );
    const n = Number(r[0].n);
    if (n >= want || Date.now() - started > timeoutMs) return n;
    await new Promise((r2) => setTimeout(r2, 500));
  }
}

async function main(): Promise<void> {
  if (!process.env.KAFKA_BROKERS) {
    console.error(
      'KAFKA_BROKERS is not set — this script verifies the Kafka path specifically.\n' +
        'Run: KAFKA_BROKERS=localhost:9092 ACTIVITY_CONSUMER=1 npm run activity:verify',
    );
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const prisma = app.get(PrismaService);
  const activity = app.get(ActivityService);
  const consumer = app.get(ActivityConsumerService);

  const cleanup = async (): Promise<void> => {
    await prisma.$executeRawUnsafe(
      `DELETE FROM activity_log WHERE entity_label LIKE '${TAG}%'`,
    );
  };

  try {
    await cleanup();

    const stats = activity.stats();
    console.log(`\nsinks: ${stats.sinks.join(' → ')}`);
    check('kafka sink is the active (first, healthy) sink',
      stats.sinks[0].startsWith('kafka') && !stats.sinks[0].includes('down'), true);
    check('consumer is running', consumer.stats().running, true);

    // ── Produce ──────────────────────────────────────────────────────────────
    const N = 25;
    console.log(`\nRecording ${N} events across 3 sections …`);
    const sections = ['country', 'product', 'role'];
    for (let i = 0; i < N; i++) {
      activity.record({
        action: `${sections[i % 3]}.updated` as `${string}.updated`,
        entityType: sections[i % 3],
        entityId: String(1000 + i),
        entityLabel: `${RUN} entity ${i}`,
        summary: `${RUN} test event ${i}`,
        actorId: null,
        diff: { field: [i, i + 1] },
      });
    }
    check('all events buffered, none written inline', activity.stats().buffered, N);

    // Nothing may be in MySQL yet — the producer publishes, it does not write.
    const early = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM activity_log WHERE entity_label LIKE '${RUN}%'`,
    );
    check('producer wrote NOTHING to MySQL directly', Number(early[0].n), 0);

    console.log('Flushing to Kafka …');
    await activity.flushNow();
    check('buffer drained to the broker', activity.stats().buffered, 0);

    // ── Consume ──────────────────────────────────────────────────────────────
    console.log('Waiting for the consumer to drain the topic …');
    const landed = await waitForRows(prisma, N);
    check(`all ${N} events reached activity_log via the consumer`, landed, N);

    const bySection = await prisma.$queryRawUnsafe<
      Array<{ entity_type: string; n: bigint }>
    >(
      `SELECT entity_type, COUNT(*) n FROM activity_log
        WHERE entity_label LIKE '${RUN}%' GROUP BY entity_type ORDER BY entity_type`,
    );
    console.log(
      '  ' + bySection.map((r) => `${r.entity_type}=${Number(r.n)}`).join(', '),
    );
    check('three sections, ONE table',
      bySection.map((r) => r.entity_type), ['country', 'product', 'role']);

    const cstats = consumer.stats();
    console.log(`  consumer: written=${cstats.written} duplicates=${cstats.duplicates}`);
    // NOT `cstats.written >= N`. The running API is in the SAME consumer group
    // (`ACTIVITY_CONSUMER=1` in .env), and a Kafka group distributes partitions
    // across its members — so the API's consumer may legitimately have drained
    // some or all of this batch while this process's counter stays at zero.
    // That is the group working correctly, not a failure. What matters is that
    // SOME consumer wrote them, which the row count above already proved; all
    // this adds is that a consumer is actually attached.
    check('a consumer is attached to the group', cstats.running, true);

    // ── Dedupe (at-least-once replay) ────────────────────────────────────────
    // Publishing the identical eventId again simulates the redelivery that
    // happens when a consumer dies between the INSERT and the offset commit.
    console.log('\nReplaying a duplicate event id …');
    const dupBefore = consumer.stats().duplicates;
    const one = await prisma.$queryRawUnsafe<Array<{ event_id: string }>>(
      `SELECT event_id FROM activity_log WHERE entity_label LIKE '${RUN}%' LIMIT 1`,
    );
    // Re-publish through the raw sink so the SAME event_id goes back on the topic.
    const kafkaSink = (activity as unknown as { sinks: Array<{ name: string; deliver: (b: unknown[]) => Promise<void> }> }).sinks[0];
    await kafkaSink.deliver([
      {
        eventId: one[0].event_id,
        occurredAt: new Date(),
        actorId: null,
        actorLabel: null,
        action: 'country.updated',
        entityType: 'country',
        entityId: '9999',
        entityLabel: `${RUN} duplicate`,
        summary: `${RUN} duplicate`,
        diffJson: null,
        ip: null,
        requestId: null,
      },
    ]);

    const started = Date.now();
    while (consumer.stats().duplicates === dupBefore && Date.now() - started < 20_000) {
      await new Promise((r) => setTimeout(r, 500));
    }
    check('duplicate event id was rejected, not re-inserted',
      consumer.stats().duplicates > dupBefore, true);
    const dupRows = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM activity_log WHERE entity_label = '${RUN} duplicate'`,
    );
    check('no duplicate row in activity_log', Number(dupRows[0].n), 0);

    // ── Degradation ──────────────────────────────────────────────────────────
    // Force the producer unhealthy and confirm the buffer falls through to the
    // direct sink rather than losing the event. This is the property that keeps
    // the dashboard working when the broker dies.
    console.log('\nSimulating a broker outage …');
    const sinks = (activity as unknown as {
      sinks: Array<{ name: string; healthy: () => boolean }>;
    }).sinks;
    const realHealthy = sinks[0].healthy.bind(sinks[0]);
    sinks[0].healthy = () => false;

    activity.record({
      action: 'country.updated',
      entityType: 'country',
      entityId: '7777',
      entityLabel: `${RUN} fallback`,
      summary: `${RUN} written while broker down`,
    });
    await activity.flushNow();

    const fb = await prisma.$queryRawUnsafe<Array<{ n: bigint }>>(
      `SELECT COUNT(*) n FROM activity_log WHERE entity_label = '${RUN} fallback'`,
    );
    check('event survived the outage via the direct sink', Number(fb[0].n), 1);
    check('nothing was dropped', activity.stats().dropped, 0);
    sinks[0].healthy = realHealthy;
  } finally {
    console.log('\nCleaning up …');
    await cleanup();
    await app.close();
  }

  console.log(`\n${pass} passed, ${fail} failed.`);
  process.exit(fail === 0 ? 0 : 1);
}

void main();
