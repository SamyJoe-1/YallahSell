"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const prisma_service_1 = require("../prisma/prisma.service");
const activity_service_1 = require("../activity/activity.service");
const activity_consumer_1 = require("../activity/activity.consumer");
const TAG = 'ZZKAFKA';
const RUN = `${TAG}-${Date.now().toString(36)}`;
let pass = 0;
let fail = 0;
function check(label, actual, expected) {
    const ok = JSON.stringify(actual) === JSON.stringify(expected);
    if (ok) {
        pass++;
        console.log(`  ✓ ${label}`);
    }
    else {
        fail++;
        console.log(`  ✗ ${label}\n      expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
}
async function waitForRows(prisma, want, timeoutMs = 30_000) {
    const started = Date.now();
    for (;;) {
        const r = await prisma.$queryRawUnsafe(`SELECT COUNT(*) n FROM activity_log WHERE entity_label LIKE '${RUN}%'`);
        const n = Number(r[0].n);
        if (n >= want || Date.now() - started > timeoutMs)
            return n;
        await new Promise((r2) => setTimeout(r2, 500));
    }
}
async function main() {
    if (!process.env.KAFKA_BROKERS) {
        console.error('KAFKA_BROKERS is not set — this script verifies the Kafka path specifically.\n' +
            'Run: KAFKA_BROKERS=localhost:9092 ACTIVITY_CONSUMER=1 npm run activity:verify');
        process.exit(1);
    }
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const prisma = app.get(prisma_service_1.PrismaService);
    const activity = app.get(activity_service_1.ActivityService);
    const consumer = app.get(activity_consumer_1.ActivityConsumerService);
    const cleanup = async () => {
        await prisma.$executeRawUnsafe(`DELETE FROM activity_log WHERE entity_label LIKE '${TAG}%'`);
    };
    try {
        await cleanup();
        const stats = activity.stats();
        console.log(`\nsinks: ${stats.sinks.join(' → ')}`);
        check('kafka sink is the active (first, healthy) sink', stats.sinks[0].startsWith('kafka') && !stats.sinks[0].includes('down'), true);
        check('consumer is running', consumer.stats().running, true);
        const N = 25;
        console.log(`\nRecording ${N} events across 3 sections …`);
        const sections = ['country', 'product', 'role'];
        for (let i = 0; i < N; i++) {
            activity.record({
                action: `${sections[i % 3]}.updated`,
                entityType: sections[i % 3],
                entityId: String(1000 + i),
                entityLabel: `${RUN} entity ${i}`,
                summary: `${RUN} test event ${i}`,
                actorId: null,
                diff: { field: [i, i + 1] },
            });
        }
        check('all events buffered, none written inline', activity.stats().buffered, N);
        const early = await prisma.$queryRawUnsafe(`SELECT COUNT(*) n FROM activity_log WHERE entity_label LIKE '${RUN}%'`);
        check('producer wrote NOTHING to MySQL directly', Number(early[0].n), 0);
        console.log('Flushing to Kafka …');
        await activity.flushNow();
        check('buffer drained to the broker', activity.stats().buffered, 0);
        console.log('Waiting for the consumer to drain the topic …');
        const landed = await waitForRows(prisma, N);
        check(`all ${N} events reached activity_log via the consumer`, landed, N);
        const bySection = await prisma.$queryRawUnsafe(`SELECT entity_type, COUNT(*) n FROM activity_log
        WHERE entity_label LIKE '${RUN}%' GROUP BY entity_type ORDER BY entity_type`);
        console.log('  ' + bySection.map((r) => `${r.entity_type}=${Number(r.n)}`).join(', '));
        check('three sections, ONE table', bySection.map((r) => r.entity_type), ['country', 'product', 'role']);
        const cstats = consumer.stats();
        console.log(`  consumer: written=${cstats.written} duplicates=${cstats.duplicates}`);
        check('a consumer is attached to the group', cstats.running, true);
        console.log('\nReplaying a duplicate event id …');
        const dupBefore = consumer.stats().duplicates;
        const one = await prisma.$queryRawUnsafe(`SELECT event_id FROM activity_log WHERE entity_label LIKE '${RUN}%' LIMIT 1`);
        const kafkaSink = activity.sinks[0];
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
        check('duplicate event id was rejected, not re-inserted', consumer.stats().duplicates > dupBefore, true);
        const dupRows = await prisma.$queryRawUnsafe(`SELECT COUNT(*) n FROM activity_log WHERE entity_label = '${RUN} duplicate'`);
        check('no duplicate row in activity_log', Number(dupRows[0].n), 0);
        console.log('\nSimulating a broker outage …');
        const sinks = activity.sinks;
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
        const fb = await prisma.$queryRawUnsafe(`SELECT COUNT(*) n FROM activity_log WHERE entity_label = '${RUN} fallback'`);
        check('event survived the outage via the direct sink', Number(fb[0].n), 1);
        check('nothing was dropped', activity.stats().dropped, 0);
        sinks[0].healthy = realHealthy;
    }
    finally {
        console.log('\nCleaning up …');
        await cleanup();
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed.`);
    process.exit(fail === 0 ? 0 : 1);
}
void main();
//# sourceMappingURL=activity-kafka-verify.js.map